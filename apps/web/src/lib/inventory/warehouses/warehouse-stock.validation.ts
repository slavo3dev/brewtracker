import {
  WAREHOUSE_STOCK_MAX_DELIVERY_REFERENCE_LENGTH,
  WAREHOUSE_STOCK_MAX_NOTES_LENGTH,
  WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS,
  WAREHOUSE_STOCK_MAX_SUPPLIER_NAME_LENGTH,
  WAREHOUSE_STOCK_QUANTITY_UPPER_BOUND,
} from "./warehouse-stock.constants";

import { parseWarehouseStockQuantity } from "./warehouse-product.validation";

import type {
  InitializeWarehouseStockInput,
  RecordWarehouseSupplierReceiptInput,
  WarehouseStockInitializationPreview,
  WarehouseStockInitializationRpcItem,
  WarehouseStockProduct,
  WarehouseSupplierReceiptRpcItem,
} from "./warehouse-stock.types";

import {
  isWarehouseReceiptPackagingSnapshot,
  warehouseReceiptPackagingMatches,
} from "./warehouse-receipt-packaging";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SNAPSHOT_TOKEN_PATTERN = /^[0-9a-f]{32}$/i;

// ============================================================
// Shared validation
// ============================================================

export function validateWarehouseStockUuid(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`${label} is invalid.`);
  }
}

export function normalizeWarehouseStockText(
  value: string,
  label: string,
  maxLength: number,
  required = false,
): string | null {
  const normalized = value.trim();

  if (!normalized) {
    if (required) {
      throw new Error(`${label} is required.`);
    }

    return null;
  }

  if (normalized.length > maxLength) {
    throw new Error(`${label} cannot exceed ${maxLength} characters.`);
  }

  return normalized;
}

export function normalizeWarehouseStockNotes(value: string): string | null {
  return normalizeWarehouseStockText(
    value,
    "Notes",
    WAREHOUSE_STOCK_MAX_NOTES_LENGTH,
  );
}

function assertUniqueProductIds(productIds: string[]): void {
  const normalizedIds = productIds.map((id) => id.toLowerCase());

  if (new Set(normalizedIds).size !== normalizedIds.length) {
    throw new Error("Duplicate products are not allowed.");
  }
}

// ============================================================
// Opening stock initialization
// ============================================================

export function validateWarehouseStockInitializationInput(
  input: InitializeWarehouseStockInput,
  preview: WarehouseStockInitializationPreview,
): {
  items: WarehouseStockInitializationRpcItem[];
  notes: string | null;
} {
  validateWarehouseStockUuid(input.warehouseId, "Warehouse");

  validateWarehouseStockUuid(input.idempotencyKey, "Request identifier");

  if (!SNAPSHOT_TOKEN_PATTERN.test(input.snapshotToken)) {
    throw new Error("The stock initialization snapshot is invalid.");
  }

  if (
    input.warehouseId !== preview.warehouse_id ||
    input.snapshotToken !== preview.snapshot_token
  ) {
    throw new Error(
      "The stock initialization preview is outdated. Refresh and try again.",
    );
  }

  if (preview.products.length === 0) {
    throw new Error(
      "Assign at least one product before initializing warehouse stock.",
    );
  }

  if (input.items.length !== preview.products.length) {
    throw new Error("Every accountable warehouse product must be counted.");
  }

  assertUniqueProductIds(input.items.map((item) => item.productId));

  const productsById = new Map(
    preview.products.map((product) => [
      product.product_id.toLowerCase(),
      product,
    ]),
  );

  const items = input.items.map((item) => {
    validateWarehouseStockUuid(item.productId, "Product");

    const product = productsById.get(item.productId.toLowerCase());

    if (!product) {
      throw new Error("The initialization contains an unexpected product.");
    }

    // Empty input must never become an implicit zero.

    if (item.countedQuantity.trim() === "") {
      throw new Error(`Enter the physical count for ${product.product_name}.`);
    }

    const countedQuantity = parseWarehouseStockQuantity(
      item.countedQuantity,
      `${product.product_name} physical count`,
      product.allows_partial_base_unit,
    );

    return {
      product_id: product.product_id,
      counted_quantity: countedQuantity,
    };
  });

  return {
    items,
    notes: normalizeWarehouseStockNotes(input.notes),
  };
}

// ============================================================
// Supplier receipt quantities
// ============================================================

export function calculateWarehouseReceiptQuantity(
  issueQuantity: number,
  looseQuantity: number,
  unitsPerIssueUnit: number,
): number {
  if (
    !Number.isFinite(issueQuantity) ||
    !Number.isFinite(looseQuantity) ||
    !Number.isFinite(unitsPerIssueUnit) ||
    issueQuantity < 0 ||
    looseQuantity < 0 ||
    unitsPerIssueUnit <= 0
  ) {
    throw new Error("Invalid supplier receipt quantity.");
  }

  if (!Number.isInteger(issueQuantity)) {
    throw new Error("Issue quantity must be a whole number.");
  }

  // Calculate in thousandths to avoid common floating-point
  // errors when multiplying decimal packaging quantities.

  const conversionScaled = Math.round(unitsPerIssueUnit * 1000);

  const looseQuantityScaled = Math.round(looseQuantity * 1000);

  const normalizedScaled =
    issueQuantity * conversionScaled + looseQuantityScaled;

  if (
    !Number.isSafeInteger(normalizedScaled) ||
    normalizedScaled < 0 ||
    normalizedScaled >= WAREHOUSE_STOCK_QUANTITY_UPPER_BOUND * 1000
  ) {
    throw new Error("Normalized quantity exceeds the supported range.");
  }

  return normalizedScaled / 1000;
}

