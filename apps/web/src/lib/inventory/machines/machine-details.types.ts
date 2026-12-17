import type { Database } from "@brewtracker/types";

export type MachineDetailsTab =
  | "overview"
  | "assignment"
  | "lifecycle"
  | "service"
  | "meter"
  | "qr";

export type MachineAssignmentHistory =
  Database["public"]["Tables"]["machine_assignment_history"]["Row"] & {
    client: { id: string; name: string } | null;
    warehouse: { id: string; name: string } | null;
    assignedBy: { id: string; full_name: string } | null;
    unassignedBy: { id: string; full_name: string } | null;
  };

export type MachineLifecycleHistory =
  Database["public"]["Tables"]["machine_lifecycle_history"]["Row"] & {
    changedBy: { id: string; full_name: string } | null;
  };

export type MachineHistoryResult<T> = {
  records: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type MachineServiceHistoryRecord =
  Database["public"]["Views"]["machine_service_history"]["Row"];

export type MachineMeterHistoryRecord =
  Database["public"]["Tables"]["machine_meter_readings"]["Row"] & {
    recordedBy: {
      id: string;
      full_name: string;
    } | null;
  };