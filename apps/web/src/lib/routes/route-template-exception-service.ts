import type { Database } from "@brewtracker/types";

import { createAdminClient } from "@/lib/supabase/admin";

type ExceptionRow =
  Database["public"]["Tables"]["route_template_exceptions"]["Row"];

type StopExceptionRow =
  Database["public"]["Tables"]["route_template_stop_exceptions"]["Row"];

type UserRow = Database["public"]["Tables"]["users"]["Row"];

type ClientRow = Database["public"]["Tables"]["clients"]["Row"];

type MachineRow = Database["public"]["Tables"]["machines"]["Row"];

type RouteTemplateStopRow =
  Database["public"]["Tables"]["route_template_stops"]["Row"];

export type RouteTemplateException = ExceptionRow & {
  overrideDriver: Pick<UserRow, "id" | "full_name" | "email"> | null;
};

export type RouteTemplateStopException = StopExceptionRow & {
  client: Pick<ClientRow, "id" | "name"> | null;

  stopMachines: {
    machine_id: string;
    drink_count_required: boolean;
    machine: Pick<MachineRow, "id" | "name" | "serial_number"> | null;
  }[];

  routeTemplateStop: Pick<
    RouteTemplateStopRow,
    "id" | "sequence_number" | "client_id"
  > | null;
};

export type SaveRouteTemplateExceptionInput = {
  routeTemplateId: string;
  exceptionDate: string;
  isSkipped: boolean;
  overrideDriverId?: string | null;
  notes?: string | null;
  createdBy?: string | null;
};

export type AddRouteStopExceptionInput = {
  routeTemplateId: string;
  exceptionDate: string;
  clientId: string;
  machineIds: string[];
  drinkCountMachineIds: string[];
  scheduledStartTime?: string | null;
  scheduledEndTime?: string | null;
  notes?: string | null;
  createdBy?: string | null;
};

export type RemoveRouteStopExceptionInput = {
  routeTemplateId: string;
  exceptionDate: string;
  routeTemplateStopId: string;
  notes?: string | null;
  createdBy?: string | null;
};

export async function getRouteTemplateExceptions(
  routeTemplateId: string,
): Promise<RouteTemplateException[]> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("route_template_exceptions")
    .select(
      `
      *,
      overrideDriver:users!route_template_exceptions_override_driver_id_fkey(
        id,
        full_name,
        email
      )
    `,
    )
    .eq("route_template_id", routeTemplateId)
    .order("exception_date", {
      ascending: true,
    });

  if (error) {
    throw new Error(`Unable to load route exceptions: ${error.message}`);
  }

  return (data ?? []) as RouteTemplateException[];
}

export async function getRouteTemplateStopExceptions(
  routeTemplateId: string,
): Promise<RouteTemplateStopException[]> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("route_template_stop_exceptions")
    .select(
      `
      *,
      client:clients(
        id,
        name
      ),
      stopMachines:route_template_stop_exception_machines(
        machine_id,
        drink_count_required,
        machine:machines(
          id,
          name,
          serial_number
        )
      ),
      routeTemplateStop:route_template_stops(
        id,
        sequence_number,
        client_id
      )
    `,
    )
    .eq("route_template_id", routeTemplateId)
    .order("exception_date", {
      ascending: true,
    })
    .order("created_at", {
      ascending: true,
    });

  if (error) {
    throw new Error(`Unable to load route stop exceptions: ${error.message}`);
  }

  return (data ?? []) as RouteTemplateStopException[];
}


export async function getRouteTemplateExceptionsByIds(
  routeTemplateIds: string[],
): Promise<RouteTemplateException[]> {
  if (routeTemplateIds.length === 0) {
    return [];
  }

  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("route_template_exceptions")
    .select(
      `
      *,
      overrideDriver:users!route_template_exceptions_override_driver_id_fkey(
        id,
        full_name,
        email
      )
    `,
    )
    .in("route_template_id", routeTemplateIds)
    .order("exception_date", {
      ascending: true,
    });

  if (error) {
    throw new Error(
      `Unable to load route exceptions: ${error.message}`,
    );
  }

  return (data ?? []) as RouteTemplateException[];
}


