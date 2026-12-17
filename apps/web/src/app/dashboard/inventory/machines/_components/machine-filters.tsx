"use client";

import {
  useRouter,
  usePathname,
} from "next/navigation";

import {
  MACHINE_STATUSES,
  MACHINE_STATUS_LABELS,
} from "@/lib/inventory/machines/machine.constants";

import type { MachineFilters as Filters } from "@/lib/inventory/machines/machine.types";

type Props = {
  filters: Filters;
  regions: string[];
  showRegionFilter: boolean;
};

const inputClass =
  "rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm text-espresso-950";

export function MachineFilters({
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

    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams();

    for (const key of [
      "search",
      "status",
      "region",
      "location",
    ]) {
      const value = String(data.get(key) ?? "").trim();

      if (value && value !== "all") {
        params.set(key, value);
      }
    }

    const query = params.toString();

    router.push(
      query ? `${pathname}?${query}` : pathname,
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
        aria-label="Search machines"
        defaultValue={filters.search}
        placeholder="Search name, model, serial or QR..."
        maxLength={100}
        className={`${inputClass} min-w-56 flex-1`}
      />

      <select
        name="status"
        aria-label="Machine status"
        defaultValue={filters.status}
        className={inputClass}
      >
        <option value="all">All statuses</option>

        {MACHINE_STATUSES.map((status) => (
          <option key={status} value={status}>
            {MACHINE_STATUS_LABELS[status]}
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
          <option value="">All regions</option>

          {regions.map((region) => (
            <option key={region} value={region}>
              {region}
            </option>
          ))}
        </select>
      )}

      <select
        name="location"
        aria-label="Location type"
        defaultValue={filters.location}
        className={inputClass}
      >
        <option value="all">All locations</option>
        <option value="client">Client</option>
        <option value="warehouse">Warehouse</option>
        <option value="unassigned">Unassigned</option>
      </select>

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