import "server-only";

import { createClient } from "@/lib/supabase/server";

import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import { parseWarehouseStockQuantity } from "./warehouse-product.validation";

import {
  WAREHOUSE_STOCK_MAX_DELIVERY_REFERENCE_LENGTH,
  WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS,
  WAREHOUSE_STOCK_MAX_SUPPLIER_NAME_LENGTH,
} from "./warehouse-stock.constants";

import {
  normalizeWarehouseStockNotes,
  normalizeWarehouseStockText,
  validateWarehouseStockUuid,
} from "./warehouse-stock.validation";

import type {
  InitializeWarehouseStockInput,
  RecordWarehouseSupplierReceiptInput,
  WarehouseStockOverview,
  WarehouseStockProduct,
  WarehouseStockInitializationPreview,
  WarehouseStockInitializationProduct,
  WarehouseStockProductConfiguration,
  WarehouseStockStatus,
  WarehouseStockSummary,
  ResolveWarehouseSupplierReceiptInput,
  WarehouseSupplierReceiptResolution,
} from "./warehouse-stock.types";

import {
  isWarehouseReceiptPackagingSnapshot,
} from "./warehouse-receipt-packaging";

// ============================================================
// Database error handling
// ============================================================

export function getWarehouseStockDatabaseError(error: {
  code?: string;
  message: string;
}): Error {
  switch (error.code) {
    case "42501":
      return new Error("You do not have permission to access this warehouse.");

    case "23505":
      return new Error(
        "This request conflicts with an existing stock transaction.",
      );

    case "40001":
      return new Error(
        "Warehouse stock changed. Refresh the stock data and try again.",
      );

    case "55P03":
    case "40P01":
      return new Error(
        "Another operation is modifying this warehouse. Please try again.",
      );

    case "23503":
    case "23514":
    case "22023":
    case "22003":
    case "P0001":
    case "P0002":
      return new Error(error.message);

    default:
      console.error("Warehouse stock database error:", error);

      return new Error(
        "Unable to complete the warehouse stock operation. Please try again.",
      );
  }
}

// ============================================================
// Runtime RPC response validation
// ============================================================

export function readObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Invalid warehouse stock response.");
  }

  return value as Record<string, unknown>;
}

export function readString(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("Invalid warehouse stock text value.");
  }

  return value;
}

export function readNullableString(value: unknown): string | null {
  return value === null ? null : readString(value);
}

export function readNumber(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Invalid warehouse stock quantity.");
  }

  return value;
}

export function readNullableNumber(value: unknown): number | null {
  return value === null ? null : readNumber(value);
}

export function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new Error("Invalid warehouse stock status.");
  }

  return value;
}

export function readNullableBoolean(value: unknown): boolean | null {
  return value === null ? null : readBoolean(value);
}

export function readArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error("Invalid warehouse stock product collection.");
  }

  return value;
}

function readStockStatus(value: unknown): WarehouseStockStatus {
  switch (value) {
    case "not_initialized":
    case "in_stock":
    case "low_stock":
    case "out_of_stock":
      return value;

    default:
      throw new Error("Unknown warehouse stock status.");
  }
}

function readWarehouseStatus(
  value: unknown,
): WarehouseStockOverview["warehouse_status"] {
  if (value !== "active" && value !== "archived") {
    throw new Error("Invalid warehouse lifecycle status.");
  }

  return value;
}

// ============================================================
// Product response parsing
// ============================================================

function parseProductConfiguration(
  product: Record<string, unknown>,
): WarehouseStockProductConfiguration {
  return {
    product_id: readString(product.product_id),

    product_name: readString(product.product_name),

    sku: readNullableString(product.sku),

    base_unit: readString(product.base_unit),

    issue_unit: readString(product.issue_unit),

    units_per_issue_unit: readNumber(product.units_per_issue_unit),

    package_description: readNullableString(product.package_description),

    allows_loose_units: readBoolean(product.allows_loose_units),

    allows_partial_base_unit: readBoolean(product.allows_partial_base_unit),

    product_is_active: readBoolean(product.product_is_active),
  };
}

function parseWarehouseStockProduct(value: unknown): WarehouseStockProduct {
  const product = readObject(value);

  return {
    ...parseProductConfiguration(product),

    category: readNullableString(product.category),

    assignment_id: readNullableString(product.assignment_id),

    assignment_is_active: readBoolean(product.assignment_is_active),

    display_order: readNullableNumber(product.display_order),

    ledger_balance: readNumber(product.ledger_balance),

    on_hand_quantity: readNullableNumber(product.on_hand_quantity),

    minimum_stock_level: readNullableNumber(product.minimum_stock_level),

    par_level: readNullableNumber(product.par_level),

    suggested_replenishment: readNullableNumber(
      product.suggested_replenishment,
    ),

    stock_status: readStockStatus(product.stock_status),
  };
}

