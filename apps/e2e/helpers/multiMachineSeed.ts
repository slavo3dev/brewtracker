import { supabaseAdmin } from './supabaseAdmin';
import { createTestClient, deleteTestClient } from './clientSeed';
import { todayLocalIso } from './date';
import { deleteRoute } from './routeSeed';

/**
 * INV-V3-05 fixtures: a throwaway client that owns N machines, so tests can exercise the
 * multi-machine route stop flow (stop_machines) without depending on how many machines a
 * shared fixture client ("Italija", "Milano Coffee", ...) happens to own at the time.
 *
 * Machines are named `${clientName} Machine A`, `... Machine B`, ... — the add-stop form
 * renders machine.name as the checkbox label, so tests can address them by name.
 *
 * Region defaults to 'Italy' (the QA manager's region): the Service Visits page and the
 * stop_machines/machines RLS policies are region-scoped, so a client outside the manager's
 * region would be silently invisible.
 */
export type MultiMachineClientFixture = {
  clientId: string;
  clientName: string;
  machines: Array<{ id: string; name: string }>;
};

export async function createMultiMachineClient(params: {
  namePrefix: string;
  machineCount: number;
  region?: string;
}): Promise<MultiMachineClientFixture> {
  const supabase = supabaseAdmin();
  const clientName = `${params.namePrefix}-${Date.now()}`;
  const clientId = await createTestClient({
    name: clientName,
    region: params.region ?? 'Italy',
    city: 'Genova',
  });

  const machines: Array<{ id: string; name: string }> = [];
  try {
    for (let i = 0; i < params.machineCount; i++) {
      const name = `${clientName} Machine ${String.fromCharCode(65 + i)}`;
      const { data, error } = await supabase
        .from('machines')
        .insert({ client_id: clientId, name, serial_number: `${clientName}-SN-${i + 1}`, status: 'active' })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`Unable to create test machine "${name}": ${error?.message}`);
      }
      machines.push({ id: data.id, name });
    }
  } catch (err) {
    await deleteMultiMachineClient({ clientId, clientName, machines });
    throw err;
  }

  return { clientId, clientName, machines };
}

/**
 * Tears down a fixture created by createMultiMachineClient(). Order matters because of
 * ON DELETE RESTRICT foreign keys:
 *   stop_machines → stops/routes → inventory_locations (per machine + client reserve) →
 *   machines → client.
 * Any route still holding a stop for this client must already have been removed with
 * deleteRoute() (helpers/routeSeed.ts) — this helper refuses to touch routes it didn't
 * create, and will throw (leaving the fixture in place) if one still references the client.
 */
export async function deleteMultiMachineClient(fixture: MultiMachineClientFixture) {
  const supabase = supabaseAdmin();
  const machineIds = fixture.machines.map((m) => m.id);

  if (machineIds.length > 0) {
    const { error: locError } = await supabase.from('inventory_locations').delete().in('machine_id', machineIds);
    if (locError) {
      throw new Error(`Unable to delete machine inventory locations: ${locError.message}`);
    }
    const { error: machineError } = await supabase.from('machines').delete().in('id', machineIds);
    if (machineError) {
      throw new Error(`Unable to delete test machines: ${machineError.message}`);
    }
  }

  await deleteTestClient(fixture.clientId);
}

/**
 * Creates a route + ONE multi-machine stop that the driver has already arrived at, directly
 * via the database (the arrival UI only exists in the mobile app). The stop is created the
 * same way the web form creates it — through the create_multi_machine_route_stop RPC — so
 * stops.machine_id is NULL and the machines live only in stop_machines, exactly like real
 * INV-V3-05 data.
 *
 * The stop is left 'in_progress' (not completed): stop_machines rows on a completed stop or a
 * cancelled route can never be deleted again (inv_v3_validate_stop_machine), which would leak
 * the fixture machines/client permanently. deleteMultiMachineVisitRoute() undoes this.
 */
