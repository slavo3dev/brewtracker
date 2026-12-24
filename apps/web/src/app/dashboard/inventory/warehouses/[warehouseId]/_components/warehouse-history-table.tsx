import {
  Fragment,
  useState,
} from "react";

import {
  WAREHOUSE_HISTORY_EVENT_LABELS,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.constants";

import type {
  WarehouseHistoryEvent,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

import {
  WarehouseAuditValues,
} from "./warehouse-audit-values";

type Props = {
  events: WarehouseHistoryEvent[];

  productNames: Record<string, string>;

  onViewReconciliation: (
    reconciliationId: string,
  ) => void;
};

// ============================================================
// Formatting and audit helpers
// ============================================================

function formatEventDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function readAuditString(
  values: unknown,
  key: string,
): string | null {
  if (
    values === null ||
    typeof values !== "object" ||
    Array.isArray(values)
  ) {
    return null;
  }

  const value = (
    values as Record<string, unknown>
  )[key];

  return typeof value === "string" &&
    value.trim() !== ""
    ? value
    : null;
}

function getReconciliationId(
  event: WarehouseHistoryEvent,
): string | null {
  if (event.event_type !== "stock_reconciled") {
    return null;
  }

  const reconciliationId = readAuditString(
    event.new_values,
    "reconciliation_id",
  );

  if (!reconciliationId) {
    return null;
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  return uuidPattern.test(reconciliationId)
    ? reconciliationId
    : null;
}

function getProductId(
  event: WarehouseHistoryEvent,
): string | null {
  return (
    event.product_id ??
    readAuditString(
      event.new_values,
      "product_id",
    ) ??
    readAuditString(
      event.previous_values,
      "product_id",
    )
  );
}

function getEventLabel(
  eventType: WarehouseHistoryEvent["event_type"],
): string {
  const labels: Record<string, string> =
    WAREHOUSE_HISTORY_EVENT_LABELS;

  return Object.prototype.hasOwnProperty.call(
    labels,
    eventType,
  )
    ? labels[eventType]
    : eventType.replaceAll("_", " ");
}

function getEventClassName(
  eventType: WarehouseHistoryEvent["event_type"],
): string {
  switch (eventType) {
    case "warehouse_archived":
    case "warehouse_deleted":
    case "product_deactivated":
    case "product_removed":
    case "stock_negative_adjustment":
    case "stock_written_off":
      return "bg-red-50 text-red-700";

    case "warehouse_created":
    case "warehouse_restored":
    case "product_assigned":
    case "product_activated":
    case "stock_initialized":
    case "supplier_receipt_recorded":
    case "stock_positive_adjustment":
      return "bg-emerald-50 text-emerald-700";

    case "stock_reconciled":
      return "bg-amber-50 text-amber-800";

    default:
      return "bg-latte-50 text-espresso-950";
  }
}

// ============================================================
// Warehouse history table
// ============================================================

export function WarehouseHistoryTable({
  events,
  productNames,
  onViewReconciliation,
}: Props) {
  const [expandedEventId, setExpandedEventId] =
    useState<string | null>(null);

  function toggleEvent(eventId: string) {
    setExpandedEventId((current) =>
      current === eventId
        ? null
        : eventId,
    );
  }

  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-latte-200 bg-white px-6 py-12 text-center">
        <h3 className="font-medium text-espresso-950">
          No warehouse history found
        </h3>

        <p className="mt-2 text-sm text-steam-400">
          No audit events match the selected
          filters.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-latte-200 bg-white">
      <table className="w-full min-w-[950px] text-left text-sm">
        <thead className="border-b border-latte-200 bg-latte-50">
          <tr className="text-xs font-medium text-steam-400">
            <th className="px-4 py-4">
              Date / Time (UTC)
            </th>

            <th className="px-4 py-4">
              Event
            </th>

            <th className="px-4 py-4">
              Product
            </th>

            <th className="px-4 py-4">
              Performed by
            </th>

            <th className="px-4 py-4">
              Reason / Notes
            </th>

            <th className="px-4 py-4">
              Details
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-latte-200">
          {events.map((event) => {
            const isExpanded =
              expandedEventId === event.id;

            const productId =
              getProductId(event);

            const reconciliationId =
              getReconciliationId(event);

            const detailsId =
              `warehouse-audit-${event.id}`;

            return (
              <Fragment key={event.id}>
                <tr className="align-top transition hover:bg-latte-50/50">
                  {/* Date */}

                  <td className="whitespace-nowrap px-4 py-4 text-espresso-950">
                    {formatEventDate(
                      event.created_at,
                    )}
                  </td>

                  {/* Event type */}

                  <td className="px-4 py-4">
                    <span
                      className={`inline-flex rounded-full px-3 py-1.5 text-xs font-medium ${getEventClassName(
                        event.event_type,
                      )}`}
                    >
                      {getEventLabel(
                        event.event_type,
                      )}
                    </span>
                  </td>

                  {/* Related product */}

                  <td className="px-4 py-4 text-espresso-950">
                    {productId ? (
                      <div>
                        <p className="text-sm font-medium">
                          {productNames[productId] ??
                            "Historical product"}
                        </p>

                        <p
                          title={productId}
                          className="mt-1 text-xs text-steam-400"
                        >
                          {productId.slice(0, 8)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-steam-400">
                        —
                      </span>
                    )}
                  </td>

                  {/* Responsible employee */}

                  <td className="px-4 py-4 text-espresso-950">
                    {event.performed_by_name ??
                      "Unknown user"}
                  </td>

                  {/* Reason */}

                  <td className="max-w-64 whitespace-pre-wrap break-words px-4 py-4 text-steam-400">
                    {event.reason ?? "—"}
                  </td>

                  {/* Actions */}

                  <td className="px-4 py-4">
                    <div className="flex flex-col items-start gap-2">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        aria-controls={
                          isExpanded
                            ? detailsId
                            : undefined
                        }
                        onClick={() =>
                          toggleEvent(event.id)
                        }
                        className="whitespace-nowrap text-sm font-medium text-copper-500 hover:underline"
                      >
                        {isExpanded
                          ? "Hide changes"
                          : "View changes"}
                      </button>

                      {reconciliationId && (
                        <button
                          type="button"
                          onClick={() =>
                            onViewReconciliation(
                              reconciliationId,
                            )
                          }
                          className="whitespace-nowrap text-sm font-medium text-copper-500 hover:underline"
                        >
                          View reconciliation
                        </button>
                      )}
                    </div>
                  </td>
                </tr>

                {/* Expanded audit information */}

                {isExpanded && (
                  <tr id={detailsId}>
                    <td
                      colSpan={6}
                      className="bg-latte-50 px-5 py-5"
                    >
                      <div className="space-y-4">
                        <div>
                          <h3 className="font-semibold text-espresso-950">
                            Audit event details
                          </h3>

                          <p className="mt-1 break-all font-mono text-xs text-steam-400">
                            {event.id}
                          </p>
                        </div>

                        <div className="grid gap-4 lg:grid-cols-2">
                          <WarehouseAuditValues
                            title="Previous values"
                            values={
                              event.previous_values
                            }
                          />

                          <WarehouseAuditValues
                            title="New values"
                            values={
                              event.new_values
                            }
                          />
                        </div>

                        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-steam-400">
                          <span>
                            Warehouse:{" "}
                            {event.warehouse_name}
                          </span>

                          <span>
                            Code:{" "}
                            {event.warehouse_code}
                          </span>

                          <span>
                            Region:{" "}
                            {event.region ?? "—"}
                          </span>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}