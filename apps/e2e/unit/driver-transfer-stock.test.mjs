import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getProjectedDriverQuantity,
  isDriverStockVisible,
} from "../../web/src/lib/inventory/drivers/driver-transfer-stock.utils.ts";

test("issue increases expected driver stock in base units", () => {
  assert.equal(getProjectedDriverQuantity(18, 12, "warehouse_issue"), 30);
});

test("return decreases expected driver stock in base units", () => {
  assert.equal(getProjectedDriverQuantity(18, 12, "warehouse_return"), 6);
});

test("negative projection is preserved for discrepancy warnings", () => {
  assert.equal(getProjectedDriverQuantity(2, 6, "warehouse_return"), -4);
});

test("a confirmed zero is different from an unknown balance", () => {
  assert.equal(getProjectedDriverQuantity(0, 6, "warehouse_issue"), 6);
  assert.equal(getProjectedDriverQuantity(null, 6, "warehouse_issue"), null);
  assert.equal(getProjectedDriverQuantity(null, 6, "warehouse_return"), null);
});

test("projection respects three-decimal inventory precision", () => {
  assert.equal(getProjectedDriverQuantity(0.1, 0.2, "warehouse_issue"), 0.3);
  assert.equal(getProjectedDriverQuantity(0.3, 0.2, "warehouse_return"), 0.1);
});

test("invalid quantities cannot produce a projected balance", () => {
  assert.equal(getProjectedDriverQuantity(1, -1, "warehouse_issue"), null);
  assert.equal(getProjectedDriverQuantity(1, Infinity, "warehouse_issue"), null);
  assert.equal(getProjectedDriverQuantity(NaN, 1, "warehouse_issue"), null);
  assert.equal(getProjectedDriverQuantity(Number.MAX_SAFE_INTEGER, 1, "warehouse_issue"), null);
});

test("only confirmed zero balances are hidden by default", () => {
  assert.equal(isDriverStockVisible({ expectedQuantity: 0 }, false), false);
  assert.equal(isDriverStockVisible({ expectedQuantity: 0 }, true), true);
  assert.equal(isDriverStockVisible({ expectedQuantity: null }, false), true);
  assert.equal(isDriverStockVisible({ expectedQuantity: -1 }, false), true);
  assert.equal(isDriverStockVisible({ expectedQuantity: 12 }, false), true);
});
