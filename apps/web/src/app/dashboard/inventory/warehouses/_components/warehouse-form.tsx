"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import {
  createWarehouseAction,
  updateWarehouseAction,
} from "../actions";

import {
  getWarehouseFormDefaults,
} from "@/lib/inventory/warehouses/warehouse.utils";

import {
  validateWarehouseMetadata,
} from "@/lib/inventory/warehouses/warehouse.validation";

import {
  WAREHOUSE_NAME_MAX_LENGTH,
  WAREHOUSE_CODE_MAX_LENGTH,
  WAREHOUSE_REGION_MAX_LENGTH,
} from "@/lib/inventory/warehouses/warehouse.constants";

import type {
  Warehouse,
  WarehouseFormInput,
} from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  warehouse?: Warehouse;
  regions: string[];
  isCeo: boolean;
  managerRegion: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
};

const inputClass =
  "w-full rounded-xl border border-latte-200 bg-crema-0 px-3 py-2.5 text-sm text-espresso-950 outline-none focus:border-copper-500 disabled:opacity-60";

type FieldProps = {
  label: string;
  required?: boolean;
  children: ReactNode;
};

function Field({
  label,
  required,
  children,
}: FieldProps) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium text-espresso-950">
        {label}

        {required && (
          <span className="ml-1 text-red-600">
            *
          </span>
        )}
      </span>

      {children}
    </label>
  );
}

