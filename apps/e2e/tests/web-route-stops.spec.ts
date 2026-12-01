import { test, expect } from '../fixtures/test';
import { LoginPage } from '../pages/LoginPage';
import { RoutesPage } from '../pages/RoutesPage';
import { getRouteIdByNotes, deleteRoute } from '../helpers/routeSeed';
import { todayLocalIso } from '../helpers/date';
import { supabaseAdmin } from '../helpers/supabaseAdmin';
import { signedInClient } from '../helpers/userClient';
import {
  createMultiMachineClient,
  createRouteWithMultiMachineStop,
  deleteMultiMachineClient,
  getStopMachineAssignments,
  type MultiMachineClientFixture,
} from '../helpers/multiMachineSeed';

// INV-V3-05 — multi-machine route stops.
//
// Since INV-V3-05 a stop is no longer "one client + at most one machine". The add-stop form
// lists every machine of the selected client as a checkbox, each with its own optional
// "Require Drink Count" flag, and persists them through the create_multi_machine_route_stop
// RPC into stop_machines (stops.machine_id / stops.drink_count_required stay NULL/false on
// these stops). The tests below cover the form, what the route card shows afterwards, what
// actually lands in the database, the RPC's own server-side validation, and RLS scoping of
// stop_machines for drivers.

const QA_DRIVER_ID = process.env.QA_DRIVER_ID!;
const OTHER_DRIVER_ID = process.env.QA_DRIVER_TRANSFERS_ID!;
const WAREHOUSE_ID = process.env.QA_GENOVA_TEST_WAREHOUSE_ID!;
const FOREIGN_MACHINE_ID = process.env.QA_GENOVA_TEST_MACHINE_ID!; // belongs to "Genova Test Client"

async function loginAsManager(page: import('@playwright/test').Page) {
  const login = new LoginPage(page);
  await login.goto();
  await login.login(process.env.QA_MANAGER_EMAIL!, process.env.QA_MANAGER_PASSWORD!);
}

test('WEB-RT-13: Add stop requires a client; the machine list is client-scoped', async ({ page }) => {
  await loginAsManager(page);

  const routes = new RoutesPage(page);
  const today = todayLocalIso();
  const noteTag = `QA-RT-13-${Date.now()}`;
  await routes.goto();
  await routes.createOneOffRoute(QA_DRIVER_ID, today, noteTag);

  try {
    await routes.searchRoutes(noteTag);
    await routes.expandFirstRoute();
    await routes.openAddStopForm();

    // Before a client is selected there are no machine checkboxes at all, and the submit
    // button is disabled (a stop needs at least one machine).
    await routes.expectMachineRequiresClientFirst();
    await routes.expectSelectedMachineCount(0);
    await expect(routes.addStopSubmitButton()).toBeDisabled();

    // After a client is selected, ONLY that client's machines are offered.
    await routes.selectStopClient('Italija');
    const machineOptions = await routes.getMachineOptionLabels();
    expect(machineOptions).toContain('Italija Machine');
    expect(machineOptions).not.toContain('Milano Coffee Machine');
    expect(machineOptions).not.toContain('Genova Test Machine');

    // Still disabled until a machine is actually ticked.
    await expect(routes.addStopSubmitButton()).toBeDisabled();
    await routes.machineCheckbox('Italija Machine').check();
    await routes.expectSelectedMachineCount(1);
    await expect(routes.addStopSubmitButton()).toBeEnabled();
  } finally {
    // By noteTag, not "latest scheduled" — if creation failed (before the try block), the
    // "latest scheduled route for this driver" could be someone else's unrelated route.
    const routeId = await getRouteIdByNotes(noteTag);
    if (routeId) await deleteRoute(routeId);
  }
});

