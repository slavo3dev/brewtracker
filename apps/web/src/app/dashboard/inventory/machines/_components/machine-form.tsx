"use client";

import { useState, useTransition } from "react";

import {
  createMachineAction,
  updateMachineAction,
} from "../actions";

import type {
  ManagedMachine,
  MachineDestination,
  MachineFormInput,
} from "@/lib/inventory/machines/machine.types";

type Props = {
  machine?: ManagedMachine;
  clients: MachineDestination[];
  warehouses: MachineDestination[];
  onSaved: () => void;
  onCancel: () => void;
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-4 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500 focus:ring-2 focus:ring-copper-500/20";

const labelClass = "block space-y-1 text-sm";

export function MachineForm({
  machine,
  clients,
  warehouses,
  onSaved,
  onCancel,
}: Props) {
  const isEditing = Boolean(machine);

  const [form, setForm] = useState<MachineFormInput>({
    name: machine?.name ?? "",
    model: machine?.model ?? "",
    serialNumber: machine?.serial_number ?? "",
    qrCode: machine?.qr_code ?? "",
    installedAt: machine?.installed_at ?? "",
    destinationType: machine?.warehouse_id
      ? "warehouse"
      : "client",
    destinationId:
      machine?.client_id ??
      machine?.warehouse_id ??
      "",
  });

  const [error, setError] = useState<string | null>(
    null,
  );

  const [isPending, startTransition] =
    useTransition();

  function update<K extends keyof MachineFormInput>(
    key: K,
    value: MachineFormInput[K],
  ) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  const destinations =
    form.destinationType === "client"
      ? clients
      : warehouses;

  function handleSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setError(null);

    startTransition(async () => {
      try {
        const result = machine
          ? await updateMachineAction({
              machineId: machine.id,
              name: form.name,
              model: form.model,
              serialNumber: form.serialNumber,
              qrCode: form.qrCode,
              installedAt: form.installedAt,
            })
          : await createMachineAction(form);

        if (!result.success) {
          setError(result.error);
          return;
        }

        onSaved();
      } catch {
        setError(
          "Unable to save machine. Please try again.",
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
          {isEditing ? "Edit machine" : "Add machine"}
        </h2>

        <p className="mt-1 text-sm text-steam-400">
          {isEditing
            ? "Update machine identification and installation details."
            : "Register a machine and select its initial location."}
        </p>
      </div>

      <fieldset
        disabled={isPending}
        className="space-y-5"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            <span>Machine name *</span>

            <input
              required
              maxLength={200}
              className={inputClass}
              value={form.name}
              onChange={(event) =>
                update("name", event.target.value)
              }
            />
          </label>

          <label className={labelClass}>
            <span>Model</span>

            <input
              maxLength={200}
              className={inputClass}
              value={form.model}
              onChange={(event) =>
                update("model", event.target.value)
              }
            />
          </label>

          <label className={labelClass}>
            <span>Serial number</span>

            <input
              maxLength={200}
              className={inputClass}
              value={form.serialNumber}
              onChange={(event) =>
                update(
                  "serialNumber",
                  event.target.value,
                )
              }
            />
          </label>

          <label className={labelClass}>
            <span>Installation date</span>

            <input
              type="date"
              className={inputClass}
              value={form.installedAt}
              onChange={(event) =>
                update(
                  "installedAt",
                  event.target.value,
                )
              }
            />
          </label>
        </div>

        <label className={labelClass}>
          <span>
            QR code value {isEditing ? "*" : ""}
          </span>

          <input
            required={isEditing}
            maxLength={200}
            className={inputClass}
            value={form.qrCode}
            placeholder={
              isEditing
                ? "Enter QR code value"
                : "Leave empty to generate automatically"
            }
            onChange={(event) =>
              update("qrCode", event.target.value)
            }
          />
        </label>

        {isEditing &&
          machine?.qr_code &&
          machine.qr_code !== form.qrCode && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              Changing the QR value may invalidate
              the existing printed machine label.
            </p>
          )}

        {!isEditing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>
              <span>Destination type *</span>

              <select
                className={inputClass}
                value={form.destinationType}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    destinationType:
                      event.target.value === "warehouse"
                        ? "warehouse"
                        : "client",
                    destinationId: "",
                  }))
                }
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
                className={inputClass}
                value={form.destinationId}
                onChange={(event) =>
                  update(
                    "destinationId",
                    event.target.value,
                  )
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
        )}
      </fieldset>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3">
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
          disabled={isPending}
          className="rounded-full bg-espresso-950 px-5 py-2.5 text-sm text-crema-50 disabled:opacity-50"
        >
          {isPending
            ? "Saving..."
            : isEditing
              ? "Save changes"
              : "Create machine"}
        </button>
      </div>
    </form>
  );
}