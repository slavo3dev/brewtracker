import {
  WAREHOUSE_MOVEMENT_TYPE_LABELS,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.constants";

import type {
  WarehouseMovement,
} from "@/lib/inventory/warehouses/warehouse-reconciliation.types";

type Props = {
  movements: WarehouseMovement[];

  onViewReconciliation: (
    reconciliationId: string,
  ) => void;
};

// ============================================================
// Formatting
// ============================================================

function formatMovementDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value));
}

function formatQuantity(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 3,
  }).format(value);
}

function formatSignedQuantity(value: number): string {
  return `${value > 0 ? "+" : ""}${formatQuantity(value)}`;
}

// ============================================================
// Movement reference
// ============================================================

function MovementReference({
  movement,
  onViewReconciliation,
}: {
  movement: WarehouseMovement;
  onViewReconciliation: Props["onViewReconciliation"];
}) {
  if (movement.reconciliation_id) {
    const reconciliationId =
      movement.reconciliation_id;

    return (
      <button
        type="button"
        onClick={() =>
          onViewReconciliation(reconciliationId)
        }
        className="text-sm font-medium text-copper-500 hover:underline"
      >
        View reconciliation
      </button>
    );
  }

  if (movement.receipt_id) {
    return (
      <div className="space-y-1">
        <p className="text-sm text-espresso-950">
          {movement.supplier_name ??
            "Supplier receipt"}
        </p>

        {movement.delivery_reference && (
          <p className="text-xs text-steam-400">
            Ref: {movement.delivery_reference}
          </p>
        )}
      </div>
    );
  }

  if (movement.initialization_id) {
    return (
      <span className="text-sm text-steam-400">
        Opening stock
      </span>
    );
  }

  if (movement.adjustment_id) {
    return (
      <span className="text-sm text-steam-400">
        {movement.adjustment_type === "write_off"
          ? "Stock write-off"
          : "Manual adjustment"}
      </span>
    );
  }

  return (
    <span className="text-sm text-steam-400">
      —
    </span>
  );
}

// ============================================================
// Movement ledger table
// ============================================================

export function WarehouseMovementsTable({
  movements,
  onViewReconciliation,
}: Props) {
  if (movements.length === 0) {
    return (
      <div className="rounded-2xl border border-latte-200 bg-white px-6 py-12 text-center">
        <h3 className="font-medium text-espresso-950">
          No inventory movements found
        </h3>

        <p className="mt-2 text-sm text-steam-400">
          No warehouse movements match the selected
          filters.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-latte-200 bg-white">
      <table className="w-full min-w-[1100px] text-left text-sm">
        <thead className="border-b border-latte-200 bg-latte-50">
          <tr className="text-xs font-medium text-steam-400">
            <th className="px-4 py-4">
              Date / Time (UTC)
            </th>

            <th className="px-4 py-4">
              Product
            </th>

            <th className="px-4 py-4">
              Movement type
            </th>

            <th className="px-4 py-4 text-right">
              Quantity
            </th>

            <th className="px-4 py-4">
              Recorded by
            </th>

            <th className="px-4 py-4">
              Reference
            </th>

            <th className="px-4 py-4">
              Reason
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-latte-200">
          {movements.map((movement) => {
            const isIncoming =
              movement.direction === "incoming";

            return (
              <tr
                key={movement.id}
                className="align-top transition hover:bg-latte-50/50"
              >
                {/* Date */}

                <td className="whitespace-nowrap px-4 py-4 text-espresso-950">
                  {formatMovementDate(
                    movement.occurred_at,
                  )}
                </td>

                {/* Product */}

                <td className="px-4 py-4">
                  <p className="font-medium text-espresso-950">
                    {movement.product_name}
                  </p>

                  <p className="mt-1 text-xs text-steam-400">
                    SKU: {movement.sku ?? "No SKU"}
                  </p>

                  {movement.package_description_snapshot && (
                    <p className="mt-1 text-xs text-steam-400">
                      {
                        movement.package_description_snapshot
                      }
                    </p>
                  )}
                </td>

                {/* Movement type */}

                <td className="px-4 py-4">
                  <p className="font-medium text-espresso-950">
                    {
                      WAREHOUSE_MOVEMENT_TYPE_LABELS[
                        movement.movement_type
                      ]
                    }
                  </p>

                  <span
                    className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                      isIncoming
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {isIncoming
                      ? "Incoming"
                      : "Outgoing"}
                  </span>
                </td>

                {/* Quantity */}

                <td className="whitespace-nowrap px-4 py-4 text-right">
                  <p
                    className={`font-semibold tabular-nums ${
                      isIncoming
                        ? "text-emerald-700"
                        : "text-red-700"
                    }`}
                  >
                    {formatSignedQuantity(
                      movement.signed_quantity,
                    )}
                  </p>

                  <p className="mt-1 text-xs text-steam-400">
                    {movement.normalized_unit}
                  </p>
                </td>

                {/* Recorded by */}

                <td className="px-4 py-4 text-espresso-950">
                  {movement.recorded_by_name ??
                    "Unknown user"}
                </td>

                {/* Transaction reference */}

                <td className="px-4 py-4">
                  <MovementReference
                    movement={movement}
                    onViewReconciliation={
                      onViewReconciliation
                    }
                  />
                </td>

                {/* Reason */}

                <td className="max-w-64 whitespace-pre-wrap break-words px-4 py-4 text-steam-400">
                  {movement.reason ?? "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}