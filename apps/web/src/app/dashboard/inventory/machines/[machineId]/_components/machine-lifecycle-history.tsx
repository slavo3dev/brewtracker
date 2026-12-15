import type {
  MachineLifecycleHistory as LifecycleRecord,
  MachineHistoryResult,
} from "@/lib/inventory/machines/machine-details.types";

import {
  formatMachineDateTime,
} from "@/lib/inventory/machines/machine-details.utils";

import {
  MachineStatusBadge,
} from "../../_components/machine-status-badge";

import {
  MachineHistoryPagination,
} from "./machine-history-pagination";

type Props = {
  machineId: string;
  result: MachineHistoryResult<LifecycleRecord>;
};

export function MachineLifecycleHistory({
  machineId,
  result,
}: Props) {
  return (
    <section className="overflow-hidden rounded-2xl border border-latte-200 bg-crema-0">
      <div className="border-b border-latte-200 p-6">
        <h2 className="text-lg font-semibold text-espresso-950">
          Lifecycle history
        </h2>

        <p className="mt-1 text-sm text-steam-400">
          Registration, operational status changes,
          archiving and restoration.
        </p>
      </div>

      {result.records.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm text-steam-400">
            No lifecycle events recorded.
          </p>

          <p className="mt-2 text-xs text-steam-400">
            Events recorded before the machine management
            feature was introduced may not be available.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-latte-200">
          {result.records.map((record) => (
            <li key={record.id} className="p-6">
              <div className="flex flex-wrap items-center gap-3">
                {record.previous_status ? (
                  <MachineStatusBadge
                    status={record.previous_status}
                  />
                ) : (
                  <span className="text-sm text-steam-400">
                    Registration
                  </span>
                )}

                <span
                  aria-hidden="true"
                  className="text-steam-400"
                >
                  →
                </span>

                <MachineStatusBadge
                  status={record.new_status}
                />
              </div>

              <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-steam-400">
                    Changed at
                  </dt>

                  <dd className="mt-1 font-medium text-espresso-950">
                    {formatMachineDateTime(
                      record.changed_at,
                    )}
                  </dd>
                </div>

                <div>
                  <dt className="text-steam-400">
                    Changed by
                  </dt>

                  <dd className="mt-1 font-medium text-espresso-950">
                    {record.changedBy?.full_name ||
                      "Unavailable"}
                  </dd>
                </div>

                <div>
                  <dt className="text-steam-400">
                    Region
                  </dt>

                  <dd className="mt-1 font-medium text-espresso-950">
                    {record.region || "—"}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 rounded-xl bg-latte-100 p-4">
                <p className="text-xs font-medium text-steam-400">
                  Reason
                </p>

                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-espresso-950">
                  {record.reason}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}

      <MachineHistoryPagination
        machineId={machineId}
        tab="lifecycle"
        result={result}
      />
    </section>
  );
}