export function WarehouseForm({
  warehouse,
  regions,
  isCeo,
  managerRegion,
  onClose,
  onSuccess,
}: Props) {
  const isEditing = Boolean(warehouse);

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const submittingRef = useRef(false);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [values, setValues] =
    useState<WarehouseFormInput>(() => ({
      ...getWarehouseFormDefaults(warehouse),

      region: isCeo
        ? warehouse?.region ?? ""
        : managerRegion ?? "",
    }));

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  function updateField(
    field: keyof WarehouseFormInput,
    value: string,
  ) {
    setValues((previous) => ({
      ...previous,
      [field]: value,
    }));

    setError(null);
  }

  function handleClose() {
    if (!submittingRef.current) {
      onClose();
    }
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setError(null);

    try {
      validateWarehouseMetadata(values);
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Invalid warehouse information.",
      );

      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = warehouse
        ? await updateWarehouseAction({
            ...values,
            warehouseId: warehouse.id,
          })
        : await createWarehouseAction(values);

      if (!result.success) {
        setError(result.error);
        return;
      }

      onSuccess(
        isEditing
          ? "Warehouse updated successfully."
          : "Warehouse created successfully.",
      );
    } catch {
      setError(
        "Unable to save warehouse. Please try again.",
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="warehouse-form-title"
      onCancel={(event) => {
        event.preventDefault();
        handleClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-2xl border border-latte-200 bg-crema-0 p-0 shadow-xl backdrop:bg-black/40"
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90dvh] flex-col"
      >
        {/* Header */}

        <header className="flex items-start justify-between gap-4 border-b border-latte-200 px-6 py-5">
          <div>
            <h2
              id="warehouse-form-title"
              className="text-xl font-semibold text-espresso-950"
            >
              {isEditing
                ? "Edit warehouse"
                : "Add warehouse"}
            </h2>

            <p className="mt-1 text-sm text-steam-400">
              Configure warehouse information
              and operational settings.
            </p>
          </div>

          <button
            type="button"
            aria-label="Close warehouse form"
            disabled={isSubmitting}
            onClick={handleClose}
            className="rounded-lg px-3 py-1 text-xl text-steam-400 hover:bg-latte-100 disabled:opacity-40"
          >
            ×
          </button>
        </header>

        {/* Scrollable form content */}

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          <fieldset
            disabled={isSubmitting}
            className="space-y-8"
          >
            {/* General information */}

            <section className="space-y-4">
              <h3 className="font-semibold text-espresso-950">
                General information
              </h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Warehouse name"
                  required
                >
                  <input
                    autoFocus
                    required
                    value={values.name}
                    maxLength={
                      WAREHOUSE_NAME_MAX_LENGTH
                    }
                    onChange={(event) =>
                      updateField(
                        "name",
                        event.target.value,
                      )
                    }
                    placeholder="Warehouse name"
                    className={inputClass}
                  />
                </Field>

                <Field
                  label="Warehouse code"
                  required
                >
                  <input
                    required
                    value={values.code}
                    maxLength={
                      WAREHOUSE_CODE_MAX_LENGTH
                    }
                    onChange={(event) =>
                      updateField(
                        "code",
                        event.target.value,
                      )
                    }
                    placeholder="WH-001"
                    className={`${inputClass} uppercase`}
                  />
                </Field>

                <Field label="Region" required>
                  <input
                    required
                    value={values.region}
                    maxLength={
                      WAREHOUSE_REGION_MAX_LENGTH
                    }
                    list={
                      isCeo
                        ? "warehouse-region-options"
                        : undefined
                    }
                    readOnly={!isCeo}
                    onChange={(event) =>
                      updateField(
                        "region",
                        event.target.value,
                      )
                    }
                    placeholder="Select or enter region"
                    className={inputClass}
                  />

                  {isCeo && (
                    <datalist id="warehouse-region-options">
                      {regions.map((region) => (
                        <option
                          key={region}
                          value={region}
                        />
                      ))}
                    </datalist>
                  )}
                </Field>
              </div>
            </section>

            {/* Address */}

            <section className="space-y-4 border-t border-latte-200 pt-6">
              <h3 className="font-semibold text-espresso-950">
                Address
              </h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Street address">
                  <input
                    value={values.address}
                    maxLength={300}
                    onChange={(event) =>
                      updateField(
                        "address",
                        event.target.value,
                      )
                    }
                    placeholder="Street and number"
                    className={inputClass}
                  />
                </Field>

                <Field label="City">
                  <input
                    value={values.city}
                    maxLength={100}
                    onChange={(event) =>
                      updateField(
                        "city",
                        event.target.value,
                      )
                    }
                    placeholder="City"
                    className={inputClass}
                  />
                </Field>
              </div>
            </section>

            {/* Contact information */}

            <section className="space-y-4 border-t border-latte-200 pt-6">
              <h3 className="font-semibold text-espresso-950">
                Contact information
              </h3>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Contact person">
                  <input
                    value={values.contactPerson}
                    maxLength={200}
                    onChange={(event) =>
                      updateField(
                        "contactPerson",
                        event.target.value,
                      )
                    }
                    placeholder="Full name"
                    className={inputClass}
                  />
                </Field>

                <Field label="Contact phone">
                  <input
                    type="tel"
                    value={values.contactPhone}
                    maxLength={100}
                    onChange={(event) =>
                      updateField(
                        "contactPhone",
                        event.target.value,
                      )
                    }
                    placeholder="+1 ..."
                    className={inputClass}
                  />
                </Field>
              </div>
            </section>

            {/* GPS and geofence */}

            <section className="space-y-4 border-t border-latte-200 pt-6">
              <div>
                <h3 className="font-semibold text-espresso-950">
                  GPS and geofence
                </h3>

                <p className="mt-1 text-sm text-steam-400">
                  Used to validate driver
                  clock-in locations.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Latitude">
                  <input
                    type="number"
                    step="any"
                    min={-90}
                    max={90}
                    value={values.latitude}
                    onChange={(event) =>
                      updateField(
                        "latitude",
                        event.target.value,
                      )
                    }
                    placeholder="44.6579"
                    className={inputClass}
                  />
                </Field>

                <Field label="Longitude">
                  <input
                    type="number"
                    step="any"
                    min={-180}
                    max={180}
                    value={values.longitude}
                    onChange={(event) =>
                      updateField(
                        "longitude",
                        event.target.value,
                      )
                    }
                    placeholder="20.9362"
                    className={inputClass}
                  />
                </Field>

                <Field
                  label="Geofence radius (ft)"
                  required
                >
                  <input
                    required
                    type="number"
                    step="any"
                    min={0}
                    value={
                      values.geofenceRadiusFeet
                    }
                    onChange={(event) =>
                      updateField(
                        "geofenceRadiusFeet",
                        event.target.value,
                      )
                    }
                    className={inputClass}
                  />
                </Field>
              </div>

              <p className="rounded-xl bg-latte-100 p-3 text-xs leading-relaxed text-steam-400">
                Latitude and longitude must be
                provided together. Leave both
                empty if the warehouse location
                has not been configured.
              </p>
            </section>

            {/* Notes */}

            <section className="space-y-4 border-t border-latte-200 pt-6">
              <Field label="Notes">
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={values.notes}
                  onChange={(event) =>
                    updateField(
                      "notes",
                      event.target.value,
                    )
                  }
                  placeholder="Additional warehouse information..."
                  className={`${inputClass} resize-y`}
                />
              </Field>
            </section>
          </fieldset>
        </div>

        {/* Footer */}

        <footer className="space-y-4 border-t border-latte-200 px-6 py-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleClose}
              className="rounded-full border border-latte-200 px-5 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-full bg-copper-500 px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting
                ? "Saving..."
                : isEditing
                  ? "Save changes"
                  : "Create warehouse"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}