export function parseWarehouseStockInitializationProduct(
  value: unknown,
): WarehouseStockInitializationProduct {
  const product = readObject(value);

  return {
    ...parseProductConfiguration(product),

    assignment_id: readNullableString(product.assignment_id),

    assignment_is_active: readNullableBoolean(product.assignment_is_active),

    ledger_balance: readNumber(product.ledger_balance),
  };
}

// ============================================================
// Overview response parsing
// ============================================================

function parseWarehouseStockOverview(value: unknown): WarehouseStockOverview {
  const overview = readObject(value);

  return {
    warehouse_id: readString(overview.warehouse_id),

    warehouse_name: readString(overview.warehouse_name),

    warehouse_status: readWarehouseStatus(overview.warehouse_status),

    is_initialized: readBoolean(overview.is_initialized),

    initialized_at: readNullableString(overview.initialized_at),

    products: readArray(overview.products).map(parseWarehouseStockProduct),
  };
}

// ============================================================
// Initialization preview response parsing
// ============================================================

function parseWarehouseStockInitializationPreview(
  value: unknown,
): WarehouseStockInitializationPreview {
  const preview = readObject(value);

  return {
    warehouse_id: readString(preview.warehouse_id),

    warehouse_name: readString(preview.warehouse_name),

    snapshot_token: readString(preview.snapshot_token),

    products: readArray(preview.products).map(
      parseWarehouseStockInitializationProduct,
    ),
  };
}

// ============================================================
// Shared request validation
// ============================================================

function assertUniqueProductIds(productIds: string[]): void {
  const normalizedIds = productIds.map((id) => id.toLowerCase());

  if (new Set(normalizedIds).size !== normalizedIds.length) {
    throw new Error("Duplicate products are not allowed.");
  }
}

function parseTransactionId(value: unknown): string {
  const id = readString(value);

  validateWarehouseStockUuid(id, "Transaction identifier");

  return id;
}

// ============================================================
// Load warehouse stock overview
// ============================================================

export async function getWarehouseStockOverview(
  warehouseId: string,
): Promise<WarehouseStockOverview> {
  await requireInventoryManager();

  validateWarehouseStockUuid(warehouseId, "Warehouse");

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("warehouse_stock_get_overview", {
    p_warehouse_id: warehouseId,
  });

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseWarehouseStockOverview(data);
}

// ============================================================
// Load opening stock initialization preview
// ============================================================

