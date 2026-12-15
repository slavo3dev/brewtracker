"use client";

import { useState } from "react";

import Link from "next/link";

import {
  useRouter,
  usePathname,
  useSearchParams,
} from "next/navigation";

import type {
  ManagedMachine,
  MachineDestination,
  MachineFilters as Filters,
  MachineListResult,
  MachineMenuAction,
  MachineOperationType,
} from "@/lib/inventory/machines/machine.types";

import { MachineFilters } from "./machine-filters";
import { MachineTable } from "./machine-table";
import { MachineForm } from "./machine-form";
import { MachineOperationForm } from "./machine-operation-form";

type Props = {
  result: MachineListResult;
  filters: Filters;
  clients: MachineDestination[];
  warehouses: MachineDestination[];
  regions: string[];
  showRegionFilter: boolean;
  statistics: {
    total: number;
    active: number;
    stored: number;
    maintenance: number;
  };
};

type FormState =
  | { mode: "create" }
  | {
      mode: "edit";
      machine: ManagedMachine;
    }
  | {
      mode: "operation";
      machine: ManagedMachine;
      operation: MachineOperationType;
    }
  | null;

export function MachineManagement({
  result,
  filters,
  clients,
  warehouses,
  regions,
  showRegionFilter,
  statistics,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [formState, setFormState] =
    useState<FormState>(null);

  const [message, setMessage] =
    useState<string | null>(null);

  function getPageUrl(page: number) {
    const params = new URLSearchParams(
      searchParams.toString(),
    );

    params.set("page", String(page));

    return `${pathname}?${params.toString()}`;
  }

  function handleSaved() {
      setMessage(
        formState?.mode === "edit"
          ? "Machine updated successfully."
          : "Machine registered successfully.",
      );

      setFormState(null);
      router.refresh();
    }

    function handleMachineAction(
    machine: ManagedMachine,
    action: MachineMenuAction,
  ) {
    setMessage(null);

    if (action === "edit") {
      setFormState({
        mode: "edit",
        machine,
      });

      return;
    }

    setFormState({
      mode: "operation",
      machine,
      operation: action,
    });
  }

  function handleOperationSaved(message: string) {
    setMessage(message);
    setFormState(null);
    router.refresh();
  }
    
  const cards = [
    {
      label: "Total machines",
      value: statistics.total,
    },
    {
      label: "Active",
      value: statistics.active,
    },
    {
      label: "Stored",
      value: statistics.stored,
    },
    {
      label: "Maintenance",
      value: statistics.maintenance,
    },
  ];

  const firstRecord =
    result.machines.length === 0
      ? 0
      : (result.page - 1) * result.pageSize + 1;

  const lastRecord =
    result.machines.length === 0
      ? 0
      : firstRecord + result.machines.length - 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-display text-3xl text-espresso-950">
            Machines
          </h1>

          <p className="mt-2 text-sm text-steam-400">
            Manage machine assets, assignments and
            service history.
          </p>
        </div>

        <button
          type="button"
          disabled={formState !== null}
          onClick={() => {
            setMessage(null);
            setFormState({ mode: "create" });
          }}
          className="rounded-full bg-espresso-950 px-5 py-2.5 text-sm text-crema-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          + Add machine
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-latte-200 bg-crema-0 p-5"
          >
            <p className="text-sm text-steam-400">
              {card.label}
            </p>

            <p className="mt-2 text-3xl font-semibold text-espresso-950">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {message && (
        <div
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </div>
      )}

      {formState &&
        (formState.mode === "create" ||
          formState.mode === "edit") && (
          <MachineForm
            key={
              formState.mode === "edit"
                ? formState.machine.id
                : "create"
            }
            machine={
              formState.mode === "edit"
                ? formState.machine
                : undefined
            }
            clients={clients}
            warehouses={warehouses}
            onSaved={handleSaved}
            onCancel={() => setFormState(null)}
          />
        )}

      {formState?.mode === "operation" && (
        <MachineOperationForm
          key={`${formState.machine.id}-${formState.operation}`}
          machine={formState.machine}
          operation={formState.operation}
          clients={clients}
          warehouses={warehouses}
          onSaved={handleOperationSaved}
          onCancel={() => setFormState(null)}
        />
      )}

      <MachineFilters
        filters={filters}
        regions={regions}
        showRegionFilter={showRegionFilter}
      />

      <MachineTable
        machines={result.machines}
        actionsDisabled={formState !== null}
        onAction={handleMachineAction}
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-steam-400">
          Showing {firstRecord}–{lastRecord} of{" "}
          {result.total} machines
        </p>

        <div className="flex items-center gap-3">
          {result.page > 1 ? (
            <Link
              href={getPageUrl(result.page - 1)}
              className="rounded-full border border-latte-200 px-4 py-2 text-sm"
            >
              Previous
            </Link>
          ) : (
            <span className="rounded-full border border-latte-200 px-4 py-2 text-sm opacity-40">
              Previous
            </span>
          )}

          <span className="text-sm">
            Page {result.page} of {result.totalPages}
          </span>

          {result.page < result.totalPages ? (
            <Link
              href={getPageUrl(result.page + 1)}
              className="rounded-full border border-latte-200 px-4 py-2 text-sm"
            >
              Next
            </Link>
          ) : (
            <span className="rounded-full border border-latte-200 px-4 py-2 text-sm opacity-40">
              Next
            </span>
          )}
        </div>
      </div>
    </div>
  );
}