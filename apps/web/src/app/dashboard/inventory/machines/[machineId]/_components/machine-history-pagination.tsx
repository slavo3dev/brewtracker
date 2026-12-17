import Link from "next/link";

import type {
  MachineDetailsTab,
  MachineHistoryResult,
} from "@/lib/inventory/machines/machine-details.types";

import {
  MACHINES_PATH,
} from "@/lib/inventory/machines/machine.constants";

type Props = {
  machineId: string;
  tab: MachineDetailsTab;
  result: MachineHistoryResult<unknown>;
};

export function MachineHistoryPagination({
  machineId,
  tab,
  result,
}: Props) {
  const { total, page, pageSize, totalPages } = result;

  if (total === 0) return null;

  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  function getPageHref(nextPage: number) {
    return `${MACHINES_PATH}/${machineId}?tab=${tab}&page=${nextPage}`;
  }

  const buttonClass =
    "rounded-lg border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-950 hover:bg-latte-100";

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-latte-200 px-5 py-4">
      <p className="text-sm text-steam-400">
        Showing {first}–{last} of {total} records
      </p>

      <div className="flex items-center gap-3">
        {page > 1 ? (
          <Link
            href={getPageHref(page - 1)}
            className={buttonClass}
          >
            Previous
          </Link>
        ) : (
          <span className={`${buttonClass} opacity-40`}>
            Previous
          </span>
        )}

        <span className="text-sm text-steam-400">
          {page} / {totalPages}
        </span>

        {page < totalPages ? (
          <Link
            href={getPageHref(page + 1)}
            className={buttonClass}
          >
            Next
          </Link>
        ) : (
          <span className={`${buttonClass} opacity-40`}>
            Next
          </span>
        )}
      </div>
    </div>
  );
}