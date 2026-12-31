export type DriverTransferStockProduct = {
  productId: string;
  sku: string | null;
  productName: string;
  baseUnit: string;
  isActive: boolean;
  baselineAt: string | null;
  baselineQuantity: number | null;
  recordedNetQuantity: number | null;
  expectedQuantity: number | null;
  unitMismatch: boolean;
};

export type DriverTransferStockOverview = {
  driverId: string;
  asOf: string;
  products: DriverTransferStockProduct[];
};

export type DriverTransferStockResult =
  | { success: true; data: DriverTransferStockOverview }
  | { success: false; error: string };
