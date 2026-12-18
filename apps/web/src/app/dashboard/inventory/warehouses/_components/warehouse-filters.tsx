"use client";

import {
  useRouter,
  usePathname,
} from "next/navigation";

import {
  WAREHOUSE_STATUSES,
  WAREHOUSE_STATUS_LABELS,
  WAREHOUSE_SEARCH_MAX_LENGTH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import type {
  WarehouseFilters as Filters,
} from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  filters: Filters;
  regions: string[];
  showRegionFilter: boolean;
};

const inputClass =
  "rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm text-espresso-950";

export function WarehouseFilters({
  filters,
  regions,
  showRegionFilter,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();

  function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const data = new FormData(
      event.currentTarget,
    );

    const params = new URLSearchParams();

    const search = String(
      data.get("search") ?? "",
    ).trim();

    const status = String(
      data.get("status") ?? "all",
    );

    const region = String(
      data.get("region") ?? "",
    ).trim();

    if (search) {
      params.set("search", search);
    }

    if (status !== "all") {
      params.set("status", status);
    }

    if (showRegionFilter && region) {
      params.set("region", region);
    }

    const query = params.toString();

    router.push(
      query
        ? `${pathname}?${query}`
        : pathname,
    );
  }

  return (
    <form
      key={JSON.stringify(filters)}
      onSubmit={handleSubmit}
      className="flex flex-wrap items-center gap-3"
    >
      <input
        name="search"
        aria-label="Search warehouses"
        defaultValue={filters.search}
        placeholder="Search name, code, address or city..."
        maxLength={WAREHOUSE_SEARCH_MAX_LENGTH}
        className={`${inputClass} min-w-56 flex-1`}
      />

      <select
        name="status"
        aria-label="Warehouse status"
        defaultValue={filters.status}
        className={inputClass}
      >
        <option value="all">
          All statuses
        </option>

        {WAREHOUSE_STATUSES.map((status) => (
          <option
            key={status}
            value={status}
          >
            {WAREHOUSE_STATUS_LABELS[status]}
          </option>
        ))}
      </select>

      {showRegionFilter && (
        <select
          name="region"
          aria-label="Region"
          defaultValue={filters.region}
          className={inputClass}
        >
          <option value="">
            All regions
          </option>

          {filters.region &&
            !regions.includes(filters.region) && (
              <option value={filters.region}>
                {filters.region}
              </option>
            )}

          {regions.map((region) => (
            <option
              key={region}
              value={region}
            >
              {region}
            </option>
          ))}
        </select>
      )}

      <button
        type="submit"
        className="rounded-full bg-espresso-950 px-5 py-2.5 text-sm text-crema-50"
      >
        Apply filters
      </button>

      <button
        type="button"
        onClick={() => router.push(pathname)}
        className="rounded-full border border-latte-200 px-5 py-2.5 text-sm"
      >
        Reset
      </button>
    </form>
  );
}