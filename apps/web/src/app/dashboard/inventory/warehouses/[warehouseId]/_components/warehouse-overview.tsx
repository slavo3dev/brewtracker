import type { ReactNode } from "react";

import {
  hasWarehouseGeofence,
  formatWarehouseAddress,
} from "@/lib/inventory/warehouses/warehouse.utils";

import type {
  WarehouseDetails,
} from "@/lib/inventory/warehouses/warehouse.types";

type Props = {
  warehouse: WarehouseDetails;
};

type SectionProps = {
  title: string;
  description?: string;
  children: ReactNode;
};

type DetailProps = {
  label: string;
  value: ReactNode;
};

function Section({
  title,
  description,
  children,
}: SectionProps) {
  return (
    <section className="rounded-2xl border border-latte-200 bg-crema-0 p-6">
      <header className="mb-6">
        <h2 className="text-lg font-semibold text-espresso-950">
          {title}
        </h2>

        {description && (
          <p className="mt-1 text-sm text-steam-400">
            {description}
          </p>
        )}
      </header>

      {children}
    </section>
  );
}

function Detail({
  label,
  value,
}: DetailProps) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-steam-400">
        {label}
      </dt>

      <dd className="break-words text-sm font-medium text-espresso-950">
        {value ?? "—"}
      </dd>
    </div>
  );
}

function formatDate(
  value: string | null,
): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

function formatCoordinate(
  value: number | null,
): string {
  return value === null
    ? "Not configured"
    : value.toFixed(6);
}

export function WarehouseOverview({
  warehouse,
}: Props) {
  const geofenceConfigured =
    hasWarehouseGeofence(warehouse);

  const radiusFeet =
    warehouse.geofence_radius_meters == null
      ? null
      : warehouse.geofence_radius_meters /
        0.3048;

  const inactiveProductCount =
    warehouse.assignedProductCount -
    warehouse.activeProductCount;

  return (
    <div className="space-y-6">
      {/* Configuration statistics */}

      <section
        aria-label="Warehouse configuration statistics"
        className="grid gap-4 sm:grid-cols-3"
      >
        {[
          {
            label: "Assigned products",
            value: warehouse.assignedProductCount,
            valueClass: "text-espresso-950",
          },
          {
            label: "Active products",
            value: warehouse.activeProductCount,
            valueClass: "text-emerald-700",
          },
          {
            label: "Inactive products",
            value: inactiveProductCount,
            valueClass: "text-steam-400",
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl border border-latte-200 bg-crema-0 p-5"
          >
            <p className="text-sm font-medium text-steam-400">
              {stat.label}
            </p>

            <p
              className={`mt-3 text-3xl font-semibold tabular-nums ${stat.valueClass}`}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </section>

      {/* Warehouse information */}

      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Warehouse information"
          description="General warehouse identification and location."
        >
          <dl className="grid gap-6 sm:grid-cols-2">
            <Detail
              label="Warehouse name"
              value={warehouse.name}
            />

            <Detail
              label="Warehouse code"
              value={warehouse.code}
            />

            <Detail
              label="Region"
              value={
                warehouse.region || (
                  <span className="text-amber-700">
                    Not assigned
                  </span>
                )
              }
            />

            <Detail
              label="Address"
              value={formatWarehouseAddress(
                warehouse,
              )}
            />

            <Detail
              label="Created"
              value={formatDate(
                warehouse.created_at,
              )}
            />

            <Detail
              label="Last updated"
              value={formatDate(
                warehouse.updated_at,
              )}
            />
          </dl>
        </Section>

        {/* Contact information */}

        <Section
          title="Contact information"
          description="Warehouse contact and communication details."
        >
          <dl className="grid gap-6 sm:grid-cols-2">
            <Detail
              label="Contact person"
              value={
                warehouse.contact_person || "—"
              }
            />

            <Detail
              label="Contact phone"
              value={
                warehouse.contact_phone || "—"
              }
            />
          </dl>
        </Section>

        {/* Geofence */}

        <Section
          title="GPS and geofence"
          description="Location settings used for driver clock-in validation."
        >
          <dl className="grid gap-6 sm:grid-cols-2">
            <Detail
              label="Latitude"
              value={formatCoordinate(
                warehouse.latitude,
              )}
            />

            <Detail
              label="Longitude"
              value={formatCoordinate(
                warehouse.longitude,
              )}
            />

            <Detail
              label="Geofence radius"
              value={
                radiusFeet === null
                  ? "Not configured"
                  : `${radiusFeet.toFixed(2)} ft`
              }
            />

            <Detail
              label="Configuration status"
              value={
                geofenceConfigured ? (
                  <span className="text-emerald-700">
                    Configured
                  </span>
                ) : (
                  <span className="text-amber-700">
                    Not configured
                  </span>
                )
              }
            />
          </dl>

          {!geofenceConfigured && (
            <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
              Valid GPS coordinates and geofence
              settings are required for standard
              warehouse clock-in operations.
            </p>
          )}
        </Section>

        {/* Inventory configuration */}

        <Section
          title="Inventory configuration"
          description="Warehouse inventory tracking configuration."
        >
          <dl className="grid gap-6 sm:grid-cols-2">
            <Detail
              label="Inventory location"
              value={
                warehouse.inventoryLocationId ? (
                  <span className="text-emerald-700">
                    Configured
                  </span>
                ) : (
                  <span className="text-amber-700">
                    Unavailable
                  </span>
                )
              }
            />

            <Detail
              label="Location type"
              value={
                warehouse.inventoryLocationId
                  ? "Warehouse"
                  : "—"
              }
            />

            <Detail
              label="Assigned products"
              value={warehouse.assignedProductCount}
            />

            <Detail
              label="Active products"
              value={warehouse.activeProductCount}
            />
          </dl>

          {!warehouse.inventoryLocationId && (
            <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
              The inventory location is missing
              or unavailable. Contact an
              administrator before performing
              inventory operations.
            </p>
          )}
        </Section>
      </div>

      {/* Notes */}

      <Section title="Notes">
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-espresso-950">
          {warehouse.notes ||
            "No additional notes have been provided."}
        </p>
      </Section>
    </div>
  );
}