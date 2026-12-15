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
                {machine.name || "Unnamed machine"}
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
                <span
                  title={machine.qr_code ?? undefined}
                  className="block max-w-40 truncate font-mono text-xs"
                >
                  {machine.qr_code || "Not assigned"}
                </span>
              </td>

              <td className={cellClass}>
                {formatDate(machine.last_service_at)}
              </td>

              <td className={cellClass}>
                <span className="text-xs text-steam-400">
                  Coming next
                </span>
              </td>

              <td className={cellClass}>
                <MachineActionsMenu
                  machine={machine}
                  disabled={actionsDisabled}
                  onAction={(action) =>
                    onAction(machine, action)
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}