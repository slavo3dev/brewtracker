import type {
  MachineAssignmentHistory as AssignmentRecord,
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
  result: MachineHistoryResult<AssignmentRecord>;
};

function getLocationName(record: AssignmentRecord) {
  if (record.client_id) {
    return record.client?.name ?? "Assigned client";
  }

  if (record.warehouse_id) {
    return record.warehouse?.name ?? "Assigned warehouse";
  }

  return "Unassigned";
}

export function MachineAssignmentHistory({
  machineId,
  result,
}: Props) {
  return (
    <section className="overflow-hidden rounded-2xl border border-latte-200 bg-crema-0">
      <div className="border-b border-latte-200 p-6">
        <h2 className="text-lg font-semibold text-espresso-950">
          Assignment history
        </h2>

        <p className="mt-1 text-sm text-steam-400">
          Current and previous physical machine locations.
        </p>
      </div>

      {result.records.length === 0 ? (
        <div className="p-10 text-center text-sm text-steam-400">
          No assignment history available.
        </div>
      ) : (
        <ol className="divide-y divide-latte-200">
          {result.records.map((record) => {
            const isCurrent = !record.unassigned_at;

            return (
              <li key={record.id} className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-espresso-950">
                      {getLocationName(record)}
                    </h3>

                    <p className="mt-1 text-sm text-steam-400">
                      {record.client_id
                        ? "Client"
                        : "Warehouse"}
                      {" · "}
                      {record.region || "Unknown region"}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      isCurrent
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {isCurrent ? "Current" : "Previous"}
                  </span>
                </div>

                <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-steam-400">
                      Assigned at
                    </dt>
                    <dd className="mt-1 font-medium text-espresso-950">
                      {formatMachineDateTime(
                        record.assigned_at,
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-steam-400">
                      Assigned by
                    </dt>
                    <dd className="mt-1 font-medium text-espresso-950">
                      {record.assignedBy?.full_name ||
                        (record.is_initial_snapshot
                          ? "System migration"
                          : "Unavailable")}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-steam-400">
                      Unassigned at
                    </dt>
                    <dd className="mt-1 font-medium text-espresso-950">
                      {record.unassigned_at
                        ? formatMachineDateTime(
                            record.unassigned_at,
                          )
                        : "Current assignment"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-steam-400">
                      Unassigned by
                    </dt>
                    <dd className="mt-1 font-medium text-espresso-950">
                      {record.unassigned_at
                        ? record.unassignedBy?.full_name ||
                          "Unavailable"
                        : "—"}
                    </dd>
                  </div>
                </dl>

                {record.is_initial_snapshot && (
                  <p className="mt-4 text-xs text-steam-400">
                    Initial assignment snapshot. The recorded
                    date represents the migration date, not
                    necessarily the original installation date.
                  </p>
                )}

                {record.notes && (
                  <div className="mt-4 rounded-xl bg-latte-100 p-4">
                    <p className="text-xs font-medium text-steam-400">
                      Assignment notes
                    </p>

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-espresso-950">
                      {record.notes}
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
        tab="assignment"
        result={result}
      />
    </section>
  );
}