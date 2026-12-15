import type { Database } from "@brewtracker/types";

export type Machine =
  Database["public"]["Tables"]["machines"]["Row"];

export type MachineStatus =
  Database["public"]["Enums"]["machine_status"];

export type MachineLocationType =
  | "client"
  | "warehouse"
  | "unassigned";

export type ManagedMachine = Machine & {
  client: { id: string; name: string } | null;
  warehouse: { id: string; name: string } | null;
};

export type MachineDestination = {
  id: string;
  name: string;
  region: string | null;
};

export type MachineFilters = {
  search: string;
  status: MachineStatus | "all";
  region: string;
  location: MachineLocationType | "all";
  page: number;
};

export type MachineListResult = {
  machines: ManagedMachine[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type MachineFormInput = {
  name: string;
  model: string;
  serialNumber: string;
  qrCode: string;
  installedAt: string;
  destinationType: "client" | "warehouse";
  destinationId: string;
};

export type UpdateMachineInput = Omit<
  MachineFormInput,
  "destinationType" | "destinationId"
> & {
  machineId: string;
};

export type MachineActionResult =
  | { success: true }
  | { success: false; error: string };

export type MachineOperationalStatus = Exclude<
  MachineStatus,
  "retired"
>;

export type MachineOperation =
  | {
      type: "transfer";
      machineId: string;
      destinationType: "client" | "warehouse";
      destinationId: string;
      reason: string;
    }
  | {
      type: "set_status" | "restore";
      machineId: string;
      status: MachineOperationalStatus;
      reason: string;
    }
  | {
      type: "archive";
      machineId: string;
      reason: string;
    }
  | {
      type: "delete";
      machineId: string;
      confirmation: string;
    };

export type MachineOperationType =
  MachineOperation["type"];

export type MachineMenuAction =
  | "edit"
  | MachineOperationType;