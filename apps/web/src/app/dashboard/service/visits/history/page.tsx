import Link from "next/link";

import { requireAdmin } from "@/lib/auth/require-admin";
import { createClient } from "@/lib/supabase/server";

import { ServiceNavigation } from "../../service-navigation";
import { ServiceVisitCard } from "../../service-visit-card";
import { loadCompletedServiceVisits } from "../../service-visit.service";

const PAGE_SIZE = 10;
const HISTORY_PATH = "/dashboard/service/visits/history";

type SearchParams = {
  page?: string | string[];
  clientId?: string | string[];
  driverId?: string | string[];
  dateFrom?: string | string[];
  dateTo?: string | string[];
};

type Props = {
  searchParams: Promise<SearchParams>;
};

function single(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function positivePage(value: string): number {
  const number = Number(value);

  return Number.isSafeInteger(number) && number > 0 ? number : 1;
}

function dateFilter(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";

  const date = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : "";
}

function historyHref(
  filters: {
    clientId: string;
    driverId: string;
    dateFrom: string;
    dateTo: string;
  },
  page: number,
): string {
  const params = new URLSearchParams();

  if (filters.clientId) params.set("clientId", filters.clientId);
  if (filters.driverId) params.set("driverId", filters.driverId);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);

  params.set("page", String(page));

  return `${HISTORY_PATH}?${params.toString()}`;
}

export default async function CompletedVisitHistoryPage({
  searchParams,
}: Props) {
  await requireAdmin();

  const params = await searchParams;

  const filters = {
    clientId: single(params.clientId),
    driverId: single(params.driverId),
    dateFrom: dateFilter(single(params.dateFrom)),
    dateTo: dateFilter(single(params.dateTo)),
  };

  const requestedPage = positivePage(single(params.page));

  const supabase = await createClient();

  const [clientsResult, driversResult, initialHistory] = await Promise.all([
    supabase.from("clients").select("id, name").order("name"),

    supabase
      .from("users")
      .select("id, full_name")
      .eq("role", "driver")
      .order("full_name"),

    loadCompletedServiceVisits({
      ...filters,
      page: requestedPage,
      pageSize: PAGE_SIZE,
    }),
  ]);

  if (clientsResult.error) {
    throw new Error(`Unable to load clients: ${clientsResult.error.message}`);
  }

  if (driversResult.error) {
    throw new Error(`Unable to load drivers: ${driversResult.error.message}`);
  }

  const totalPages = Math.max(1, Math.ceil(initialHistory.total / PAGE_SIZE));

  const currentPage = Math.min(requestedPage, totalPages);

  // If an out-of-range page was requested, fetch the last valid page.
  const history =
    currentPage === requestedPage
      ? initialHistory
      : await loadCompletedServiceVisits({
          ...filters,
          page: currentPage,
          pageSize: PAGE_SIZE,
        });

  const start = history.total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;

  const end = Math.min(currentPage * PAGE_SIZE, history.total);

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div>
        <p className="text-sm font-medium text-copper-600">Service</p>

        <h1 className="mt-1 text-display text-3xl text-espresso-950">
          Completed Service History
        </h1>

        <p className="mt-2 max-w-2xl text-sm leading-6 text-steam-400">
          Browse completed client visits, machine service details, photos, drink
          counts, and client signatures.
        </p>
      </div>

      <ServiceNavigation />

      <section className="mt-8 rounded-2xl border border-latte-200 bg-crema-0 p-5">
        <h2 className="text-lg font-semibold text-espresso-950">
          Filter visits
        </h2>

        <form
          action={HISTORY_PATH}
          method="GET"
          className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="grid gap-2 text-sm font-medium text-espresso-800">
            Client
            <select
              name="clientId"
              defaultValue={filters.clientId}
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2"
            >
              <option value="">All clients</option>

              {(clientsResult.data ?? []).map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-2 text-sm font-medium text-espresso-800">
            Driver
            <select
              name="driverId"
              defaultValue={filters.driverId}
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2"
            >
              <option value="">All drivers</option>

              {(driversResult.data ?? []).map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.full_name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-2 text-sm font-medium text-espresso-800">
            From date (UTC)
            <input
              type="date"
              name="dateFrom"
              defaultValue={filters.dateFrom}
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2"
            />
          </label>

          <label className="grid gap-2 text-sm font-medium text-espresso-800">
            To date (UTC)
            <input
              type="date"
              name="dateTo"
              defaultValue={filters.dateTo}
              className="w-full rounded-xl border border-latte-200 bg-white px-3 py-2"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
            <button
              type="submit"
              className="rounded-full bg-copper-600 px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              Apply filters
            </button>

            <Link
              href={HISTORY_PATH}
              className="rounded-full border border-latte-200 px-5 py-2 text-sm font-medium text-espresso-800"
            >
              Clear filters
            </Link>
          </div>
        </form>
      </section>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-espresso-950">
              Completed visits
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              Showing {start}–{end} of {history.total} visits
            </p>
          </div>
        </div>

        {history.visits.length > 0 ? (
          <div className="mt-5 grid gap-4">
            {history.visits.map((visit) => (
              <ServiceVisitCard key={visit.id} visit={visit} />
            ))}
          </div>
        ) : (
          <div className="mt-5 rounded-2xl border border-dashed border-latte-200 bg-crema-0 px-6 py-12 text-center">
            <p className="font-medium text-espresso-950">
              No completed visits found
            </p>

            <p className="mt-1 text-sm text-steam-400">
              Try adjusting the selected filters.
            </p>
          </div>
        )}

        {totalPages > 1 && (
          <nav
            aria-label="Completed service history pagination"
            className="mt-6 flex items-center justify-between gap-4"
          >
            {currentPage > 1 ? (
              <Link
                href={historyHref(filters, currentPage - 1)}
                className="rounded-full border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-800"
              >
                Previous
              </Link>
            ) : (
              <span className="rounded-full border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-800 opacity-40">
                Previous
              </span>
            )}

            <p className="text-sm text-steam-400">
              Page {currentPage} of {totalPages}
            </p>

            {currentPage < totalPages ? (
              <Link
                href={historyHref(filters, currentPage + 1)}
                className="rounded-full border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-800"
              >
                Next
              </Link>
            ) : (
              <span className="rounded-full border border-latte-200 px-4 py-2 text-sm font-medium text-espresso-800 opacity-40">
                Next
              </span>
            )}
          </nav>
        )}
      </section>
    </main>
  );
}
