"use client";

import { useCallback, useEffect, useState } from "react";

import type { WarehouseStockOverview } from "@/lib/inventory/warehouses/warehouse-stock.types";

import { getWarehouseTransferStockAction } from "./actions";

type StockState = {
  warehouseId: string;
  data: WarehouseStockOverview | null;
  error: string | null;
  loading: boolean;
};

export function useWarehouseTransferStock(warehouseId: string) {
  const [revision, setRevision] = useState(0);

  const [state, setState] = useState<StockState>({
    warehouseId: "",
    data: null,
    error: null,
    loading: false,
  });

  const refresh = useCallback(() => {
    setState((current) => ({
      ...current,
      data: null,
      error: null,
      loading: true,
    }));

    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!warehouseId) {
      return;
    }

    let cancelled = false;

    async function loadStock() {
      setState({
        warehouseId,
        data: null,
        error: null,
        loading: true,
      });

      try {
        const result = await getWarehouseTransferStockAction(warehouseId);

        if (cancelled) {
          return;
        }

        if (!result.success) {
          setState({
            warehouseId,
            data: null,
            error: result.error,
            loading: false,
          });

          return;
        }

        setState({
          warehouseId,
          data: result.data,
          error: null,
          loading: false,
        });
      } catch {
        if (!cancelled) {
          setState({
            warehouseId,
            data: null,
            error: "Unable to load warehouse stock.",
            loading: false,
          });
        }
      }
    }

    void loadStock();

    return () => {
      cancelled = true;
    };
  }, [warehouseId, revision]);

  const matchesWarehouse = state.warehouseId === warehouseId;

  return {
    data: warehouseId && matchesWarehouse ? state.data : null,

    error: warehouseId && matchesWarehouse ? state.error : null,

    isLoading: Boolean(warehouseId) && (!matchesWarehouse || state.loading),

    refresh,
  };
}
