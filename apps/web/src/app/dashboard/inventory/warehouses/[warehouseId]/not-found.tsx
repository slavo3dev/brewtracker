import Link from "next/link";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

export default function WarehouseNotFound() {
  return (
    <main className="mx-auto max-w-screen-2xl px-6 py-10">
      <div className="rounded-2xl border border-latte-200 bg-crema-0 px-6 py-16 text-center">
        <h1 className="text-2xl font-semibold text-espresso-950">
          Warehouse not found
        </h1>

        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-steam-400">
          The requested warehouse does not exist
          or is unavailable to your account.
        </p>

        <Link
          href={WAREHOUSES_PATH}
          className="mt-6 inline-flex rounded-full bg-espresso-950 px-6 py-2.5 text-sm font-medium text-crema-50"
        >
          Back to warehouses
        </Link>
      </div>
    </main>
  );
}