export async function getWarehouseStockInitializationPreview(
  warehouseId: string,
): Promise<WarehouseStockInitializationPreview> {
  await requireInventoryManager();

  validateWarehouseStockUuid(warehouseId, "Warehouse");

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_get_initialization_preview",
    {
      p_warehouse_id: warehouseId,
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseWarehouseStockInitializationPreview(data);
}

// ============================================================
// Confirm opening stock initialization
// ============================================================

export async function initializeWarehouseStock(
  input: InitializeWarehouseStockInput,
): Promise<string> {
  await requireInventoryManager();

  validateWarehouseStockUuid(input.warehouseId, "Warehouse");

  validateWarehouseStockUuid(input.idempotencyKey, "Request identifier");

  if (!/^[0-9a-f]{32}$/i.test(input.snapshotToken)) {
    throw new Error("The initialization snapshot is invalid.");
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error("At least one accountable product must be counted.");
  }

  assertUniqueProductIds(input.items.map((item) => item.productId));

  const items = input.items.map((item) => {
    validateWarehouseStockUuid(item.productId, "Product");

    // Allow decimal input at this layer.
    // The database validates whether the specific
    // product supports partial base units.

    const countedQuantity = parseWarehouseStockQuantity(
      item.countedQuantity,
      "Physical stock quantity",
      true,
    );

    return {
      product_id: item.productId,
      counted_quantity: countedQuantity,
    };
  });

  const notes = normalizeWarehouseStockNotes(input.notes);

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("warehouse_stock_initialize", {
    p_warehouse_id: input.warehouseId,
    p_idempotency_key: input.idempotencyKey,
    p_snapshot_token: input.snapshotToken,
    p_items: items,

    ...(notes !== null ? { p_notes: notes } : {}),
  });

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseTransactionId(data);
}

// ============================================================
// Record supplier receipt
// ============================================================

export async function recordWarehouseSupplierReceipt(
  input: RecordWarehouseSupplierReceiptInput,
): Promise<string> {
  await requireInventoryManager();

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

  const notes = normalizeWarehouseStockNotes(input.notes);

  // Require an explicit timezone so the server does not
  // interpret a browser-local timestamp in its own timezone.

  if (!/(Z|[+-]\d{2}:\d{2})$/i.test(input.receivedAt)) {
    throw new Error("Receipt date must include a timezone.");
  }

  const receivedDate = new Date(input.receivedAt);

  if (!Number.isFinite(receivedDate.getTime())) {
    throw new Error("Receipt date and time are invalid.");
  }

  const receivedAt = receivedDate.toISOString();

  if (
    !Array.isArray(input.items) ||
    input.items.length === 0 ||
    input.items.length > WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS
  ) {
    throw new Error(
      `A supplier receipt must contain between 1 and ${WAREHOUSE_STOCK_MAX_RECEIPT_ITEMS} products.`,
    );
  }

  assertUniqueProductIds(input.items.map((item) => item.productId));

  const items = input.items.map((item) => {
    validateWarehouseStockUuid(item.productId, "Product");

    const issueQuantity = parseWarehouseStockQuantity(
      item.issueQuantity.trim() || "0",
      "Issue quantity",
      false,
    );

    const looseQuantity = parseWarehouseStockQuantity(
      item.looseQuantity.trim() || "0",
      "Loose quantity",
      true,
    );

    if (issueQuantity === 0 && looseQuantity === 0) {
      throw new Error(
        "Each receipt item must have a positive quantity.",
      );
    }

    if (
      item.expectedPackaging !== undefined &&
      !isWarehouseReceiptPackagingSnapshot(
        item.expectedPackaging,
      )
    ) {
      throw new Error(
        "Invalid supplier receipt packaging snapshot.",
      );
    }

    return {
      product_id: item.productId,
      issue_quantity: issueQuantity,
      loose_quantity: looseQuantity,

      ...(item.expectedPackaging !== undefined
        ? {
            expected_packaging: item.expectedPackaging,
          }
        : {}),
    };
  });

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_record_supplier_receipt",
    {
      p_warehouse_id: input.warehouseId,
      p_idempotency_key: input.idempotencyKey,
      p_supplier_name: supplierName,
      p_received_at: receivedAt,
      p_items: items,

      ...(deliveryReference !== null
        ? {
            p_delivery_reference: deliveryReference,
          }
        : {}),

      ...(notes !== null ? { p_notes: notes } : {}),
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return parseTransactionId(data);
}

// ============================================================
// Load warehouse stock summaries
// ============================================================

export async function getWarehouseStockSummaries(
  warehouseIds: string[],
): Promise<WarehouseStockSummary[]> {
  await requireInventoryManager();

  const uniqueIds = [...new Set(warehouseIds)];

  if (uniqueIds.length === 0) {
    return [];
  }

  for (const warehouseId of uniqueIds) {
    validateWarehouseStockUuid(warehouseId, "Warehouse");
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("warehouse_stock_get_summaries", {
    p_warehouse_ids: uniqueIds,
  });

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  return readArray(data).map((value) => {
    const summary = readObject(value);

    return {
      warehouseId: readString(summary.warehouse_id),

      isInitialized: readBoolean(summary.is_initialized),

      activeProductCount: readNumber(summary.active_product_count),

      inStockCount: readNullableNumber(summary.in_stock_count),

      lowStockCount: readNullableNumber(summary.low_stock_count),

      outOfStockCount: readNullableNumber(summary.out_of_stock_count),
    };
  });
}

// ============================================================
// Resolve pending supplier receipt
// ============================================================

export async function resolveWarehouseSupplierReceipt(
  input: ResolveWarehouseSupplierReceiptInput,
): Promise<WarehouseSupplierReceiptResolution> {
  await requireInventoryManager();

  validateWarehouseStockUuid(
    input.warehouseId,
    "Warehouse ID",
  );

  validateWarehouseStockUuid(
    input.idempotencyKey,
    "Idempotency key",
  );

  const supabase = await createClient();

  const { data, error } = await supabase.rpc(
    "warehouse_stock_resolve_supplier_receipt",
    {
      p_warehouse_id: input.warehouseId,
      p_idempotency_key: input.idempotencyKey,
    },
  );

  if (error) {
    throw getWarehouseStockDatabaseError(error);
  }

  const resolution = readObject(data);

  if (resolution.status === "recorded") {
    const receiptId = readString(resolution.receipt_id);

    validateWarehouseStockUuid(receiptId, "Receipt ID");

    return {
      status: "recorded",
      receiptId,
    };
  }

  if (
    resolution.status === "cancelled" &&
    resolution.receipt_id === null
  ) {
    return {
      status: "cancelled",
      receiptId: null,
    };
  }

  throw new Error(
    "Invalid supplier receipt resolution response.",
  );
}
