
"use client";

import type { ComponentProps } from "react";
import { useMemo, useState } from "react";

import { SearchIcon } from "@/components/ui/icons";

import type { RouteTemplate } from "@/lib/routes/route-template-service";

import type {
  RouteTemplateException,
  RouteTemplateStopException,
} from "@/lib/routes/route-template-exception-service";

import { RouteTemplateCard } from "./route-template-card";

type CardProps = ComponentProps<typeof RouteTemplateCard>;

type Props = Pick<
  CardProps,
  "drivers" | "warehouses" | "clients" | "machines"
> & {
  templates: RouteTemplate[];

  exceptionsByTemplate: Record<string, RouteTemplateException[]>;

  stopExceptionsByTemplate: Record<
    string,
    RouteTemplateStopException[]
  >;
};

const PAGE_SIZE = 10;

const WEEKDAYS = [
  { value: "monday", label: "Monday" },
  { value: "tuesday", label: "Tuesday" },
  { value: "wednesday", label: "Wednesday" },
  { value: "thursday", label: "Thursday" },
  { value: "friday", label: "Friday" },
  { value: "saturday", label: "Saturday" },
  { value: "sunday", label: "Sunday" },
] as const;

type Weekday = (typeof WEEKDAYS)[number]["value"];

type TemplateStatus = "" | "active" | "inactive";

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500 focus:ring-2 focus:ring-copper-500/20";

const paginationButtonClass =
  "rounded-full border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-800 disabled:cursor-not-allowed disabled:opacity-40";

export function RouteTemplateList({
  templates,
  exceptionsByTemplate,
  stopExceptionsByTemplate,
  drivers,
  warehouses,
  clients,
  machines,
}: Props) {
  const [search, setSearch] = useState("");
  const [driverId, setDriverId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [status, setStatus] = useState<TemplateStatus>("");
  const [weekday, setWeekday] = useState<Weekday | "">("");
  const [page, setPage] = useState(1);

  const filteredTemplates = useMemo(() => {
    const query = search.trim().toLowerCase();

    return templates.filter((template) => {
      const searchableText = [
        template.name,
        template.driver?.full_name,
        template.driver?.email,
        template.warehouse?.name,
        template.notes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !query || searchableText.includes(query);

      const matchesDriver =
        !driverId || template.driver_id === driverId;

      const matchesWarehouse =
        !warehouseId || template.warehouse_id === warehouseId;

      const matchesStatus =
        !status ||
        template.is_active === (status === "active");

      const matchesWeekday =
        !weekday || template[weekday];

      return (
        matchesSearch &&
        matchesDriver &&
        matchesWarehouse &&
        matchesStatus &&
        matchesWeekday
      );
    });
  }, [
    templates,
    search,
    driverId,
    warehouseId,
    status,
    weekday,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTemplates.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, totalPages);

  const visibleTemplates = filteredTemplates.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const hasFilters = Boolean(
    search || driverId || warehouseId || status || weekday,
  );

  const firstVisible =
    filteredTemplates.length === 0
      ? 0
      : (currentPage - 1) * PAGE_SIZE + 1;

  const lastVisible = Math.min(
    currentPage * PAGE_SIZE,
    filteredTemplates.length,
  );

  function clearFilters() {
    setSearch("");
    setDriverId("");
    setWarehouseId("");
    setStatus("");
    setWeekday("");
    setPage(1);
  }

  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold text-espresso-950">
            Recurring schedules
          </h3>

          <p className="mt-1 text-sm text-steam-400">
            Showing {filteredTemplates.length} of{" "}
            {templates.length} templates
          </p>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-left text-sm font-medium text-copper-600 hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      <div className="mb-5 grid gap-3 rounded-2xl border border-latte-200 bg-crema-0 p-4 shadow-sm md:grid-cols-2 xl:grid-cols-5">
        <label className="relative">
          <span className="sr-only">
            Search route templates
          </span>

          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steam-400" />

          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search templates"
            className={`${inputClass} pl-9`}
          />
        </label>

        <select
          aria-label="Filter by driver"
          value={driverId}
          onChange={(event) => {
            setDriverId(event.target.value);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="">All drivers</option>

          {drivers.map((driver) => (
            <option key={driver.id} value={driver.id}>
              {driver.full_name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by warehouse"
          value={warehouseId}
          onChange={(event) => {
            setWarehouseId(event.target.value);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="">All warehouses</option>

          {warehouses.map((warehouse) => (
            <option key={warehouse.id} value={warehouse.id}>
              {warehouse.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as TemplateStatus);
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>

        <select
          aria-label="Filter by weekday"
          value={weekday}
          onChange={(event) => {
            setWeekday(event.target.value as Weekday | "");
            setPage(1);
          }}
          className={inputClass}
        >
          <option value="">All weekdays</option>

          {WEEKDAYS.map((day) => (
            <option key={day.value} value={day.value}>
              {day.label}
            </option>
          ))}
        </select>
      </div>

      {visibleTemplates.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-latte-200 bg-crema-0 p-10 text-center">
          <p className="font-medium text-espresso-950">
            {templates.length === 0
              ? "No route templates"
              : "No matching route templates"}
          </p>

          <p className="mt-1 text-sm text-steam-400">
            {templates.length === 0
              ? "Create your first recurring route schedule above."
              : "No recurring routes match the selected filters."}
          </p>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 text-sm font-medium text-copper-600 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5">
          {visibleTemplates.map((template) => (
            <RouteTemplateCard
              key={template.id}
              template={template}
              exceptions={exceptionsByTemplate[template.id] ?? []}
              stopExceptions={
                stopExceptionsByTemplate[template.id] ?? []
              }
              drivers={drivers}
              warehouses={warehouses}
              clients={clients}
              machines={machines}
            />
          ))}
        </div>
      )}

      {filteredTemplates.length > 0 && (
        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-steam-400">
            Showing {firstVisible}–{lastVisible} of{" "}
            {filteredTemplates.length} templates
          </p>

          {totalPages > 1 && (
            <nav
              aria-label="Route template pagination"
              className="flex items-center justify-between gap-4"
            >
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setPage(currentPage - 1)}
                className={paginationButtonClass}
              >
                Previous
              </button>

              <p
                aria-live="polite"
                className="text-sm text-steam-400"
              >
                Page {currentPage} of {totalPages}
              </p>

              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setPage(currentPage + 1)}
                className={paginationButtonClass}
              >
                Next
              </button>
            </nav>
          )}
        </div>
      )}
    </section>
  );
}
