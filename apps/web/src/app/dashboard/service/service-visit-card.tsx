import type { ServiceVisitListItem } from "./service-visit.types";

type Props = {
  visit: ServiceVisitListItem;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return "—";
  }

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatDuration(
  arrivedAt: string | null,
  completedAt: string | null,
): string {
  if (!arrivedAt) {
    return "—";
  }

  if (!completedAt) {
    return "In progress";
  }

  const arrivalTime = Date.parse(arrivedAt);
  const completionTime = Date.parse(completedAt);

  if (
    Number.isNaN(arrivalTime) ||
    Number.isNaN(completionTime) ||
    completionTime < arrivalTime
  ) {
    return "—";
  }

  const totalSeconds = Math.floor((completionTime - arrivalTime) / 1000);

  const hours = Math.floor(totalSeconds / 3600);

  const minutes = Math.floor((totalSeconds % 3600) / 60);

  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }

  return `${seconds}s`;
}

function getStatusLabel(status: ServiceVisitListItem["status"]): string {
  switch (status) {
    case "pending":
      return "Pending";

    case "in_progress":
      return "In Progress";

    case "completed":
      return "Completed";

    case "skipped":
      return "Skipped";
  }
}

function getStatusClass(status: ServiceVisitListItem["status"]): string {
  switch (status) {
    case "pending":
      return "bg-steam-100 text-steam-400";

    case "in_progress":
      return "bg-copper-100 text-copper-600";

    case "completed":
      return "bg-emerald-50 text-emerald-700";

    case "skipped":
      return "bg-latte-100 text-espresso-800";
  }
}

function getOutcomeLabel(
  outcome: "refilled" | "not_needed" | "unable_to_refill",
): string {
  switch (outcome) {
    case "refilled":
      return "Refilled";
    case "not_needed":
      return "Refill not needed";
    case "unable_to_refill":
      return "Unable to refill";
  }
}

function getOutcomeClass(
  outcome: "refilled" | "not_needed" | "unable_to_refill",
): string {
  switch (outcome) {
    case "refilled":
      return "bg-emerald-50 text-emerald-700";
    case "not_needed":
      return "bg-latte-100 text-espresso-800";
    case "unable_to_refill":
      return "bg-amber-50 text-amber-800";
  }
}

