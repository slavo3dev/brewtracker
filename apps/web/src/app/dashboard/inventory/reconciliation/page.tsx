import Link from "next/link";

import { requireAdmin } from "@/lib/auth/require-admin";

import {
  getInventoryReconciliationData,
  getDriverExpectedInventory,
  type InventoryExpectedBalance,
} from "@/lib/inventory/inventory-service";

import { InventoryReconciliationForm } from "./inventory-reconciliation-form";

type PageProps = {
  searchParams: Promise<{
    driverId?: string | string[];
  }>;
};

export default async function InventoryReconciliationPage({
  searchParams,
}: PageProps) {
  const profile = await requireAdmin();

  const params = await searchParams;

  const { drivers, products } =
    await getInventoryReconciliationData();

  const requestedDriverId =
    typeof params.driverId === "string"
      ? params.driverId
      : "";

  const selectedDriver = drivers.find(
    (driver) =>
      driver.id === requestedDriverId &&
      (
        profile.role === "ceo" ||
        (
          profile.role === "manager" &&
          Boolean(profile.region?.trim()) &&
          driver.region === profile.region
        )
      ),
  );

  let initialDriverId = "";
  let initialExpected: InventoryExpectedBalance[] = [];
  let initialLoadError: string | null = null;

  if (selectedDriver) {
    try {
      initialExpected = await getDriverExpectedInventory(
        selectedDriver.id,
      );

      initialDriverId = selectedDriver.id;
    } catch {
      initialLoadError =
        "Unable to load the selected driver's inventory. Please select the driver again.";
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-display text-3xl text-espresso-950">
            Inventory Reconciliation
          </h1>
          
          <p className="mt-2 max-w-2xl text-sm text-steam-400">
            Compare a driver&apos;s expected van inventory with
            the physical count and record any variance.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/dashboard/inventory/reconciliation/history"
            className="inline-flex items-center justify-center rounded-full border border-latte-200 bg-crema-0 px-4 py-2.5 text-sm font-medium text-espresso-800 transition hover:bg-latte-100"
          >
            Reconciliation history
          </Link>

          <Link
            href="/dashboard/inventory"
            className="inline-flex items-center justify-center rounded-full border border-latte-200 bg-crema-0 px-4 py-2.5 text-sm font-medium text-espresso-800 transition hover:bg-latte-100"
          >
            Back to Inventory
          </Link>
        </div>
      </div>

      {initialLoadError ? (
        <div
          role="alert"
          className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          {initialLoadError}
        </div>
      ) : null}

      <InventoryReconciliationForm
        key={initialDriverId}
        drivers={drivers}
        products={products}
        initialDriverId={initialDriverId}
        initialExpected={initialExpected}
      />
    </main>
  );
}