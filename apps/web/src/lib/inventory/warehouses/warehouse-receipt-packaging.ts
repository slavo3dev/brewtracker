import type {
  WarehouseReceiptPackagingSnapshot,
  WarehouseStockProductConfiguration,
} from "./warehouse-stock.types";

export function createWarehouseReceiptPackagingSnapshot(
  product: WarehouseStockProductConfiguration,
): WarehouseReceiptPackagingSnapshot {
  return {
    base_unit: product.base_unit,
    issue_unit: product.issue_unit,
    units_per_issue_unit: product.units_per_issue_unit,
    package_description: product.package_description,
    allows_loose_units: product.allows_loose_units,
    allows_partial_base_unit:
      product.allows_partial_base_unit,
  };
}

export function isWarehouseReceiptPackagingSnapshot(
  value: unknown,
): value is WarehouseReceiptPackagingSnapshot {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }

  const packaging = value as Record<string, unknown>;

  return (
    typeof packaging.base_unit === "string" &&
    packaging.base_unit.trim().length > 0 &&
    typeof packaging.issue_unit === "string" &&
    packaging.issue_unit.trim().length > 0 &&
    typeof packaging.units_per_issue_unit === "number" &&
    Number.isFinite(packaging.units_per_issue_unit) &&
    packaging.units_per_issue_unit > 0 &&
    (
      packaging.package_description === null ||
      typeof packaging.package_description === "string"
    ) &&
    typeof packaging.allows_loose_units === "boolean" &&
    typeof packaging.allows_partial_base_unit === "boolean"
  );
}

export function warehouseReceiptPackagingMatches(
  expected: WarehouseReceiptPackagingSnapshot,
  product: WarehouseStockProductConfiguration,
): boolean {
  return (
    expected.base_unit === product.base_unit &&
    expected.issue_unit === product.issue_unit &&
    expected.units_per_issue_unit ===
      product.units_per_issue_unit &&
    expected.package_description ===
      product.package_description &&
    expected.allows_loose_units ===
      product.allows_loose_units &&
    expected.allows_partial_base_unit ===
      product.allows_partial_base_unit
  );
}