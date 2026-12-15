import Link from "next/link";
import {
  MACHINES_PATH,
} from "@/lib/inventory/machines/machine.constants";
import type {
  ManagedMachine,
  MachineMenuAction,
} from "@/lib/inventory/machines/machine.types";

import { MachineStatusBadge } from "./machine-status-badge";
import { MachineActionsMenu } from "./machine-actions-menu";

type Props = {
  machines: ManagedMachine[];
  onAction: (
    machine: ManagedMachine,
    action: MachineMenuAction,
  ) => void;
  actionsDisabled?: boolean;
};

function formatDate(value: string | null): string {
  if (!value) return "—";

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

const headerClass =
  "whitespace-nowrap px-4 py-3 text-left text-xs font-semibold text-steam-400";

const cellClass =
  "px-4 py-4 text-sm text-espresso-950";

export function MachineTable({
  machines,
  onAction,
  actionsDisabled = false,
}: Props) {
  if (machines.length === 0) {
    return (
      <div className="rounded-2xl border border-latte-200 bg-crema-0 p-10 text-center">
        <h2 className="font-semibold text-espresso-950">
          No machines found
        </h2>

        <p className="mt-2 text-sm text-steam-400">
          Change your filters or register a new machine.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-latte-200 bg-crema-0">
      <table className="w-full min-w-max">
        <thead className="border-b border-latte-200">
          <tr>
            {[
              "Machine",
              "Model",
              "Serial number",
              "Install date",
              "Client / Warehouse",
              "Region",
              "Status",
              "QR code value",
              "Last service date",
              "Cup meter history",
              "Actions",
            ].map((heading) => (
              <th
                key={heading}
                scope="col"
                className={headerClass}
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-latte-200">
          {machines.map((machine) => (
            <tr key={machine.id}>
              <td className={`${cellClass} font-medium`}>
                <Link
                  href={`${MACHINES_PATH}/${machine.id}`}
                  className="text-copper-500 hover:underline"
                >
                  {machine.name || "Unnamed machine"}
                </Link>
              </td>

              <td className={cellClass}>
                {machine.model || "—"}
              </td>

              <td className={cellClass}>
                {machine.serial_number || "—"}
              </td>

              <td className={cellClass}>
                {formatDate(machine.installed_at)}
              </td>

              <td className={cellClass}>
                <div>
                  {machine.client?.name ||
                    machine.warehouse?.name ||
                    (machine.client_id ||
                    machine.warehouse_id
                      ? "Assigned location"
                      : "Unassigned")}
                </div>

                <div className="text-xs text-steam-400">
                  {machine.client_id
                    ? "Client"
                    : machine.warehouse_id
                      ? "Warehouse"
                      : "No location"}
                </div>
              </td>

              <td className={cellClass}>
                {machine.region || "—"}
              </td>

              <td className={cellClass}>
                <MachineStatusBadge
                  status={machine.status}
                />
              </td>

              <td className={cellClass}>
                {machine.qr_code ? (
                  <Link
                    href={`${MACHINES_PATH}/${machine.id}?tab=qr`}
                    title={machine.qr_code}
                    className="block max-w-40 truncate text-copper-500 hover:underline"
                  >
                    {machine.qr_code}
                  </Link>
                ) : (
                  <span className="text-steam-400">
                    Not assigned
                  </span>
                )}
              </td>

              <td className={cellClass}>
                {machine.last_service_at ? (
                  <Link
                    href={`${MACHINES_PATH}/${machine.id}?tab=service`}
                    className="whitespace-nowrap text-copper-500 hover:underline"
                  >
                    {formatDate(machine.last_service_at)}
                  </Link>
                ) : (
                  <span className="text-steam-400">
                    —
                  </span>
                )}
              </td>

              <td className={cellClass}>
                <Link
                  href={`${MACHINES_PATH}/${machine.id}?tab=meter`}
                  className="whitespace-nowrap text-sm font-medium text-copper-500 hover:underline"
                >
                  View readings
                </Link>
              </td>

              <td className={cellClass}>
                <div className="flex items-center gap-3">
                  <Link
                    href={`${MACHINES_PATH}/${machine.id}`}
                    className="whitespace-nowrap text-sm font-medium text-copper-500 hover:underline"
                  >
                    View details
                  </Link>

                  <MachineActionsMenu
                    machine={machine}
                    disabled={actionsDisabled}
                    onAction={(action) =>
                      onAction(machine, action)
                    }
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}