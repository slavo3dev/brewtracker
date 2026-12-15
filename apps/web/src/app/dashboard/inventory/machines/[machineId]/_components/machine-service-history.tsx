import type {
  MachineServiceHistoryRecord,
  MachineHistoryResult,
} from "@/lib/inventory/machines/machine-details.types";

import {
  formatMachineDateTime,
} from "@/lib/inventory/machines/machine-details.utils";

import {
  MachineHistoryPagination,
} from "./machine-history-pagination";

type Props = {
  machineId: string;
  result: MachineHistoryResult<MachineServiceHistoryRecord>;
};

function getOutcomePresentation(
  outcome: string | null,
) {
  switch (outcome) {
    case "refilled":
      return {
        label: "Refilled",
        className: "bg-emerald-100 text-emerald-800",
      };

    case "not_needed":
      return {
        label: "Refill not needed",
        className: "bg-blue-100 text-blue-800",
      };

    case "unable_to_refill":
      return {
        label: "Unable to refill",
        className: "bg-amber-100 text-amber-800",
      };

    default:
      return {
        label: "Outcome not recorded",
        className: "bg-gray-100 text-gray-700",
      };
  }
}

export function MachineServiceHistory({
  machineId,
  result,
}: Props) {
  return (
    <section className="overflow-hidden rounded-2xl border border-latte-200 bg-crema-0">
      <div className="border-b border-latte-200 p-6">
        <h2 className="text-lg font-semibold text-espresso-950">
          Service history
        </h2>

        <p className="mt-1 text-sm text-steam-400">
          Completed service visits associated with this machine.
        </p>
      </div>

      {result.records.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm text-steam-400">
            No completed service records available.
          </p>

          <p className="mt-2 text-xs text-steam-400">
            Completed service visits visible to your
            account will appear here.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-latte-200">
          {result.records.map((record) => {
            const outcome = getOutcomePresentation(
              record.outcome,
            );

            return (
              <li
                key={`${record.summary_id}:${record.machine_id}`}
                className="p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-espresso-950">
                      {record.client_name ||
                        "Client unavailable"}
                    </h3>

                    <p className="mt-1 text-sm text-steam-400">
                      {formatMachineDateTime(
                        record.completed_at,
                      )}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${outcome.className}`}
                  >
                    {outcome.label}
                  </span>
                </div>

                <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-steam-400">
                      Completed by
                    </dt>

                    <dd className="mt-1 font-medium text-espresso-950">
                      {record.completed_by_name ||
                        "Unavailable"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-steam-400">
                      Visit status
                    </dt>

                    <dd className="mt-1 font-medium text-espresso-950">
                      Completed
                    </dd>
                  </div>

                  <div>
                    <dt className="text-steam-400">
                      Service workflow
                    </dt>

                    <dd className="mt-1 font-medium text-espresso-950">
                      {record.visit_type === "multi_machine"
                        ? "Multi-machine"
                        : "Legacy single-machine"}
                    </dd>
                  </div>
                </dl>

                {record.reason && (
                  <div className="mt-4 rounded-xl bg-latte-100 p-4">
                    <p className="text-xs font-medium text-steam-400">
                      Service notes
                    </p>

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-espresso-950">
                      {record.reason}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <MachineHistoryPagination
        machineId={machineId}
        tab="service"
        result={result}
      />
    </section>
  );
}