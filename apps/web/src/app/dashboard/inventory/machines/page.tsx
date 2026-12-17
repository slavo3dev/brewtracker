import { redirect } from "next/navigation";

import { requireInventoryManager } from "@/lib/auth/require-inventory-manager";

import {
  getManagedMachines,
  getMachineDestinations,
  getMachineStatistics,
} from "@/lib/inventory/machines/machine.service";

import { parseMachineFilters } from "@/lib/inventory/machines/machine.validation";

import { MACHINES_PATH } from "@/lib/inventory/machines/machine.constants";

import { MachineManagement } from "./_components/machine-management";

type Props = {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
};

export default async function MachinesPage({
  searchParams,
}: Props) {
  const profile = await requireInventoryManager();

  const params = await searchParams;

  const filters = parseMachineFilters(params);

  const [result, destinations, statistics] =
    await Promise.all([
      getManagedMachines(filters),
      getMachineDestinations(),
      getMachineStatistics(),
    ]);

  if (result.page > result.totalPages) {
    const query = new URLSearchParams();

    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") {
        query.set(key, value);
      }
    }

    query.set("page", String(result.totalPages));

    redirect(`${MACHINES_PATH}?${query.toString()}`);
  }

  return (
    <main className="mx-auto max-w-screen-2xl px-6 py-10">
      <MachineManagement
        result={result}
        filters={filters}
        clients={destinations.clients}
        warehouses={destinations.warehouses}
        regions={destinations.regions}
        statistics={statistics}
        showRegionFilter={profile.role === "ceo"}
      />
    </main>
  );
}