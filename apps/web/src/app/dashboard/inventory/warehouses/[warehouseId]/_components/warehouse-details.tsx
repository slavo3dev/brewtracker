"use client";

import { useState } from "react";

import Link from "next/link";

import { useRouter } from "next/navigation";

import {
  WAREHOUSES_PATH,
  WAREHOUSE_DETAILS_TABS,
} from "@/lib/inventory/warehouses/warehouse.constants";

import type {
  WarehouseDetails as Details,
  WarehouseMenuAction,
  WarehouseOperationType,
  WarehouseDetailsTab,
} from "@/lib/inventory/warehouses/warehouse.types";

import {
  WarehouseStatusBadge,
} from "../../_components/warehouse-status-badge";

import {
  WarehouseActionsMenu,
} from "../../_components/warehouse-actions-menu";

import {
  WarehouseForm,
} from "../../_components/warehouse-form";

import {
  WarehouseOperationForm,
} from "../../_components/warehouse-operation-form";

import {
  WarehouseOverview,
} from "./warehouse-overview";

import type {
  WarehouseProductsData,
} from "@/lib/inventory/warehouses/warehouse-product.types";

import {
  WarehouseProducts,
} from "./warehouse-products";

type Props = {
  warehouse: Details;
  regions: string[];
  isCeo: boolean;
  managerRegion: string | null;
  productsData: WarehouseProductsData;
};

export function WarehouseDetails({
  warehouse,
  regions,
  isCeo,
  managerRegion,
  productsData,
}: Props) {
  const router = useRouter();

  const [activeTab, setActiveTab] =
    useState<WarehouseDetailsTab>("overview");

  const [editOpen, setEditOpen] =
    useState(false);

  const [operation, setOperation] =
    useState<WarehouseOperationType | null>(
      null,
    );

  const [successMessage, setSuccessMessage] =
    useState<string | null>(null);

  function handleAction(
    action: WarehouseMenuAction,
  ) {
    setSuccessMessage(null);

    if (action === "edit") {
      setEditOpen(true);
      return;
    }

    setOperation(action);
  }

  function handleEditSuccess(
    message: string,
  ) {
    setEditOpen(false);
    setSuccessMessage(message);
  }

  function handleOperationSuccess(
    message: string,
  ) {
    const completedOperation = operation;

    setOperation(null);

    if (completedOperation === "delete") {
      router.replace(WAREHOUSES_PATH);
      return;
    }

    setSuccessMessage(message);
  }

  return (
    <div className="space-y-8">
      {/* Breadcrumb */}

      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-sm text-steam-400"
      >
        <Link
          href={WAREHOUSES_PATH}
          className="transition hover:text-espresso-950"
        >
          Warehouses
        </Link>

        <span aria-hidden="true">/</span>

        <span
          aria-current="page"
          className="font-medium text-espresso-950"
        >
          {warehouse.name}
        </span>
      </nav>

      {/* Warehouse header */}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-espresso-950">
              {warehouse.name}
            </h1>

            <WarehouseStatusBadge
              status={warehouse.status}
            />
          </div>

          <p className="text-sm text-steam-400">
            {warehouse.code}
            {" · "}
            {warehouse.region ||
              "Region not assigned"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {warehouse.status === "active" && (
            <button
              type="button"
              onClick={() => handleAction("edit")}
              className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
            >
              Edit warehouse
            </button>
          )}

          <WarehouseActionsMenu
            warehouseName={warehouse.name}
            status={warehouse.status}
            isCeo={isCeo}
            onAction={handleAction}
          />
        </div>
      </header>

      {/* Archived warehouse notice */}

      {warehouse.status === "archived" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          This warehouse is archived.
          Historical information remains
          available, but new operational
          activities and configuration changes
          are restricted.
        </div>
      )}

      {/* Success feedback */}

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{successMessage}</span>

          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() =>
              setSuccessMessage(null)
            }
            className="text-lg"
          >
            ×
          </button>
        </div>
      )}

      {/* Details navigation */}

      <nav
        aria-label="Warehouse details sections"
        className="overflow-x-auto border-b border-latte-200"
      >
        <div className="flex min-w-max gap-6">
          {WAREHOUSE_DETAILS_TABS.map((tab) => {
            const isActive =
              activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                disabled={!tab.enabled}
                aria-current={
                  isActive
                    ? "page"
                    : undefined
                }
                title={
                  !tab.enabled
                    ? "Coming in a future update"
                    : undefined
                }
                onClick={() =>
                  setActiveTab(tab.id)
                }
                className={`whitespace-nowrap border-b-2 px-1 pb-3 text-sm font-medium transition ${
                  isActive
                    ? "border-copper-500 text-copper-500"
                    : "border-transparent text-steam-400 hover:text-espresso-950"
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Tab content */}

      {activeTab === "overview" && (
        <WarehouseOverview
          warehouse={warehouse}
        />
      )}

      {activeTab === "products" && (
        <WarehouseProducts
          warehouse={warehouse}
          data={productsData}
        />
      )}

      {/* Edit dialog */}

      {editOpen && (
        <WarehouseForm
          key={warehouse.id}
          warehouse={warehouse}
          regions={regions}
          isCeo={isCeo}
          managerRegion={managerRegion}
          onClose={() => setEditOpen(false)}
          onSuccess={handleEditSuccess}
        />
      )}

      {/* Lifecycle dialog */}

      {operation && (
        <WarehouseOperationForm
          key={`${warehouse.id}-${operation}`}
          warehouse={warehouse}
          operation={operation}
          onClose={() => setOperation(null)}
          onSuccess={handleOperationSuccess}
        />
      )}
    </div>
  );
}