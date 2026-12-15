import "server-only";

import { createClient } from "@/lib/supabase/server";
import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import type { ManagedMachine } from "./machine.types";

import type {
  MachineAssignmentHistory,
  MachineLifecycleHistory,
  MachineHistoryResult,
  MachineServiceHistoryRecord,
  MachineMeterHistoryRecord,
} from "./machine-details.types";

const HISTORY_PAGE_SIZE = 20;

function getHistoryRange(page: number) {
  const from = (page - 1) * HISTORY_PAGE_SIZE;

  return {
    from,
    to: from + HISTORY_PAGE_SIZE - 1,
  };
}

function createHistoryResult<T>(
  records: T[],
  total: number,
  page: number,
): MachineHistoryResult<T> {
  return {
    records,
    total,
    page,
    pageSize: HISTORY_PAGE_SIZE,
    totalPages: Math.max(
      1,
      Math.ceil(total / HISTORY_PAGE_SIZE),
    ),
  };
}

export async function getManagedMachineDetails(
  machineId: string,
): Promise<ManagedMachine | null> {
  await requireInventoryManager();

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("machines")
    .select(`
      *,
      client:clients!machines_client_id_fkey(id, name),
      warehouse:warehouses!machines_warehouse_id_fkey(id, name)
    `)
    .eq("id", machineId)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Unable to load machine details: ${error.message}`,
    );
  }

  return data;
}

export async function getMachineAssignmentHistory(
  machineId: string,
  page: number,
): Promise<MachineHistoryResult<MachineAssignmentHistory>> {
  await requireInventoryManager();

  const supabase = await createClient();

  const { from, to } = getHistoryRange(page);

  const { data, error, count } = await supabase
    .from("machine_assignment_history")
    .select(
      `
        *,
        client:clients!machine_assignment_history_client_id_fkey(
          id,
          name
        ),
        warehouse:warehouses!machine_assignment_history_warehouse_id_fkey(
          id,
          name
        ),
        assignedBy:users!machine_assignment_history_assigned_by_fkey(
          id,
          full_name
        ),
        unassignedBy:users!machine_assignment_history_unassigned_by_fkey(
          id,
          full_name
        )
      `,
      { count: "exact" },
    )
    .eq("machine_id", machineId)
    .order("assigned_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(
      `Unable to load assignment history: ${error.message}`,
    );
  }

  return createHistoryResult(
    data ?? [],
    count ?? 0,
    page,
  );
}

export async function getMachineLifecycleHistory(
  machineId: string,
  page: number,
): Promise<MachineHistoryResult<MachineLifecycleHistory>> {
  await requireInventoryManager();

  const supabase = await createClient();

  const { from, to } = getHistoryRange(page);

  const { data, error, count } = await supabase
    .from("machine_lifecycle_history")
    .select(
      `
        *,
        changedBy:users!machine_lifecycle_history_changed_by_fkey(
          id,
          full_name
        )
      `,
      { count: "exact" },
    )
    .eq("machine_id", machineId)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(
      `Unable to load lifecycle history: ${error.message}`,
    );
  }

  return createHistoryResult(
    data ?? [],
    count ?? 0,
    page,
  );
}

export async function getMachineServiceHistory(
  machineId: string,
  page: number,
): Promise<
  MachineHistoryResult<MachineServiceHistoryRecord>
> {
  await requireInventoryManager();

  const supabase = await createClient();

  const { from, to } = getHistoryRange(page);

  const { data, error, count } = await supabase
    .from("machine_service_history")
    .select("*", {
      count: "exact",
    })
    .eq("machine_id", machineId)
    .order("completed_at", {
      ascending: false,
    })
    .order("summary_id", {
      ascending: false,
    })
    .range(from, to);

  if (error) {
    throw new Error(
      `Unable to load machine service history: ${error.message}`,
    );
  }

  return createHistoryResult(
    data ?? [],
    count ?? 0,
    page,
  );
}

export async function getMachineMeterHistory(
  machineId: string,
  page: number,
): Promise<
  MachineHistoryResult<MachineMeterHistoryRecord>
> {
  await requireInventoryManager();

  const supabase = await createClient();

  const { from, to } = getHistoryRange(page);

  const { data, error, count } = await supabase
    .from("machine_meter_readings")
    .select(
      `
        *,
        recordedBy:users!machine_meter_readings_recorded_by_fkey(
          id,
          full_name
        )
      `,
      {
        count: "exact",
      },
    )
    .eq("machine_id", machineId)
    .order("recorded_at", {
      ascending: false,
    })
    .order("created_at", {
      ascending: false,
    })
    .order("id", {
      ascending: false,
    })
    .range(from, to);

  if (error) {
    throw new Error(
      `Unable to load machine meter history: ${error.message}`,
    );
  }

  return createHistoryResult(
    data ?? [],
    count ?? 0,
    page,
  );
}