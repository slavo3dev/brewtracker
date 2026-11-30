import { createClient } from "npm:@supabase/supabase-js@2";
import { createMultiMachineEmailHtml } from "./multi-machine-email.ts";
import { sendMultiMachineServiceEmail } from "./multi-machine-resend.ts";
import { loadMultiMachineEmailItems } from "./multi-machine-notification-data.ts";
import {
  claimMultiMachineNotification,
  finalizeMultiMachineNotification,
} from "./multi-machine-notification.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const SERVICE_EMAIL_FROM =
  Deno.env.get("SERVICE_EMAIL_FROM") ?? "BrewTracker <service@example.com>";

const WEB_APP_URL = Deno.env.get("WEB_APP_URL");

const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type CompletionPayload = {
  schemaVersion: 2;
  sourceVisitId: string;
  routeId: string;
  stopId: string;
  clientId: string;
  completedBy: string;
  completedAt: string;
  visitSummary: VisitSummary;
};

type VisitSummaryInventoryItem = {
  productId: string;
  sku: string | null;
  name: string;
  actualQuantity: number;
  normalizedUnit: string;
};

type VisitSummaryRestockDrop = {
  items: VisitSummaryInventoryItem[];
} | null;

type VisitSummaryReserveAfterItem = {
  productId: string;
  reserveAfterQuantity: number;
  normalizedUnit: string;
};

type VisitSummaryReserveAfter = {
  items: VisitSummaryReserveAfterItem[];
} | null;