test('WEB-RT-22: A stop can service several machines, each with its own Drink Count flag', async ({ page }) => {
  const fixture = await createMultiMachineClient({ namePrefix: 'QA-MM-RT22', machineCount: 3 });
  const [machineA, machineB, machineC] = fixture.machines;
  const noteTag = `QA-RT-22-${Date.now()}`;

  try {
    await loginAsManager(page);
    const routes = new RoutesPage(page);
    await routes.goto();
    await routes.createOneOffRoute(QA_DRIVER_ID, todayLocalIso(), noteTag);
    await routes.searchRoutes(noteTag);
    await routes.expandFirstRoute();

    // Two of the client's three machines; only machine B needs a drink count.
    await routes.openAddStopForm();
    await routes.selectStopClient(fixture.clientName);
    expect(await routes.getMachineOptionLabels()).toEqual(
      expect.arrayContaining([machineA.name, machineB.name, machineC.name]),
    );
    await routes.selectStopMachines([machineA.name, machineB.name], { drinkCount: [machineB.name] });
    await routes.expectSelectedMachineCount(2);
    await routes.submitAddStopForm();

    // Route card: one stop, "Machines (2)", in selection order, badge only on machine B.
    await expect(routes.expandedRouteCard().getByRole('button', { name: /^Remove / })).toHaveCount(1);
    const shown = await routes.getStopMachines(fixture.clientName);
    expect(shown.heading).toBe('Machines (2)');
    expect(shown.machines).toEqual([
      { name: machineA.name, drinkCount: false },
      { name: machineB.name, drinkCount: true },
    ]);

    // Database: the assignments live in stop_machines, not in the legacy stops.machine_id.
    const routeId = await getRouteIdByNotes(noteTag);
    if (!routeId) throw new Error(`Unable to find route with noteTag: ${noteTag}`);
    const stops = await getStopMachineAssignments(routeId);
    expect(stops).toHaveLength(1);
    expect(stops[0].legacyMachineId).toBeNull();
    expect(stops[0].machines).toEqual([
      { machineId: machineA.id, sequenceNumber: 1, drinkCountRequired: false },
      { machineId: machineB.id, sequenceNumber: 2, drinkCountRequired: true },
    ]);
  } finally {
    const routeId = await getRouteIdByNotes(noteTag);
    if (routeId) await deleteRoute(routeId);
    await deleteMultiMachineClient(fixture);
  }
});

test('WEB-RT-23: Changing client or unticking a machine resets dependent selections', async ({ page }) => {
  const fixture = await createMultiMachineClient({ namePrefix: 'QA-MM-RT23', machineCount: 2 });
  const [machineA, machineB] = fixture.machines;
  const noteTag = `QA-RT-23-${Date.now()}`;

  try {
    await loginAsManager(page);
    const routes = new RoutesPage(page);
    await routes.goto();
    await routes.createOneOffRoute(QA_DRIVER_ID, todayLocalIso(), noteTag);
    await routes.searchRoutes(noteTag);
    await routes.expandFirstRoute();
    await routes.openAddStopForm();

    // The Drink Count toggle only exists for a ticked machine.
    await routes.selectStopClient(fixture.clientName);
    await expect(routes.drinkCountCheckbox(machineA.name)).toHaveCount(0);
    await routes.selectStopMachines([machineA.name, machineB.name], { drinkCount: [machineA.name] });
    await routes.expectSelectedMachineCount(2);

    // Unticking a machine drops its drink-count flag too — re-ticking starts clean, so a
    // stale hidden "on" value can't be submitted for it.
    await routes.machineCheckbox(machineA.name).uncheck();
    await expect(routes.drinkCountCheckbox(machineA.name)).toHaveCount(0);
    await routes.machineCheckbox(machineA.name).check();
    await expect(routes.drinkCountCheckbox(machineA.name)).not.toBeChecked();

    // Switching client clears the whole machine selection (machines are client-scoped).
    await routes.selectStopClient('Italija');
    await routes.expectSelectedMachineCount(0);
    await expect(routes.addStopSubmitButton()).toBeDisabled();
    await routes.selectStopClient(fixture.clientName);
    await expect(routes.machineCheckbox(machineA.name)).not.toBeChecked();
    await expect(routes.machineCheckbox(machineB.name)).not.toBeChecked();
    await routes.expectSelectedMachineCount(0);
  } finally {
    const routeId = await getRouteIdByNotes(noteTag);
    if (routeId) await deleteRoute(routeId);
    await deleteMultiMachineClient(fixture);
  }
});

test('WEB-RT-24: A client with no machines cannot be added as a stop', async ({ page }) => {
  const fixture = await createMultiMachineClient({ namePrefix: 'QA-MM-RT24', machineCount: 0 });
  const noteTag = `QA-RT-24-${Date.now()}`;

  try {
    await loginAsManager(page);
    const routes = new RoutesPage(page);
    await routes.goto();
    await routes.createOneOffRoute(QA_DRIVER_ID, todayLocalIso(), noteTag);
    await routes.searchRoutes(noteTag);
    await routes.expandFirstRoute();
    await routes.openAddStopForm();

    await routes.selectStopClient(fixture.clientName);
    await routes.expectClientHasNoMachines();
    await expect(routes.addStopSubmitButton()).toBeDisabled();
  } finally {
    const routeId = await getRouteIdByNotes(noteTag);
    if (routeId) await deleteRoute(routeId);
    await deleteMultiMachineClient(fixture);
  }
});

