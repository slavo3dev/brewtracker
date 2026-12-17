import {
  MACHINE_STATUS_CLASSES,
  MACHINE_STATUS_LABELS,
} from "@/lib/inventory/machines/machine.constants";

import type { MachineStatus } from "@/lib/inventory/machines/machine.types";

export function MachineStatusBadge({
  status,
}: {
  status: MachineStatus;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${MACHINE_STATUS_CLASSES[status]}`}
    >
      {MACHINE_STATUS_LABELS[status]}
    </span>
  );
}