export async function createMultiMachineVisitStop(params: {
  driverId: string;
  warehouseId: string;
  fixture: MultiMachineClientFixture;
  drinkCountMachineIds?: string[];
  arrivedAt?: Date;
}): Promise<{ routeId: string; stopId: string }> {
  const supabase = supabaseAdmin();
  const { routeId, stopId } = await createRouteWithMultiMachineStop(params);

  const { error: routeStatusError } = await supabase
    .from('routes')
    .update({ status: 'in_progress' })
    .eq('id', routeId);
  if (routeStatusError) {
    throw new Error(`Unable to start the fixture route: ${routeStatusError.message}`);
  }

  const { error: arriveError } = await supabase
    .from('stops')
    .update({ status: 'in_progress', arrived_at: (params.arrivedAt ?? new Date()).toISOString() })
    .eq('id', stopId);
  if (arriveError) {
    throw new Error(`Unable to mark the multi-machine stop as arrived: ${arriveError.message}`);
  }

  return { routeId, stopId };
}

/**
 * A scheduled one-off route (tagged with `notes`, if given) holding a single multi-machine
 * stop created through the create_multi_machine_route_stop RPC — the same path the web
 * add-stop form uses. Every fixture machine is assigned, in fixture order.
 */
export async function createRouteWithMultiMachineStop(params: {
  driverId: string;
  warehouseId: string;
  fixture: MultiMachineClientFixture;
  drinkCountMachineIds?: string[];
  notes?: string;
}): Promise<{ routeId: string; stopId: string }> {
  const supabase = supabaseAdmin();

  const { data: route, error: routeError } = await supabase
    .from('routes')
    .insert({
      driver_id: params.driverId,
      warehouse_id: params.warehouseId,
      route_date: todayLocalIso(),
      status: 'scheduled',
      notes: params.notes ?? null,
    })
    .select('id')
    .single();
  if (routeError || !route) {
    throw new Error(`Unable to create a route for the multi-machine visit: ${routeError?.message}`);
  }

  const drinkCount = new Set(params.drinkCountMachineIds ?? []);
  const { data: stopId, error: rpcError } = await supabase.rpc('create_multi_machine_route_stop', {
    p_route_id: route.id,
    p_client_id: params.fixture.clientId,
    p_machines: params.fixture.machines.map((m) => ({
      machine_id: m.id,
      drink_count_required: drinkCount.has(m.id),
    })),
  });
  if (rpcError || !stopId) {
    await deleteRoute(route.id);
    throw new Error(`Unable to create the multi-machine stop: ${rpcError?.message}`);
  }

  return { routeId: route.id, stopId: stopId as string };
}

export async function deleteMultiMachineVisitRoute(routeId: string) {
  const supabase = supabaseAdmin();
  // Back to a deletable state: pending stop (closed stops can't be deleted) with no arrival.
  const { error } = await supabase
    .from('stops')
    .update({ status: 'pending', arrived_at: null, completed_at: null })
    .eq('route_id', routeId);
  if (error) {
    throw new Error(`Unable to reset the multi-machine stop: ${error.message}`);
  }
  await deleteRoute(routeId);
}

/** Reads the persisted machine assignments of every stop on a route, in stop order. */
export async function getStopMachineAssignments(routeId: string): Promise<
  Array<{
    stopId: string;
    legacyMachineId: string | null;
    machines: Array<{ machineId: string; sequenceNumber: number; drinkCountRequired: boolean }>;
  }>
> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from('stops')
    .select('id, machine_id, sequence_number, stop_machines(machine_id, sequence_number, drink_count_required)')
    .eq('route_id', routeId)
    .order('sequence_number');
  if (error) {
    throw new Error(`Unable to read stop machine assignments: ${error.message}`);
  }
  return (data ?? []).map((stop) => ({
    stopId: stop.id,
    legacyMachineId: stop.machine_id,
    machines: [...(stop.stop_machines ?? [])]
      .sort((a, b) => a.sequence_number - b.sequence_number)
      .map((m) => ({
        machineId: m.machine_id,
        sequenceNumber: m.sequence_number,
        drinkCountRequired: m.drink_count_required,
      })),
  }));
}