export async function getRouteTemplateStopExceptionsByIds(
  routeTemplateIds: string[],
): Promise<RouteTemplateStopException[]> {
  if (routeTemplateIds.length === 0) {
    return [];
  }

  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("route_template_stop_exceptions")
    .select(
      `
      *,
      client:clients(
        id,
        name
      ),
      stopMachines:route_template_stop_exception_machines(
        machine_id,
        drink_count_required,
        machine:machines(
          id,
          name,
          serial_number
        )
      ),
      routeTemplateStop:route_template_stops(
        id,
        sequence_number,
        client_id
      )
    `,
    )
    .in("route_template_id", routeTemplateIds)
    .order("exception_date", {
      ascending: true,
    })
    .order("created_at", {
      ascending: true,
    });

  if (error) {
    throw new Error(
      `Unable to load route stop exceptions: ${error.message}`,
    );
  }

  return (data ?? []) as RouteTemplateStopException[];
}


export async function saveRouteTemplateException(
  input: SaveRouteTemplateExceptionInput,
): Promise<void> {
  const supabase = createAdminClient();

  const { error } = await supabase.rpc("apply_route_template_exception", {
    p_route_template_id: input.routeTemplateId,
    p_exception_date: input.exceptionDate,
    p_is_skipped: input.isSkipped,

    p_override_driver_id: input.isSkipped
      ? undefined
      : input.overrideDriverId || undefined,

    p_notes: input.notes?.trim() || undefined,

    p_created_by: input.createdBy || undefined,
  });

  if (error) {
    throw new Error(`Unable to apply route exception: ${error.message}`);
  }
}

export async function addRouteStopException(
  input: AddRouteStopExceptionInput,
): Promise<string> {
  if (input.machineIds.length === 0) {
    throw new Error("Select at least one machine.");
  }

  const selectedMachineIds = new Set(input.machineIds);
  const requiredDrinkCountIds = new Set(input.drinkCountMachineIds);

  if (selectedMachineIds.size !== input.machineIds.length) {
    throw new Error("Duplicate machine selections are not allowed.");
  }

  if (
    requiredDrinkCountIds.size !== input.drinkCountMachineIds.length ||
    input.drinkCountMachineIds.some(
      (machineId) => !selectedMachineIds.has(machineId),
    )
  ) {
    throw new Error("Invalid Drink Count machine selection.");
  }

  const machines = input.machineIds.map((machineId) => ({
    machine_id: machineId,
    drink_count_required: requiredDrinkCountIds.has(machineId),
  }));

  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc(
    "create_multi_machine_add_exception",
    {
      p_route_template_id: input.routeTemplateId,
      p_exception_date: input.exceptionDate,
      p_client_id: input.clientId,
      p_machines: machines,
      p_scheduled_start_time: input.scheduledStartTime?.trim() || undefined,
      p_scheduled_end_time: input.scheduledEndTime?.trim() || undefined,
      p_notes: input.notes?.trim() || undefined,
      p_created_by: input.createdBy || undefined,
    },
  );

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("The database did not return an exception ID.");
  }

  return data;
}

export async function removeRouteStopException(
  input: RemoveRouteStopExceptionInput,
): Promise<string> {
  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc("remove_route_stop_exception", {
    p_route_template_id: input.routeTemplateId,
    p_exception_date: input.exceptionDate,
    p_route_template_stop_id: input.routeTemplateStopId,

    p_notes: input.notes?.trim() || undefined,

    p_created_by: input.createdBy || undefined,
  });

  if (error) {
    throw new Error(`Unable to remove route stop exception: ${error.message}`);
  }

  if (!data) {
    throw new Error(
      "Unable to remove route stop exception: no exception ID was returned.",
    );
  }

  return data;
}

export async function deleteRouteTemplateException(
  exceptionId: string,
): Promise<void> {
  const supabase = createAdminClient();

  const { error } = await supabase.rpc("remove_route_template_exception", {
    p_exception_id: exceptionId,
  });

  if (error) {
    throw new Error(`Unable to remove route exception: ${error.message}`);
  }
}
