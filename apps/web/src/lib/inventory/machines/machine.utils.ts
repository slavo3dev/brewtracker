import type {
  ManagedMachine,
  MachineOperationalStatus,
} from "./machine.types";

export function getMachineLocationLabel(
  machine: ManagedMachine,
): string {
  if (machine.client_id) {
    return machine.client?.name ?? "Assigned client";
  }

  if (machine.warehouse_id) {
    return machine.warehouse?.name ?? "Assigned warehouse";
  }

  return "Unassigned";
}

export function getAvailableMachineStatuses(
  machine: ManagedMachine,
): MachineOperationalStatus[] {
  const statuses: MachineOperationalStatus[] = [];

  if (machine.client_id && !machine.warehouse_id) {
    statuses.push("active");
  }

  if (machine.warehouse_id && !machine.client_id) {
    statuses.push("stored");
  }

  statuses.push("maintenance", "inactive");

  return statuses;
}

export function getDefaultRestoreStatus(
  machine: ManagedMachine,
): MachineOperationalStatus {
  if (machine.client_id) {
    return "active";
  }

  if (machine.warehouse_id) {
    return "stored";
  }

  return "inactive";
}

export function getTransferResultStatus(
  machine: ManagedMachine,
  destinationType: "client" | "warehouse",
): MachineOperationalStatus {
  if (
    machine.status === "maintenance" ||
    machine.status === "inactive"
  ) {
    return machine.status;
  }

  return destinationType === "client"
    ? "active"
    : "stored";
}