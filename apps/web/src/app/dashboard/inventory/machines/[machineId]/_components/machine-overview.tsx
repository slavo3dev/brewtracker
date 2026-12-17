import type { ManagedMachine } from "@/lib/inventory/machines/machine.types";

import {
  formatMachineDate,
  formatMachineDateTime,
} from "@/lib/inventory/machines/machine-details.utils";

import {
  getMachineLocationLabel,
} from "@/lib/inventory/machines/machine.utils";

export function MachineOverview({
  machine,
}: {
  machine: ManagedMachine;
}) {
  const fields = [
    {
      label: "Machine name",
      value: machine.name,
    },
    {
      label: "Model",
      value: machine.model,
    },
    {
      label: "Serial number",
      value: machine.serial_number,
    },
    {
      label: "Installation date",
      value: formatMachineDate(machine.installed_at),
    },
    {
      label: "Current location",
      value: getMachineLocationLabel(machine),
    },
    {
      label: "Location type",
      value: machine.client_id
        ? "Client"
        : machine.warehouse_id
          ? "Warehouse"
          : "Unassigned",
    },
    {
      label: "Region",
      value: machine.region,
    },
    {
      label: "QR code value",
      value: machine.qr_code,
    },
    {
      label: "Last service",
      value: formatMachineDateTime(
        machine.last_service_at,
      ),
    },
    {
      label: "Registered at",
      value: formatMachineDateTime(
        machine.created_at,
      ),
    },
    {
      label: "Last updated",
      value: formatMachineDateTime(
        machine.updated_at,
      ),
    },
  ];

  return (
    <section className="rounded-2xl border border-latte-200 bg-crema-0 p-6">
      <h2 className="text-lg font-semibold text-espresso-950">
        Machine information
      </h2>

      <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-steam-400">
              {label}
            </dt>

            <dd className="mt-1 break-words text-sm font-medium text-espresso-950">
              {value || "—"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}