type VisitSummary = Record<string, unknown> & {
  restockDrop?: VisitSummaryRestockDrop;
  reserveAfter?: VisitSummaryReserveAfter;
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatQuantity(quantity: number, unit: string): string {
  const safeUnit = escapeHtml(unit);

  if (quantity === 1) {
    return `1 ${safeUnit}`;
  }

  if (
    unit.endsWith("s") ||
    unit.endsWith("x") ||
    unit.endsWith("ch") ||
    unit.endsWith("sh")
  ) {
    return `${quantity} ${safeUnit}es`;
  }

  return `${quantity} ${safeUnit}s`;
}

function createInventorySummaryHtml(visitSummary: VisitSummary): string {
  const deliveredItems = visitSummary.restockDrop?.items ?? [];
  const reserveAfterItems = visitSummary.reserveAfter?.items ?? [];

  const productIds = new Set<string>();

  for (const item of deliveredItems) {
    productIds.add(item.productId);
  }

  for (const item of reserveAfterItems) {
    productIds.add(item.productId);
  }

  const productHtml = [...productIds]
    .map((productId) => {
      const delivered = deliveredItems.find(
        (item) => item.productId === productId,
      );

      const reserveAfter = reserveAfterItems.find(
        (item) => item.productId === productId,
      );

      if (!delivered && !reserveAfter) {
        return "";
      }

      const normalizedUnit =
        delivered?.normalizedUnit ?? reserveAfter?.normalizedUnit ?? "";

      const sku = delivered?.sku ? ` · ${escapeHtml(delivered.sku)}` : "";

      const productName = delivered
        ? escapeHtml(delivered.name)
        : escapeHtml(productId);

      return `
        <div style="margin-bottom: 20px;">
          <p style="margin-bottom: 8px;">
            <strong>${productName}${sku}</strong>
          </p>

          ${
            delivered
              ? `
                <p style="margin: 4px 0;">
                  Delivered to client:
                  <strong>
                    ${formatQuantity(delivered.actualQuantity, normalizedUnit)}
                  </strong>
                </p>
              `
              : ""
          }

          ${
            reserveAfter
              ? `
                <p style="margin: 4px 0;">
                  Reserve remaining:
                  <strong>
                    ${formatQuantity(
                      reserveAfter.reserveAfterQuantity,
                      reserveAfter.normalizedUnit,
                    )}
                  </strong>
                </p>
              `
              : ""
          }
        </div>
      `;
    })
    .filter(Boolean)
    .join("");

  if (!productHtml) {
    return "";
  }

  return `
    <div style="margin-top: 24px;">
      <h2>Inventory summary</h2>
      ${productHtml}
    </div>
  `;
}

async function createPhotoSignedUrl(
  storagePath: string,
): Promise<string | null> {
  const { data, error } = await supabaseAdmin.storage
    .from("service-visit-photos")
    .createSignedUrl(storagePath, 60 * 60 * 24);

  if (error) {
    console.error("Unable to create photo signed URL:", error.message);

    return null;
  }

  return data.signedUrl;
}

type MultiMachinePersistedSummary = {
  id: string;
  source_visit_id: string;
  stop_id: string;
  client_id: string;
  machine_id: string | null;
  completed_by: string;
  completed_at: string;
  survey_token: string;
  notification_status: string;
  email_sent_at: string | null;
  summary: VisitSummary;
};

async function loadMultiMachinePersistedSummary(
  summaryId: string,
  payload: CompletionPayload,
): Promise<MultiMachinePersistedSummary> {
  const { data, error } = await supabaseAdmin
    .from("service_visit_summaries")
    .select(
      "id, source_visit_id, stop_id, client_id, machine_id, completed_by, completed_at, survey_token, notification_status, email_sent_at, summary",
    )
    .eq("id", summaryId)
    .single();

  if (error || !data) {
    throw new Error(
      `Unable to load completed visit summary: ${error?.message ?? "Not found"}`,
    );
  }

  if (
    data.source_visit_id !== payload.sourceVisitId ||
    data.stop_id !== payload.stopId ||
    data.client_id !== payload.clientId ||
    data.machine_id !== null ||
    data.completed_by !== payload.completedBy
  ) {
    throw new Error(
      "Persisted multi-machine summary does not match the visit.",
    );
  }

  if (
    !data.summary ||
    typeof data.summary !== "object" ||
    Array.isArray(data.summary)
  ) {
    throw new Error("Persisted multi-machine summary is invalid.");
  }

  return data as MultiMachinePersistedSummary;
}

type MultiMachinePhotoLink = {
  machineId: string;
  stage: "before" | "after";
  kind: string;
  url: string;
};

async function loadMultiMachinePhotoLinks(
  sourceVisitId: string,
  stopId: string,
  machineIds: string[],
): Promise<MultiMachinePhotoLink[]> {
  const allowedMachineIds = new Set(machineIds);

  const { data, error } = await supabaseAdmin
    .from("service_visit_photos")
    .select("machine_id, stage, kind, storage_path")
    .eq("source_visit_id", sourceVisitId)
    .eq("stop_id", stopId);

  if (error) {
    throw new Error(`Unable to load multi-machine photos: ${error.message}`);
  }

  const photos = data ?? [];

  for (const photo of photos) {
    if (!allowedMachineIds.has(photo.machine_id)) {
      throw new Error("Service photo belongs to an unexpected machine.");
    }

    if (photo.stage !== "before" && photo.stage !== "after") {
      throw new Error("Invalid service photo stage.");
    }
  }

  const links = await Promise.all(
    photos.map(async (photo) => ({
      machineId: photo.machine_id,
      stage: photo.stage as "before" | "after",
      kind: photo.kind,
      url: await createPhotoSignedUrl(photo.storage_path),
    })),
  );

  return links.filter(
    (photo): photo is MultiMachinePhotoLink => photo.url !== null,
  );
}

function createMultiMachineNotificationHtml(
  summary: MultiMachinePersistedSummary,
  machines: Parameters<typeof createMultiMachineEmailHtml>[0],
  photos: MultiMachinePhotoLink[],
  machineIds: string[],
): string {
  if (machines.length !== machineIds.length) {
    throw new Error("Machine and photo grouping counts do not match.");
  }

  const inventoryHtml = createInventorySummaryHtml(summary.summary);
  const machinesHtml = createMultiMachineEmailHtml(machines);

  const photoSections = machineIds
    .map((machineId, index) => {
      const machinePhotos = photos.filter(
        (photo) => photo.machineId === machineId,
      );

      if (machinePhotos.length === 0) {
        return "";
      }

      const links = machinePhotos
        .sort(
          (a, b) =>
            a.stage.localeCompare(b.stage) || a.kind.localeCompare(b.kind),
        )
        .map((photo) => {
          const label = escapeHtml(`${photo.stage} — ${photo.kind}`);
          const url = escapeHtml(photo.url);

          return `<li><a href="${url}">${label}</a></li>`;
        })
        .join("");

      return `
      <h3>Machine ${index + 1} — Photos</h3>
      <ul>${links}</ul>
    `;
    })
    .join("");

  return `
    <h1>Service visit completed</h1>
    <p>The service visit has been completed.</p>
    ${inventoryHtml}
    ${machinesHtml}
    ${photoSections ? `<h2>Service photos</h2>${photoSections}` : ""}
    ${
      WEB_APP_URL
        ? `<p><a href="${escapeHtml(
            `${WEB_APP_URL.replace(/\/$/, "")}/survey/${encodeURIComponent(summary.survey_token)}`,
          )}">Rate your service experience</a></p>`
        : ""
    }
  `;
}

type MultiMachineNotificationClient = {
  id: string;
  name: string;
  service_email: string | null;
};

async function loadMultiMachineNotificationClient(
  clientId: string,
): Promise<MultiMachineNotificationClient> {
  const { data, error } = await supabaseAdmin
    .from("clients")
    .select("id, name, service_email")
    .eq("id", clientId)
    .single();

  if (error || !data) {
    throw new Error(
      `Unable to load notification client: ${error?.message ?? "Not found"}`,
    );
  }

  return data as MultiMachineNotificationClient;
}

async function processMultiMachineNotification(
  summary: MultiMachinePersistedSummary,
): Promise<void> {
  if (
    summary.notification_status === "sent" ||
    summary.notification_status === "skipped"
  ) {
    return;
  }

  const claim = await claimMultiMachineNotification(supabaseAdmin, summary.id);

  if (!claim) {
    return;
  }

  let status: "sent" | "failed" | "skipped" = "failed";
  let failureMessage: string | null = null;

  try {
    const client = await loadMultiMachineNotificationClient(summary.client_id);

    if (!client.service_email?.trim()) {
      status = "skipped";
    } else {
      const machines = await loadMultiMachineEmailItems(
        supabaseAdmin,
        summary.source_visit_id,
        summary.stop_id,
        summary.client_id,
        summary.completed_by,
      );

      if (machines.length < 1) {
        throw new Error("Service notification requires at least one machine.");
      }

      const machineIds = machines.map((machine) => machine.machineId);

      if (
        machineIds.length < 1 ||
        new Set(machineIds).size !== machineIds.length
      ) {
        throw new Error("Invalid verified machine IDs for notification.");
      }

      const photos = await loadMultiMachinePhotoLinks(
        summary.source_visit_id,
        summary.stop_id,
        machineIds,
      );

      const emailHtml = createMultiMachineNotificationHtml(
        summary,
        machines,
        photos,
        machineIds,
      );

      if (!emailHtml.trim()) {
        throw new Error("Multi-machine notification HTML is empty.");
      }

      await sendMultiMachineServiceEmail({
        apiKey: RESEND_API_KEY ?? "",
        from: SERVICE_EMAIL_FROM,
        to: client.service_email.trim(),
        clientName: client.name,
        summaryId: summary.id,
        html: emailHtml,
      });

      status = "sent";
      failureMessage = null;
    }
  } catch (error) {
    status = "failed";
    failureMessage =
      error instanceof Error
        ? error.message
        : "Unknown multi-machine notification error.";

    console.error("Multi-machine notification failed:", failureMessage);
  }

  try {
    await finalizeMultiMachineNotification(
      supabaseAdmin,
      claim,
      status,
      failureMessage,
    );
  } catch (error) {
    console.error("Unable to finalize multi-machine notification:", error);
  }
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") {
    return jsonResponse(
      {
        error: "Method not allowed.",
      },
      405,
    );
  }

  const authorization = request.headers.get("Authorization");

  if (!authorization) {
    return jsonResponse(
      {
        error: "Authorization required.",
      },
      401,
    );
  }

  const userClient = createClient(
    SUPABASE_URL,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    {
      global: {
        headers: {
          Authorization: authorization,
        },
      },
    },
  );

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse(
      {
        error: "Unable to authenticate user.",
      },
      401,
    );
  }

  let rawPayload: unknown;

  try {
    rawPayload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  if (
    rawPayload === null ||
    typeof rawPayload !== "object" ||
    Array.isArray(rawPayload)
  ) {
    return jsonResponse({ error: "Invalid completion payload." }, 400);
  }

  const payload = rawPayload as CompletionPayload;

  if (payload.completedBy !== user.id) {
    return jsonResponse(
      {
        error: "The authenticated user does not match the service visit.",
      },
      403,
    );
  }

  if (
    payload.schemaVersion !== 2 ||
    !payload.sourceVisitId ||
    !payload.routeId ||
    !payload.stopId ||
    !payload.clientId ||
    !payload.completedAt ||
    !payload.visitSummary ||
    typeof payload.visitSummary !== "object" ||
    Array.isArray(payload.visitSummary)
  ) {
    return jsonResponse(
      {
        error: "Missing or invalid unified service visit completion data.",
      },
      400,
    );
  }

  {
    const { data: rows, error: completionError } = await userClient.rpc(
      "complete_multi_machine_service_visit",
      {
        p_source_visit_id: payload.sourceVisitId,
        p_route_id: payload.routeId,
        p_stop_id: payload.stopId,
        p_client_id: payload.clientId,
        p_completed_at: payload.completedAt,
        p_summary: payload.visitSummary,
      },
    );

    if (completionError) {
      console.error(
        "Unable to complete multi-machine service visit:",
        completionError,
      );

      return jsonResponse(
        {
          error: "Unable to complete multi-machine service visit.",
          details: completionError.message,
          code: completionError.code,
        },
        400,
      );
    }

    const summary = rows?.[0];

    if (!summary) {
      return jsonResponse(
        { error: "Multi-machine completion returned no summary." },
        500,
      );
    }

    let notificationStatus = summary.notification_status;
    let emailSentAt = summary.email_sent_at;

    // Notification failures must never reverse visit completion.
    try {
      const persistedSummary = await loadMultiMachinePersistedSummary(
        summary.summary_id,
        payload,
      );

      await processMultiMachineNotification(persistedSummary);

      // Return the latest notification status after processing.
      const { data: notification, error: notificationError } =
        await supabaseAdmin
          .from("service_visit_summaries")
          .select("notification_status, email_sent_at")
          .eq("id", summary.summary_id)
          .single();

      if (notificationError) {
        console.error(
          "Unable to reload notification status:",
          notificationError.message,
        );
      } else if (notification) {
        notificationStatus = notification.notification_status;
        emailSentAt = notification.email_sent_at;
      }
    } catch (error) {
      console.error(
        "Multi-machine notification processing failed:",
        error instanceof Error ? error.message : error,
      );
    }

    return jsonResponse({
      summaryId: summary.summary_id,
      surveyToken: summary.survey_token,
      notificationStatus,
      emailSentAt,
    });
  }
});
