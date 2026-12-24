const AUDIT_FIELD_LABELS: Record<string, string> = {
  id: "Reference",
  name: "Name",
  code: "Code",
  address: "Address",
  region: "Region",
  status: "Status",
  latitude: "Latitude",
  longitude: "Longitude",
  geofence_radius_meters: "Geofence radius (m)",
  minimum_stock_level: "Minimum stock",
  par_level: "Target stock",
  display_order: "Display order",
  is_active: "Active",
  product_id: "Product reference",
  product_name: "Product",
  sku: "SKU",
  balance: "Stock balance",
  adjustment_quantity: "Adjustment quantity",
  base_unit: "Base unit",
  supplier_name: "Supplier",
  delivery_reference: "Delivery reference",
  reconciliation_id: "Reconciliation reference",
  adjustment_id: "Adjustment reference",
  receipt_id: "Receipt reference",
  initialization_id: "Initialization reference",
  movement_id: "Movement reference",
  confirmed_at: "Confirmed at (UTC)",
  confirmed_by: "Confirmed by reference",
  received_at: "Received at (UTC)",
  recorded_at: "Recorded at (UTC)",
};

function getFieldLabel(key: string): string {
  if (
    Object.prototype.hasOwnProperty.call(
      AUDIT_FIELD_LABELS,
      key,
    )
  ) {
    return AUDIT_FIELD_LABELS[key];
  }

  const label = key.replaceAll("_", " ");

  return (
    label.charAt(0).toUpperCase() +
    label.slice(1)
  );
}

function formatValue(
  key: string,
  value: unknown,
): string {
  if (value === null || value === undefined) {
    return "—";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "number") {
    return new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 12,
    }).format(value);
  }

  if (typeof value === "string") {
    if (key.endsWith("_at")) {
      const date = new Date(value);

      if (Number.isFinite(date.getTime())) {
        return new Intl.DateTimeFormat(
          "en-GB",
          {
            dateStyle: "medium",
            timeStyle: "medium",
            timeZone: "UTC",
          },
        ).format(date);
      }
    }

    return value || "—";
  }

  return JSON.stringify(value, null, 2) ?? "—";
}

type Props = {
  title: string;
  values: unknown;
};

export function WarehouseAuditValues({
  title,
  values,
}: Props) {
  const entries =
    values !== null &&
    typeof values === "object" &&
    !Array.isArray(values)
      ? Object.entries(values)
      : [];

  return (
    <div className="min-w-0 rounded-xl border border-latte-200 bg-white p-4">
      <h4 className="mb-3 text-sm font-semibold text-espresso-950">
        {title}
      </h4>

      {entries.length === 0 ? (
        <p className="text-xs text-steam-400">
          No values recorded.
        </p>
      ) : (
        <dl className="divide-y divide-latte-200">
          {entries.map(([key, value]) => (
            <div
              key={key}
              className="grid gap-1 py-2 sm:grid-cols-2"
            >
              <dt className="text-xs text-steam-400">
                {getFieldLabel(key)}
              </dt>

              <dd className="min-w-0 whitespace-pre-wrap break-all text-xs font-medium text-espresso-950">
                {formatValue(key, value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}