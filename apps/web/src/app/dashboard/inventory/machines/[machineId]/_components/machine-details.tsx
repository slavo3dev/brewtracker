import Link from "next/link";
import type { ReactNode } from "react";

import type {
  ManagedMachine,
} from "@/lib/inventory/machines/machine.types";

import type {
  MachineDetailsTab,
} from "@/lib/inventory/machines/machine-details.types";

import {
  MACHINES_PATH,
} from "@/lib/inventory/machines/machine.constants";

import {
  getMachineLocationLabel,
} from "@/lib/inventory/machines/machine.utils";

import {
  formatMachineDate,
} from "@/lib/inventory/machines/machine-details.utils";

import {
  MachineStatusBadge,
} from "../../_components/machine-status-badge";

const TABS: {
  value: MachineDetailsTab;
  label: string;
}[] = [
  { value: "overview", label: "Overview" },
  { value: "assignment", label: "Assignment history" },
  { value: "lifecycle", label: "Lifecycle history" },
  { value: "service", label: "Service history" },
  { value: "meter", label: "Cup meter history" },
  { value: "qr", label: "QR code" },
];

type Props = {
  machine: ManagedMachine;
  tab: MachineDetailsTab;
  children: ReactNode;
};

export function MachineDetails({
  machine,
  tab,
  children,
}: Props) {
  const basePath = `${MACHINES_PATH}/${machine.id}`;

  return (
    <div className="space-y-6">
      <Link
        href={MACHINES_PATH}
        className="inline-flex items-center gap-2 text-sm font-medium text-copper-500 hover:underline"
      >
        ← Back to Machines
      </Link>

      <section className="rounded-2xl border border-latte-200 bg-crema-0 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-espresso-950">
              {machine.name || "Unnamed machine"}
            </h1>

            <p className="mt-1 text-sm text-steam-400">
              Machine asset record
            </p>
          </div>

          <MachineStatusBadge status={machine.status} />
        </div>

        <dl className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-sm text-steam-400">
              Current location
            </dt>

            <dd className="mt-1 font-medium text-espresso-950">
              {getMachineLocationLabel(machine)}
            </dd>
          </div>

          <div>
            <dt className="text-sm text-steam-400">
              Region
            </dt>

            <dd className="mt-1 font-medium text-espresso-950">
              {machine.region || "—"}
            </dd>
          </div>

          <div>
            <dt className="text-sm text-steam-400">
              Serial number
            </dt>

            <dd className="mt-1 font-medium text-espresso-950">
              {machine.serial_number || "—"}
            </dd>
          </div>

          <div>
            <dt className="text-sm text-steam-400">
              Last service date
            </dt>

            <dd className="mt-1 font-medium text-espresso-950">
              {formatMachineDate(
                machine.last_service_at,
              )}
            </dd>
          </div>
        </dl>
      </section>

      <nav
        aria-label="Machine details navigation"
        className="overflow-x-auto border-b border-latte-200"
      >
        <div className="flex min-w-max gap-5">
          {TABS.map(({ value, label }) => (
            <Link
              key={value}
              href={
                value === "overview"
                  ? basePath
                  : `${basePath}?tab=${value}`
              }
              aria-current={
                tab === value ? "page" : undefined
              }
              className={`whitespace-nowrap border-b-2 px-2 py-3 text-sm font-medium transition-colors ${
                tab === value
                  ? "border-copper-500 text-copper-500"
                  : "border-transparent text-steam-400 hover:text-espresso-950"
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
      </nav>

      {children}
    </div>
  );
}