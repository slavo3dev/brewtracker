"use client";

import { useCallback, useEffect, useState } from "react";
import type { DriverTransferStockOverview } from "@/lib/inventory/drivers/driver-transfer-stock.types";

import { getDriverTransferStockAction } from "./actions";

type StockState = {
  driverId: string;
  data: DriverTransferStockOverview | null;
  error: string | null;
  loading: boolean;
};

const REFRESH_INTERVAL_MS = 30_000;

export function useDriverTransferStock(driverId: string) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<StockState>({
    driverId: "",
    data: null,
    error: null,
    loading: false,
  });

  const refresh = useCallback(() => {
    setState((current) =>
      current.driverId === driverId
        ? { ...current, loading: true }
        : current,
    );
    setRevision((current) => current + 1);
  }, [driverId]);

  useEffect(() => {
    if (!driverId) return;

    let cancelled = false;
    let inFlight = false;

    async function loadStock() {
      if (cancelled || inFlight) return;
      inFlight = true;

      setState((current) => ({
        driverId,
        data: current.driverId === driverId ? current.data : null,
        error: current.driverId === driverId ? current.error : null,
        loading: true,
      }));

      try {
        const result = await getDriverTransferStockAction(driverId);
        if (cancelled) return;

        setState((current) => ({
          driverId,
          data: result.success
            ? result.data
            : current.driverId === driverId ? current.data : null,
          error: result.success ? null : result.error,
          loading: false,
        }));
      } catch {
        if (!cancelled) {
          setState((current) => ({
            driverId,
            data: current.driverId === driverId ? current.data : null,
            error: "Unable to load driver inventory. Please try again.",
            loading: false,
          }));
        }
      } finally {
        inFlight = false;
      }
    }

    function refreshVisible() {
      if (document.visibilityState === "visible") {
        void loadStock();
      }
    }

    void loadStock();
    const interval = window.setInterval(refreshVisible, REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refreshVisible);
    document.addEventListener("visibilitychange", refreshVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshVisible);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [driverId, revision]);

  const matchesDriver = Boolean(driverId) && state.driverId === driverId;

  return {
    data: matchesDriver ? state.data : null,
    error: matchesDriver ? state.error : null,
    isLoading: Boolean(driverId) && (!matchesDriver || state.loading),
    refresh,
  };
}
