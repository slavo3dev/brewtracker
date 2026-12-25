import Link from "next/link";

import {
  MACHINES_PATH,
  MACHINE_STATUS_LABELS,
  MACHINE_STATUS_CLASSES,
} from "@/lib/inventory/machines/machine.constants";

import type {
  Machine,
} from "@/lib/inventory/machines/machine.types";

type Props = {
  machines: Machine[];
};

function formatDate(
  value: string | null,
): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

export function WarehouseMachinesTable({
  machines,
}: Props) {
  if (machines.length === 0) {
    return (
      <div className="rounded-2xl border border-latte-200 bg-white px-6 py-12 text-center">
        <h3 className="font-medium text-espresso-950">
          No machines found
        </h3>

        <p className="mt-2 text-sm text-steam-400">
          No machines match the current selection.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-latte-200 bg-white">
      <table className="w-full min-w-[950px] text-left text-sm">
        <thead className="border-b border-latte-200 bg-latte-50">
          <tr className="text-xs font-medium text-steam-400">
            <th className="px-4 py-4">
              Machine
            </th>

            <th className="px-4 py-4">
              Serial number
            </th>

            <th className="px-4 py-4">
              QR code
            </th>

            <th className="px-4 py-4">
              Status
            </th>

            <th className="px-4 py-4">
              Last service (UTC)
            </th>

            <th className="px-4 py-4">
              Actions
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-latte-200">
          {machines.map((machine) => (
            <tr
              key={machine.id}
              className="align-top transition hover:bg-latte-50/50"
            >
              {/* Machine name and model */}

              <td className="px-4 py-4">
                <p className="font-medium text-espresso-950">
                  {machine.name ||
                    "Unnamed machine"}
                </p>

                <p className="mt-1 text-xs text-steam-400">
                  {machine.model ||
                    "Model not specified"}
                </p>
              </td>

              {/* Serial number */}

              <td className="px-4 py-4 text-espresso-950">
                {machine.serial_number || "—"}
              </td>

              {/* QR code */}

              <td className="max-w-48 break-all px-4 py-4 font-mono text-xs text-steam-400">
                {machine.qr_code || "—"}
              </td>

              {/* Lifecycle status */}

              <td className="px-4 py-4">
                <span
                  className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
                    MACHINE_STATUS_CLASSES[
                      machine.status
                    ]
                  }`}
                >
                  {
                    MACHINE_STATUS_LABELS[
                      machine.status
                    ]
                  }
                </span>
              </td>

              {/* Last service */}

              <td className="whitespace-nowrap px-4 py-4 text-steam-400">
                {formatDate(
                  machine.last_service_at,
                )}
              </td>

              {/* Existing machine details page */}

              <td className="px-4 py-4">
                <Link
                  href={`${MACHINES_PATH}/${machine.id}`}
                  className="whitespace-nowrap text-sm font-medium text-copper-500 hover:underline"
                >
                  View machine
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}