// ============================================================
// Supplier receipt timestamp
// ============================================================

export function validateWarehouseReceiptTimestamp(
  receivedAt: string,
  initializedAt: string | null,
): string {
  if (!receivedAt.trim()) {
    throw new Error("Receipt date and time are required.");
  }

  const receivedDate = new Date(receivedAt);

  if (!Number.isFinite(receivedDate.getTime())) {
    throw new Error("Receipt date and time are invalid.");
  }

  if (receivedDate.getTime() > Date.now()) {
    throw new Error("Receipt date cannot be in the future.");
  }

  if (!initializedAt) {
    throw new Error("Warehouse stock must be initialized first.");
  }

  const initializationDate = new Date(initializedAt);

  if (!Number.isFinite(initializationDate.getTime())) {
    throw new Error("Warehouse initialization date is invalid.");
  }

  if (receivedDate.getTime() < initializationDate.getTime()) {
    throw new Error(
      "Receipt date cannot be before warehouse stock initialization.",
    );
  }

  return receivedDate.toISOString();
}

// ============================================================
// Supplier receipt validation
// ============================================================

export function validateWarehouseSupplierReceiptInput(
  input: RecordWarehouseSupplierReceiptInput,
  products: WarehouseStockProduct[],
  initializedAt: string | null,
): {
  supplierName: string;
  deliveryReference: string | null;
  receivedAt: string;
  notes: string | null;
  items: WarehouseSupplierReceiptRpcItem[];
} {
  validateWarehouseStockUuid(input.warehouseId, "Warehouse");

  validateWarehouseStockUuid(input.idempotencyKey, "Request identifier");

  const supplierName = normalizeWarehouseStockText(
    input.supplierName,
    "Supplier name",
    WAREHOUSE_STOCK_MAX_SUPPLIER_NAME_LENGTH,
    true,
  );

  if (!supplierName) {
    throw new Error("Supplier name is required.");
  }

  const deliveryReference = normalizeWarehouseStockText(
    input.deliveryReference,
    "Delivery reference",
    WAREHOUSE_STOCK_MAX_DELIVERY_REFERENCE_LENGTH,
  );

  const receivedAt = validateWarehouseReceiptTimestamp(
    input.receivedAt,
    initializedAt,
  );

  const notes = normalizeWarehouseStockNotes(input.notes);

  if (
    input.items.length === 0 ||
    input.items.length > WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS
  ) {
    throw new Error(
      `A supplier receipt must contain between 1 and ${WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS} products.`,
    );
  }

  assertUniqueProductIds(input.items.map((item) => item.productId));

  const productsById = new Map(
    products.map((product) => [product.product_id.toLowerCase(), product]),
  );

  const items = input.items.map((item) => {
    validateWarehouseStockUuid(item.productId, "Product");

    const product = productsById.get(item.productId.toLowerCase());

    if (
      !product ||
      !product.product_is_active ||
      !product.assignment_id ||
      !product.assignment_is_active
    ) {
      throw new Error(
        "Supplier receipts require actively assigned warehouse products.",
      );
    }

    if (
      !isWarehouseReceiptPackagingSnapshot(
        item.expectedPackaging,
      )
    ) {
      throw new Error(
        `Packaging confirmation is required for ${product.product_name}.`,
      );
    }

    if (
      !warehouseReceiptPackagingMatches(
        item.expectedPackaging,
        product,
      )
    ) {
      throw new Error(
        `Packaging for ${product.product_name} has changed. Refresh stock and review the receipt again.`,
      );
    }

    // Empty package or loose quantity fields represent zero.
    // Unlike initialization, these are optional quantity parts.

    const issueQuantity = parseWarehouseStockQuantity(
      item.issueQuantity.trim() || "0",
      `${product.product_name} issue quantity`,
      false,
    );

    const looseQuantity = parseWarehouseStockQuantity(
      item.looseQuantity.trim() || "0",
      `${product.product_name} loose quantity`,
      product.allows_partial_base_unit,
    );

    if (!product.allows_loose_units && looseQuantity > 0) {
      throw new Error(
        `Loose quantities are not allowed for ${product.product_name}.`,
      );
    }

    const normalizedQuantity = calculateWarehouseReceiptQuantity(
      issueQuantity,
      looseQuantity,
      product.units_per_issue_unit,
    );

    if (normalizedQuantity <= 0) {
      throw new Error(
        `Enter a positive receipt quantity for ${product.product_name}.`,
      );
    }

    if (
      !product.allows_partial_base_unit &&
      !Number.isInteger(normalizedQuantity)
    ) {
      throw new Error(
        `${product.product_name} requires a whole-number base-unit quantity.`,
      );
    }

    return {
      product_id: product.product_id,
      issue_quantity: issueQuantity,
      loose_quantity: looseQuantity,
      expected_packaging: item.expectedPackaging,
    };
  });

  return {
    supplierName,
    deliveryReference,
    receivedAt,
    notes,
    items,
  };
}
