"use client";

import { useState, useTransition } from "react";

import { executeMachineOperationAction } from "../actions";

import {
  MACHINE_DELETE_CONFIRMATION,
  MACHINE_OPERATION_LABELS,
  MACHINE_OPERATION_SUCCESS,
  MACHINE_REASON_MAX_LENGTH,
  MACHINE_STATUS_LABELS,
} from "@/lib/inventory/machines/machine.constants";

import {
  getAvailableMachineStatuses,
  getDefaultRestoreStatus,
  getMachineLocationLabel,
  getTransferResultStatus,
} from "@/lib/inventory/machines/machine.utils";

import type {
  ManagedMachine,
  MachineDestination,
  MachineOperation,
  MachineOperationType,
  MachineOperationalStatus,
} from "@/lib/inventory/machines/machine.types";

import { MachineStatusBadge } from "./machine-status-badge";

type Props = {
  machine: ManagedMachine;
  operation: MachineOperationType;
  clients: MachineDestination[];
  warehouses: MachineDestination[];
  onSaved: (message: string) => void;
  onCancel: () => void;
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500 focus:ring-2 focus:ring-copper-500/20";

const labelClass = "block space-y-2 text-sm";

export function MachineOperationForm({
  machine,
  operation,
  clients,
  warehouses,
  onSaved,
  onCancel,
}: Props) {
  const [destinationType, setDestinationType] =
    useState<"client" | "warehouse">(
      machine.client_id ? "warehouse" : "client",
    );

  const [destinationId, setDestinationId] =
    useState("");

  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const [status, setStatus] =
    useState<MachineOperationalStatus>(
      operation === "restore"
        ? getDefaultRestoreStatus(machine)
        : machine.status === "retired"
          ? getDefaultRestoreStatus(machine)
          : machine.status,
    );

  const [error, setError] = useState<string | null>(
    null,
  );

  const [isPending, startTransition] =
    useTransition();

  const isTransfer = operation === "transfer";
  const isDelete = operation === "delete";
  const isArchive = operation === "archive";

  const isStatusOperation =
    operation === "set_status" ||
    operation === "restore";

  const isDestructive = isDelete || isArchive;

  const availableStatuses =
    getAvailableMachineStatuses(machine);

  const destinations = (
    destinationType === "client"
      ? clients
      : warehouses
  ).filter(
    (destination) =>
      destination.id !==
      (destinationType === "client"
        ? machine.client_id
        : machine.warehouse_id),
  );

  const selectedDestination = destinations.find(
    (destination) => destination.id === destinationId,
  );

  const transferStatus = getTransferResultStatus(
    machine,
    destinationType,
  );

  const canSubmit =
    !isPending &&
    (isDelete
      ? confirmation === MACHINE_DELETE_CONFIRMATION
      : Boolean(reason.trim())) &&
    (!isTransfer || Boolean(selectedDestination)) &&
    (operation !== "set_status" ||
      status !== machine.status);

  function buildOperation(): MachineOperation {
    switch (operation) {
      case "transfer":
        return {
          type: "transfer",
          machineId: machine.id,
          destinationType,
          destinationId,
          reason,
        };

      case "set_status":
      case "restore":
        return {
          type: operation,
          machineId: machine.id,
          status,
          reason,
        };

      case "archive":
        return {
          type: "archive",
          machineId: machine.id,
          reason,
        };

      case "delete":
        return {
          type: "delete",
          machineId: machine.id,
          confirmation,
        };
    }
  }

  function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!canSubmit) return;

    setError(null);

    startTransition(async () => {
      try {
        const result =
          await executeMachineOperationAction(
            buildOperation(),
          );

        if (!result.success) {
          setError(result.error);
          return;
        }

        onSaved(
          MACHINE_OPERATION_SUCCESS[operation],
        );
      } catch {
        setError(
          "Unable to complete machine operation. Please try again.",
        );
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-2xl border border-latte-200 bg-crema-0 p-6 shadow-sm"
    >
      <div>
        <h2 className="text-lg font-semibold text-espresso-950">
          {MACHINE_OPERATION_LABELS[operation]}
        </h2>

        <p className="mt-1 text-sm text-steam-400">
          {machine.name ?? "Unnamed machine"}
        </p>
      </div>

      <div className="grid gap-4 rounded-xl border border-latte-200 p-4 sm:grid-cols-3">
        <div>
          <p className="text-xs text-steam-400">
            Current location
          </p>

          <p className="mt-1 text-sm font-medium">
            {getMachineLocationLabel(machine)}
          </p>
        </div>

        <div>
          <p className="text-xs text-steam-400">
            Current region
          </p>

          <p className="mt-1 text-sm font-medium">
            {machine.region ?? "—"}
          </p>
        </div>

        <div>
          <p className="mb-1 text-xs text-steam-400">
            Current status
          </p>

          <MachineStatusBadge
            status={machine.status}
          />
        </div>
      </div>

      <fieldset
        disabled={isPending}
        className="space-y-5"
      >
        {isTransfer && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                <span>Destination type *</span>

                <select
                  value={destinationType}
                  className={inputClass}
                  onChange={(event) => {
                    setDestinationType(
                      event.target.value === "warehouse"
                        ? "warehouse"
                        : "client",
                    );

                    setDestinationId("");
                  }}
                >
                  <option value="client">
                    Client
                  </option>

                  <option value="warehouse">
                    Warehouse
                  </option>
                </select>
              </label>

              <label className={labelClass}>
                <span>Destination *</span>

                <select
                  required
                  value={destinationId}
                  className={inputClass}
                  onChange={(event) =>
                    setDestinationId(event.target.value)
                  }
                >
                  <option value="">
                    Select destination
                  </option>

                  {destinations.map((destination) => (
                    <option
                      key={destination.id}
                      value={destination.id}
                    >
                      {destination.name} —{" "}
                      {destination.region}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {destinations.length === 0 && (
              <p className="text-sm text-steam-400">
                No eligible destinations are available.
              </p>
            )}

            {selectedDestination && (
              <div className="space-y-2 rounded-xl bg-latte-100 p-4 text-sm">
                <p className="font-medium">
                  Transfer preview
                </p>

                <p>
                  {getMachineLocationLabel(machine)}
                  {" → "}
                  {selectedDestination.name}
                </p>

                <p>
                  Resulting status:{" "}
                  <strong>
                    {MACHINE_STATUS_LABELS[transferStatus]}
                  </strong>
                </p>

                {selectedDestination.region !==
                  machine.region && (
                  <p className="text-amber-800">
                    This transfer will change the
                    machine's regional ownership.
                  </p>
                )}
              </div>
            )}

            <p className="text-sm text-steam-400">
              Transfers are blocked while the machine
              has unresolved route assignments or
              blocking recurring template dependencies.
            </p>
          </>
        )}

        {isStatusOperation && (
          <label className={labelClass}>
            <span>New status *</span>

            <select
              value={status}
              className={inputClass}
              onChange={(event) =>
                setStatus(
                  event.target.value as MachineOperationalStatus,
                )
              }
            >
              {availableStatuses.map((value) => (
                <option key={value} value={value}>
                  {MACHINE_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
        )}

        {isArchive && (
          <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
            Archiving makes the machine unavailable
            for new route assignments. Its physical
            location, service records, meter readings
            and assignment history are preserved.
          </div>
        )}

        {operation === "restore" && (
          <p className="rounded-xl bg-latte-100 p-4 text-sm">
            Restoring a machine preserves its existing
            location and historical records.
          </p>
        )}

        {isDelete ? (
          <>
            <div className="space-y-2 rounded-xl bg-red-50 p-4 text-sm text-red-800">
              <p className="font-semibold">
                Permanent deletion cannot be undone.
              </p>

              <p>
                Only unused machine registrations
                without protected dependencies can
                be deleted.
              </p>

              <p>
                Archive the machine instead if its
                history must be preserved.
              </p>
            </div>

            <label className={labelClass}>
              <span>
                Type <strong>DELETE</strong> to confirm
              </span>

              <input
                required
                autoComplete="off"
                value={confirmation}
                className={inputClass}
                onChange={(event) =>
                  setConfirmation(event.target.value)
                }
              />
            </label>
          </>
        ) : (
          <label className={labelClass}>
            <span>Reason *</span>

            <textarea
              required
              rows={3}
              maxLength={MACHINE_REASON_MAX_LENGTH}
              value={reason}
              className={inputClass}
              placeholder="Explain the reason for this operation..."
              onChange={(event) =>
                setReason(event.target.value)
              }
            />

            <span className="block text-right text-xs text-steam-400">
              {reason.length}/{MACHINE_REASON_MAX_LENGTH}
            </span>
          </label>
        )}
      </fieldset>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={onCancel}
          className="rounded-full border border-latte-200 px-5 py-2.5 text-sm"
        >
          Cancel
        </button>

        <button
          type="submit"
          disabled={!canSubmit}
          className={`rounded-full px-5 py-2.5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40 ${
            isDestructive
              ? "bg-red-700"
              : "bg-espresso-950"
          }`}
        >
          {isPending
            ? "Processing..."
            : MACHINE_OPERATION_LABELS[operation]}
        </button>
      </div>
    </form>
  );
}