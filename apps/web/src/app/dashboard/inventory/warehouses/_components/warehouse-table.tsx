import Link from "next/link";

import {
  WAREHOUSES_PATH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import type {
  ManagedWarehouse,
  WarehouseMenuAction,
} from "@/lib/inventory/warehouses/warehouse.types";

import {
  formatWarehouseAddress,
  hasWarehouseGeofence,
} from "@/lib/inventory/warehouses/warehouse.utils";

import {
  WarehouseStatusBadge,
} from "./warehouse-status-badge";

import {
  WarehouseActionsMenu,
} from "./warehouse-actions-menu";

type Props = {
  warehouses: ManagedWarehouse[];
  isCeo: boolean;
  onAction: (
    warehouse: ManagedWarehouse,
    action: WarehouseMenuAction,
  ) => void;
};

const headerClass =
  "whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-steam-400";

const cellClass =
  "px-4 py-4 text-sm text-espresso-950";

export function WarehouseTable({
  warehouses,
  isCeo,
  onAction,
}: Props) {
  if (warehouses.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-latte-200 px-6 py-12 text-center">
        <h3 className="font-medium text-espresso-950">
          No warehouses found
        </h3>

        <p className="mt-2 text-sm text-steam-400">
          No warehouses match the selected filters.
          Try changing your search or filters.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-latte-200 bg-crema-0 has-[[aria-expanded=true]]:pb-28">
      <table className="w-full border-collapse">
        <thead className="border-b border-latte-200 bg-latte-100">
          <tr>
            <th
              scope="col"
              className={headerClass}
            >
              Warehouse
            </th>

            <th
              scope="col"
              className={headerClass}
            >
              Address
            </th>

            <th
              scope="col"
              className={headerClass}
            >
              Region
            </th>

            <th
              scope="col"
              className={headerClass}
            >
              Products
            </th>

            <th
              scope="col"
              className={headerClass}
            >
              Geofence
            </th>

            <th
              scope="col"
              className={headerClass}
            >
              Status
            </th>

            <th
              scope="col"
              className={`${headerClass} text-right`}
            >
              Actions
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-latte-200">
          {warehouses.map((warehouse) => (
            <tr
              key={warehouse.id}
              className="transition-colors hover:bg-latte-100/40"
            >
              <td className={cellClass}>
                <div className="min-w-44">
                  <Link
                    href={`${WAREHOUSES_PATH}/${warehouse.id}`}
                    className="font-medium text-espresso-950 transition hover:text-copper-500 hover:underline"
                  >
                    {warehouse.name}
                  </Link>

                  <p className="mt-1 text-xs text-steam-400">
                    {warehouse.code}
                  </p>
                </div>
              </td>

              <td className={cellClass}>
                <div className="min-w-36">
                  {formatWarehouseAddress(
                    warehouse,
                  )}
                </div>
              </td>

              <td className={cellClass}>
                {warehouse.region || (
                  <span className="text-amber-700">
                    Not assigned
                  </span>
                )}
              </td>

              <td className={cellClass}>
                <span className="font-medium tabular-nums">
                  {warehouse.assignedProductCount}
                </span>
              </td>

              <td className={cellClass}>
                {hasWarehouseGeofence(
                  warehouse,
                ) ? (
                  <span className="whitespace-nowrap text-xs font-medium text-emerald-700">
                    Configured
                  </span>
                ) : (
                  <span className="whitespace-nowrap text-xs font-medium text-amber-700">
                    Not configured
                  </span>
                )}
              </td>

              <td className={cellClass}>
                <WarehouseStatusBadge
                  status={warehouse.status}
                />
              </td>

              <td className={`${cellClass} text-right`}>
                <WarehouseActionsMenu
                  warehouseName={warehouse.name}
                  status={warehouse.status}
                  isCeo={isCeo}
                  onAction={(action) =>
                    onAction(warehouse, action)
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}