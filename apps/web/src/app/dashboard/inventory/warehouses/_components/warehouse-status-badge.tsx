import {
  WAREHOUSE_STATUS_CLASSES,
  WAREHOUSE_STATUS_LABELS,
} from "@/lib/inventory/warehouses/warehouse.constants";

import type {
  WarehouseStatus,
} from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  status: WarehouseStatus;
};

export function WarehouseStatusBadge({
  status,
}: Props) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${WAREHOUSE_STATUS_CLASSES[status]}`}
    >
      {WAREHOUSE_STATUS_LABELS[status]}
    </span>
  );
}