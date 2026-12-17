import type {
  MachineMeterHistoryRecord,
  MachineHistoryResult,
} from "@/lib/inventory/machines/machine-details.types";

import {
  formatMachineDateTime,
  formatMachineCount,
} from "@/lib/inventory/machines/machine-details.utils";

import {
  MachineHistoryPagination,
} from "./machine-history-pagination";

type Props = {
  machineId: string;
  result: MachineHistoryResult<MachineMeterHistoryRecord>;
};

const headerClass =
  "whitespace-nowrap px-5 py-3 text-left text-xs font-semibold text-steam-400";

const cellClass =
  "px-5 py-4 text-sm text-espresso-950";

export function MachineMeterHistory({
  machineId,
  result,
}: Props) {
  return (
    <section className="overflow-hidden rounded-2xl border border-latte-200 bg-crema-0">
      <div className="border-b border-latte-200 p-6">
        <h2 className="text-lg font-semibold text-espresso-950">
          Cup meter history
        </h2>

        <p className="mt-1 text-sm text-steam-400">
          Recorded running totals and archive totals
          for this machine.
        </p>
      </div>

      {result.records.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm text-steam-400">
            No cup meter readings available.
          </p>

          <p className="mt-2 text-xs text-steam-400">
            Readings submitted during service visits
            and visible to your account will appear here.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-max">
            <thead className="border-b border-latte-200 bg-latte-100">
              <tr>
                {[
                  "Recorded at",
                  "Running total",
                  "Archive total",
                  "Recorded by",
                  "Notes",
                ].map((heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className={headerClass}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-latte-200">
              {result.records.map((record) => (
                <tr key={record.id}>
                  <td className={cellClass}>
                    {formatMachineDateTime(
                      record.recorded_at,
                    )}
                  </td>

                  <td
                    className={`${cellClass} font-semibold tabular-nums`}
                  >
                    {formatMachineCount(
                      record.reading,
                    )}
                  </td>

                  <td
                    className={`${cellClass} font-semibold tabular-nums`}
                  >
                    {formatMachineCount(
                      record.archive_total,
                    )}
                  </td>

                  <td className={cellClass}>
                    {record.recordedBy?.full_name ||
                      "Unavailable"}
                  </td>

                  <td className={cellClass}>
                    <p className="max-w-xs whitespace-pre-wrap break-words">
                      {record.notes || "—"}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <MachineHistoryPagination
        machineId={machineId}
        tab="meter"
        result={result}
      />
    </section>
  );
}