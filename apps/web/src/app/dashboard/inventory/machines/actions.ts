"use server";

import { revalidatePath } from "next/cache";

import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";
import { createClient } from "@/lib/supabase/server";

import { MACHINES_PATH } from "@/lib/inventory/machines/machine.constants";

import {
  validateCreateMachine,
  validateUpdateMachine,
  validateMachineOperation,
} from "@/lib/inventory/machines/machine.validation";

import type {
  MachineActionResult,
  MachineFormInput,
  UpdateMachineInput,
  MachineOperation,
} from "@/lib/inventory/machines/machine.types";

function getDatabaseError(error: {
  code: string;
  message: string;
}): string {
  switch (error.code) {
    case "23505":
      return "A machine with this serial number or QR code already exists.";

    case "42501":
      return "You do not have permission to perform this operation.";

    case "P0002":
      return "Machine not found.";

    case "23514":
    case "23503":
      return error.message;

    case "55P03":
    case "40P01":
    case "40001":
      return "Another operation is updating this machine. Please try again.";

    default:
      console.error("Machine operation failed:", error);

      return "Unable to complete machine operation. Please try again.";
  }
}

export async function createMachineAction(
  input: MachineFormInput,
): Promise<MachineActionResult> {
  await requireInventoryManager();

  try {
    const data = validateCreateMachine(input);

    const supabase = await createClient();

    const { error } = await supabase.rpc(
      "machine_management_create",
      {
        p_name: data.name,
        p_model: data.model || undefined,
        p_serial_number:
          data.serialNumber || undefined,
        p_qr_code: data.qrCode || undefined,
        p_installed_at:
          data.installedAt || undefined,

        p_client_id:
          data.destinationType === "client"
            ? data.destinationId
            : undefined,

        p_warehouse_id:
          data.destinationType === "warehouse"
            ? data.destinationId
            : undefined,
      },
    );

    if (error) {
      return {
        success: false,
        error: getDatabaseError(error),
      };
    }

    revalidatePath(MACHINES_PATH);

    return { success: true };
  } catch (cause) {
    return {
      success: false,
      error:
        cause instanceof Error
          ? cause.message
          : "Unable to create machine.",
    };
  }
}

export async function updateMachineAction(
  input: UpdateMachineInput,
): Promise<MachineActionResult> {
  await requireInventoryManager();

  try {
    const data = validateUpdateMachine(input);

    const supabase = await createClient();

    // PostgreSQL accepts NULL for these arguments,
    // although generated RPC types declare strings.
    const nullableDate =
      (data.installedAt || null) as string;

    const { error } = await supabase.rpc(
      "machine_management_update",
      {
        p_machine_id: data.machineId,
        p_name: data.name,
        p_model: data.model,
        p_serial_number: data.serialNumber,
        p_qr_code: data.qrCode,
        p_installed_at: nullableDate,
      },
    );

    if (error) {
      return {
        success: false,
        error: getDatabaseError(error),
      };
    }

    revalidatePath(MACHINES_PATH);

    return { success: true };
  } catch (cause) {
    return {
      success: false,
      error:
        cause instanceof Error
          ? cause.message
          : "Unable to update machine.",
    };
  }
}

export async function executeMachineOperationAction(
  input: MachineOperation,
): Promise<MachineActionResult> {
  await requireInventoryManager();

  try {
    const operation = validateMachineOperation(input);
    const supabase = await createClient();

    const result = await (async () => {
      switch (operation.type) {
        case "transfer":
          return supabase.rpc(
            "machine_management_transfer",
            {
              p_machine_id: operation.machineId,

              p_client_id: (
                operation.destinationType === "client"
                  ? operation.destinationId
                  : null
              ) as string,

              p_warehouse_id: (
                operation.destinationType === "warehouse"
                  ? operation.destinationId
                  : null
              ) as string,

              p_notes: operation.reason,
            },
          );

        case "set_status":
          return supabase.rpc(
            "machine_management_set_status",
            {
              p_machine_id: operation.machineId,
              p_status: operation.status,
              p_reason: operation.reason,
            },
          );

        case "archive":
          return supabase.rpc(
            "machine_management_archive",
            {
              p_machine_id: operation.machineId,
              p_reason: operation.reason,
            },
          );

        case "restore":
          return supabase.rpc(
            "machine_management_restore",
            {
              p_machine_id: operation.machineId,
              p_status: operation.status,
              p_reason: operation.reason,
            },
          );

        case "delete":
          return supabase.rpc(
            "machine_management_delete",
            {
              p_machine_id: operation.machineId,
            },
          );
      }
    })();

    if (result.error) {
      return {
        success: false,
        error: getDatabaseError(result.error),
      };
    }

    revalidatePath(MACHINES_PATH);

    return { success: true };
  } catch (cause) {
    return {
      success: false,
      error:
        cause instanceof Error
          ? cause.message
          : "Unable to complete machine operation.",
    };
  }
}