export function ServiceVisitCard({ visit }: Props) {
  const machineCount = visit.machines.length;

  return (
    <article className="rounded-2xl border border-latte-200 bg-crema-0 p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-copper-600">
            Service visit
          </p>

          <h3 className="mt-1 text-lg font-semibold text-espresso-950">
            {visit.client.name}
          </h3>

          <p className="mt-1 text-sm text-steam-400">
            {machineCount} {machineCount === 1 ? "machine" : "machines"}{" "}
            assigned
          </p>
        </div>

        <span
          className={[
            "shrink-0 rounded-full px-3 py-1 text-xs font-semibold",
            getStatusClass(visit.status),
          ].join(" ")}
        >
          {getStatusLabel(visit.status)}
        </span>
      </div>

      <dl className="mt-5 grid gap-4 border-t border-latte-200 pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-xs text-steam-400">Driver</dt>

          <dd className="mt-1 font-medium text-espresso-800">
            {visit.driver.fullName}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-steam-400">Arrived</dt>

          <dd className="mt-1 font-medium text-espresso-800">
            {formatDateTime(visit.arrivedAt)}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-steam-400">Completed</dt>

          <dd className="mt-1 font-medium text-espresso-800">
            {visit.completedAt
              ? formatDateTime(visit.completedAt)
              : "In progress"}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-steam-400">Time on location</dt>

          <dd className="mt-1 font-semibold text-espresso-950">
            {formatDuration(visit.arrivedAt, visit.completedAt)}
          </dd>
        </div>
      </dl>
      <section className="mt-6 border-t border-latte-200 pt-5">
        <h4 className="text-sm font-semibold text-espresso-950">
          Machine service details
        </h4>

        {visit.machines.length === 0 ? (
          <p className="mt-3 text-sm text-steam-400">
            No machines assigned to this visit.
          </p>
        ) : (
          <div className="mt-4 grid gap-3">
            {visit.machines.map((machine, index) => {
              const confirmation = machine.confirmation;

              return (
                <div
                  key={machine.id}
                  className="rounded-xl border border-latte-200 bg-crema-0 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-steam-400">
                        Machine {index + 1}
                      </p>

                      <h5 className="mt-1 font-semibold text-espresso-950">
                        {machine.name ?? machine.serialNumber ?? machine.id}
                      </h5>

                      {machine.name && machine.serialNumber ? (
                        <p className="mt-1 text-xs text-steam-400">
                          Serial: {machine.serialNumber}
                        </p>
                      ) : null}
                    </div>

                    {confirmation ? (
                      <span
                        className={[
                          "rounded-full px-3 py-1 text-xs font-semibold",
                          getOutcomeClass(confirmation.outcome),
                        ].join(" ")}
                      >
                        {getOutcomeLabel(confirmation.outcome)}
                      </span>
                    ) : (
                      <span className="rounded-full bg-steam-100 px-3 py-1 text-xs font-semibold text-steam-400">
                        Not confirmed
                      </span>
                    )}
                  </div>

                  {confirmation?.reason ? (
                    <p className="mt-3 text-sm text-espresso-800">
                      <span className="font-medium">Reason:</span>{" "}
                      {confirmation.reason}
                    </p>
                  ) : null}

                  {machine.drinkCount ? (
                    <div className="mt-4 grid gap-3 border-t border-latte-200 pt-3 text-sm sm:grid-cols-2">
                      <div>
                        <p className="text-xs text-steam-400">
                          Drink count reading
                        </p>

                        <p className="mt-1 font-semibold text-espresso-950">
                          {machine.drinkCount.reading.toLocaleString()}
                        </p>
                      </div>

                      <div>
                        <p className="text-xs text-steam-400">Archive total</p>

                        <p className="mt-1 font-semibold text-espresso-950">
                          {machine.drinkCount.archiveTotal.toLocaleString()}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {machine.photos.length > 0 ? (
                    <div className="mt-4 border-t border-latte-200 pt-3">
                      <p className="text-xs font-medium text-steam-400">
                        Service photos
                      </p>

                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {machine.photos.map((photo) => (
                          <div key={photo.id}>
                            {photo.signedUrl ? (
                              <a
                                href={photo.signedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block overflow-hidden rounded-xl border border-latte-200"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={photo.signedUrl}
                                  alt={`${photo.stage} ${photo.kind.replaceAll("_", " ")} photo`}
                                  loading="lazy"
                                  className="aspect-square w-full object-cover"
                                />
                              </a>
                            ) : (
                              <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed border-latte-200 bg-latte-50 px-3 text-center text-xs text-steam-400">
                                Photo unavailable
                              </div>
                            )}

                            <p className="mt-2 text-xs font-medium capitalize text-espresso-800">
                              {photo.stage} · {photo.kind.replaceAll("_", " ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <section className="mt-6 border-t border-latte-200 pt-5">
        <h4 className="text-sm font-semibold text-espresso-950">
          Client confirmation
        </h4>

        {visit.signature ? (
          <div className="mt-4">
            <p className="text-xs text-steam-400">
              Signed: {new Date(visit.signature.signedAt).toLocaleString()}
            </p>

            {visit.signature.signedUrl ? (
              <a
                href={visit.signature.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 block max-w-sm overflow-hidden rounded-xl border border-latte-200 bg-white p-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={visit.signature.signedUrl}
                  alt="Client signature for this service visit"
                  loading="lazy"
                  className="max-h-40 w-full object-contain"
                />
              </a>
            ) : (
              <p className="mt-3 text-sm text-steam-400">
                Signature image unavailable.
              </p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-steam-400">
            No client signature recorded.
          </p>
        )}
      </section>
    </article>
  );
}
