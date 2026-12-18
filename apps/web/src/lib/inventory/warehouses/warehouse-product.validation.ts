import { isUuid } from "./warehouse.validation";

import type {
  AssignWarehouseProductInput,
  WarehouseCatalogProduct,
  UpdateWarehouseProductInput,
  BulkAssignWarehouseProductsInput,
  WarehouseProductOperation,
} from "./warehouse-product.types";

import {
  WAREHOUSE_REASON_MAX_LENGTH,
} from "./warehouse.constants";

export function parseWarehouseStockQuantity(
  value: string,
  label: string,
  allowsPartialBaseUnit: boolean,
): number {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${label.toLowerCase()}.`);
  }

  const normalized = value.trim();

  if (!/^\d+(\.\d{1,3})?$/.test(normalized)) {
    throw new Error(
      `${label} must be a non-negative number with up to three decimal places.`,
    );
  }

  const quantity = Number(normalized);

  if (
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    quantity >= 1_000_000_000
  ) {
    throw new Error(
      `${label} is outside the supported quantity range.`,
    );
  }

  if (
    !allowsPartialBaseUnit &&
    !Number.isInteger(quantity)
  ) {
    throw new Error(
      `${label} must be a whole number for this product.`,
    );
  }

  return quantity;
}

export function parseWarehouseDisplayOrder(
  value: string,
): number {
  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value.trim())
  ) {
    throw new Error(
      "Display order must be a non-negative whole number.",
    );
  }

  const displayOrder = Number(value.trim());

  if (
    !Number.isSafeInteger(displayOrder) ||
    displayOrder < 0 ||
    displayOrder > 2_147_483_647
  ) {
    throw new Error("Invalid display order.");
  }

  return displayOrder;
}

export function validateWarehouseProductConfiguration(
  input: Pick<
    AssignWarehouseProductInput,
    | "minimumStockLevel"
    | "parLevel"
    | "displayOrder"
  >,
  product: WarehouseCatalogProduct,
) {
  const minimumStockLevel =
    parseWarehouseStockQuantity(
      input.minimumStockLevel,
      "Minimum stock",
      product.allows_partial_base_unit,
    );

  const parLevel =
    parseWarehouseStockQuantity(
      input.parLevel,
      "Target stock",
      product.allows_partial_base_unit,
    );

  if (parLevel < minimumStockLevel) {
    throw new Error(
      "Target stock must be greater than or equal to minimum stock.",
    );
  }

  const displayOrder =
    parseWarehouseDisplayOrder(
      input.displayOrder,
    );

  return {
    minimumStockLevel,
    parLevel,
    displayOrder,
  };
}

export function validateAssignWarehouseProduct(
  input: AssignWarehouseProductInput,
  product: WarehouseCatalogProduct,
) {
  if (!isUuid(input.warehouseId)) {
    throw new Error(
      "Invalid warehouse identifier.",
    );
  }

  if (
    !isUuid(input.productId) ||
    input.productId !== product.id
  ) {
    throw new Error(
      "Invalid product identifier.",
    );
  }

  if (!product.is_active) {
    throw new Error(
      "Inactive catalog products cannot be assigned.",
    );
  }

  return {
    warehouseId: input.warehouseId,
    productId: input.productId,

    ...validateWarehouseProductConfiguration(
      input,
      product,
    ),
  };
}

export const MAX_BULK_PRODUCT_ASSIGNMENTS = 200;

export function validateUpdateWarehouseProduct(
  input: UpdateWarehouseProductInput,
  product: WarehouseCatalogProduct,
) {
  if (!isUuid(input.warehouseId)) {
    throw new Error("Invalid warehouse identifier.");
  }

  if (!isUuid(input.assignmentId)) {
    throw new Error("Invalid product assignment identifier.");
  }

  return {
    warehouseId: input.warehouseId,
    assignmentId: input.assignmentId,

    ...validateWarehouseProductConfiguration(
      input,
      product,
    ),
  };
}

export function validateBulkAssignWarehouseProducts(
  input: BulkAssignWarehouseProductsInput,
  products: WarehouseCatalogProduct[],
) {
  if (!isUuid(input.warehouseId)) {
    throw new Error("Invalid warehouse identifier.");
  }

  if (
    !Array.isArray(input.productIds) ||
    input.productIds.length === 0 ||
    input.productIds.length >
      MAX_BULK_PRODUCT_ASSIGNMENTS
  ) {
    throw new Error(
      `Select between 1 and ${MAX_BULK_PRODUCT_ASSIGNMENTS} products.`,
    );
  }

  if (
    input.productIds.some(
      (productId) => !isUuid(productId),
    )
  ) {
    throw new Error("Invalid product identifier.");
  }

  const uniqueIds = new Set(input.productIds);

  if (uniqueIds.size !== input.productIds.length) {
    throw new Error(
      "Duplicate products are not allowed.",
    );
  }

  const productsById = new Map(
    products.map((product) => [
      product.id,
      product,
    ]),
  );

  for (const productId of input.productIds) {
    const product = productsById.get(productId);

    if (!product || !product.is_active) {
      throw new Error(
        "One or more selected products are unavailable.",
      );
    }

    validateWarehouseProductConfiguration(
      {
        minimumStockLevel:
          input.minimumStockLevel,
        parLevel: input.parLevel,
        displayOrder: "0",
      },
      product,
    );
  }

  return {
    warehouseId: input.warehouseId,
    productIds: [...uniqueIds],

    minimumStockLevel:
      parseWarehouseStockQuantity(
        input.minimumStockLevel,
        "Minimum stock",
        true,
      ),

    parLevel:
      parseWarehouseStockQuantity(
        input.parLevel,
        "Target stock",
        true,
      ),
  };
}

export function validateWarehouseProductOperation(
  input: WarehouseProductOperation,
): WarehouseProductOperation {
  if (
    !input ||
    !isUuid(input.warehouseId) ||
    !isUuid(input.assignmentId)
  ) {
    throw new Error(
      "Invalid warehouse product assignment.",
    );
  }

  if (typeof input.reason !== "string") {
    throw new Error("A reason is required.");
  }

  const reason = input.reason.trim();

  if (
    reason.length === 0 ||
    reason.length > WAREHOUSE_REASON_MAX_LENGTH
  ) {
    throw new Error(
      `Reason must contain between 1 and ${WAREHOUSE_REASON_MAX_LENGTH} characters.`,
    );
  }

  switch (input.type) {
    case "activate":
      return {
        ...input,
        reason,
      };

    case "deactivate":
    case "remove":
      if (
        input.confirmPhysicalStockEmpty !== true
      ) {
        throw new Error(
          "Confirm that no physical stock remains.",
        );
      }

      return {
        ...input,
        reason,
      };

    default:
      throw new Error(
        "Unsupported product operation.",
      );
  }
}