test('WEB-RT-25: create_multi_machine_route_stop rejects invalid assignments server-side', async () => {
  // The form can't produce these inputs (it only lists the client's own machines and dedupes
  // ticks), so they're sent straight to the RPC the server action calls. The point is that
  // the database — not just the UI — enforces the INV-V3-05 invariants, and that a rejected
  // call leaves NO half-created stop behind (the function runs in a single transaction).
  const fixture = await createMultiMachineClient({ namePrefix: 'QA-MM-RT25', machineCount: 1 });
  const [machine] = fixture.machines;
  const supabase = supabaseAdmin();
  const noteTag = `QA-RT-25-${Date.now()}`;

  const { data: route, error: routeError } = await supabase
    .from('routes')
    .insert({ driver_id: QA_DRIVER_ID, warehouse_id: WAREHOUSE_ID, route_date: todayLocalIso(), status: 'scheduled', notes: noteTag })
    .select('id')
    .single();
  if (routeError || !route) throw new Error(`Unable to create route: ${routeError?.message}`);

  const addStop = (machines: unknown) =>
    supabase.rpc('create_multi_machine_route_stop', {
      p_route_id: route.id,
      p_client_id: fixture.clientId,
      p_machines: machines as never,
    });
  const stopCount = async () => {
    const { count } = await supabase.from('stops').select('id', { count: 'exact', head: true }).eq('route_id', route.id);
    return count;
  };

  try {
    // A machine that belongs to a different client.
    let result = await addStop([{ machine_id: FOREIGN_MACHINE_ID, drink_count_required: false }]);
    expect(result.error?.message).toContain('Machine does not belong to client');

    // No machines at all.
    result = await addStop([]);
    expect(result.error?.message).toContain('At least one machine is required');

    // Malformed assignment (drink_count_required missing / wrong type).
    result = await addStop([{ machine_id: machine.id }]);
    expect(result.error?.message).toContain('Invalid machine assignment');

    // The same machine twice — rejected by stop_machines_unique_machine, and the stop row
    // inserted earlier in the same call is rolled back with it.
    result = await addStop([
      { machine_id: machine.id, drink_count_required: false },
      { machine_id: machine.id, drink_count_required: true },
    ]);
    expect(result.error).not.toBeNull();

    expect(await stopCount()).toBe(0);

    // A valid call still works on the same route…
    result = await addStop([{ machine_id: machine.id, drink_count_required: true }]);
    expect(result.error).toBeNull();
    expect(await stopCount()).toBe(1);
  } finally {
    await deleteRoute(route.id);
  }

  // …but not once the route is cancelled.
  const { data: cancelled, error: cancelledError } = await supabase
    .from('routes')
    .insert({ driver_id: QA_DRIVER_ID, warehouse_id: WAREHOUSE_ID, route_date: todayLocalIso(), status: 'cancelled', notes: `${noteTag}-cancelled` })
    .select('id')
    .single();
  if (cancelledError || !cancelled) throw new Error(`Unable to create cancelled route: ${cancelledError?.message}`);
  try {
    const { error } = await supabase.rpc('create_multi_machine_route_stop', {
      p_route_id: cancelled.id,
      p_client_id: fixture.clientId,
      p_machines: [{ machine_id: machine.id, drink_count_required: false }] as never,
    });
    expect(error?.message).toContain('Stops can only be added to draft or scheduled routes');
  } finally {
    await deleteRoute(cancelled.id);
    await deleteMultiMachineClient(fixture);
  }
});

test('WEB-RT-26: A driver can read machine assignments only for stops on their own routes', async () => {
  // RLS "Field staff can read assigned stop machines" — the mobile app reads stop_machines
  // directly to build the per-machine service flow, so a driver must see their own
  // assignments and nothing else.
  const fixture: MultiMachineClientFixture = await createMultiMachineClient({
    namePrefix: 'QA-MM-RT26',
    machineCount: 2,
  });
  const created: string[] = [];

  try {
    const own = await createRouteWithMultiMachineStop({
      driverId: QA_DRIVER_ID,
      warehouseId: WAREHOUSE_ID,
      fixture,
      drinkCountMachineIds: [fixture.machines[1].id],
      notes: `QA-RT-26-own-${Date.now()}`,
    });
    created.push(own.routeId);
    const foreign = await createRouteWithMultiMachineStop({
      driverId: OTHER_DRIVER_ID,
      warehouseId: WAREHOUSE_ID,
      fixture,
      notes: `QA-RT-26-other-${Date.now()}`,
    });
    created.push(foreign.routeId);

    const driver = await signedInClient(process.env.QA_DRIVER_EMAIL!, process.env.QA_DRIVER_PASSWORD!);
    const { data, error } = await driver
      .from('stop_machines')
      .select('stop_id, machine_id, sequence_number, drink_count_required')
      .in('stop_id', [own.stopId, foreign.stopId])
      .order('sequence_number');

    expect(error).toBeNull();
    expect(data?.every((row) => row.stop_id === own.stopId)).toBe(true);
    expect(data?.map((row) => [row.machine_id, row.drink_count_required])).toEqual([
      [fixture.machines[0].id, false],
      [fixture.machines[1].id, true],
    ]);
  } finally {
    for (const routeId of created) await deleteRoute(routeId);
    await deleteMultiMachineClient(fixture);
  }
});
