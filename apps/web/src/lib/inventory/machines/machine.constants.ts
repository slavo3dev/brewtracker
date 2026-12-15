import type {
  MachineStatus,
  MachineOperationalStatus,
  MachineOperationType,
} from "./machine.types";

export const MACHINE_PAGE_SIZE = 20;

export const MACHINES_PATH =
  "/dashboard/inventory/machines";

export const MACHINE_STATUSES = [
  "active",
  "stored",
  "maintenance",
  "inactive",
  "retired",
] as const satisfies readonly MachineStatus[];

export const MACHINE_STATUS_LABELS: Record<
  MachineStatus,
  string
> = {
  active: "Active",
  stored: "Stored",
  maintenance: "Maintenance",
  inactive: "Inactive",
  retired: "Archived",
};

export const MACHINE_STATUS_CLASSES: Record<
  MachineStatus,
  string
> = {
  active: "bg-emerald-100 text-emerald-800",
  stored: "bg-blue-100 text-blue-800",
  maintenance: "bg-amber-100 text-amber-800",
  inactive: "bg-gray-100 text-gray-700",
  retired: "bg-red-100 text-red-800",
};

export const MACHINE_OPERATIONAL_STATUSES = [
  "active",
  "stored",
  "maintenance",
  "inactive",
] as const satisfies readonly MachineOperationalStatus[];

export const MACHINE_OPERATION_LABELS: Record<
  MachineOperationType,
  string
> = {
  transfer: "Transfer machine",
  set_status: "Change status",
  archive: "Archive machine",
  restore: "Restore machine",
  delete: "Delete permanently",
};

export const MACHINE_OPERATION_SUCCESS: Record<
  MachineOperationType,
  string
> = {
  transfer: "Machine transferred successfully.",
  set_status: "Machine status updated successfully.",
  archive: "Machine archived successfully.",
  restore: "Machine restored successfully.",
  delete: "Machine deleted successfully.",
};

export const MACHINE_DELETE_CONFIRMATION = "DELETE";

export const MACHINE_REASON_MAX_LENGTH = 500;

export const MACHINE_QR_OPTIONS = {
  width: 600,
  margin: 4,
  errorCorrectionLevel: "M",
  color: {
    dark: "#000000",
    light: "#FFFFFF",
  },
} as const;