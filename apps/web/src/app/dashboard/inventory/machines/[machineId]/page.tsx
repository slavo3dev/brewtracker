import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";

import {
  requireInventoryManager,
} from "@/lib/auth/require-inventory-manager";

import {
  MACHINES_PATH,
} from "@/lib/inventory/machines/machine.constants";

import {
  isUuid,
} from "@/lib/inventory/machines/machine.validation";

import {
  parseMachineDetailsParams,
} from "@/lib/inventory/machines/machine-details.validation";

import {
  getManagedMachineDetails,
  getMachineAssignmentHistory,
  getMachineLifecycleHistory,
  getMachineServiceHistory,
  getMachineMeterHistory,
} from "@/lib/inventory/machines/machine-details.service";

import {
  MachineDetails,
} from "./_components/machine-details";

import {
  MachineOverview,
} from "./_components/machine-overview";

import {
  MachineAssignmentHistory,
} from "./_components/machine-assignment-history";

import {
  MachineLifecycleHistory,
} from "./_components/machine-lifecycle-history";

import {
  MachineQrLabel,
} from "./_components/machine-qr-label";

import {
  MachineServiceHistory,
} from "./_components/machine-service-history";

import {
  MachineMeterHistory,
} from "./_components/machine-meter-history";

type Props = {
  params: Promise<{
    machineId: string;
  }>;

  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
};

export default async function MachineDetailsPage({
  params,
  searchParams,
}: Props) {
  await requireInventoryManager();

  const { machineId } = await params;

  if (!isUuid(machineId)) {
    notFound();
  }

  const { tab, page } = parseMachineDetailsParams(
    await searchParams,
  );

  const machine = await getManagedMachineDetails(
    machineId,
  );

  if (!machine) {
    notFound();
  }

  const basePath = `${MACHINES_PATH}/${machineId}`;

  let content: ReactNode;

  switch (tab) {
    case "assignment": {
      const result = await getMachineAssignmentHistory(
        machineId,
        page,
      );

      if (page > result.totalPages) {
        redirect(
          `${basePath}?tab=assignment&page=${result.totalPages}`,
        );
      }

      content = (
        <MachineAssignmentHistory
          machineId={machineId}
          result={result}
        />
      );

      break;
    }

    case "lifecycle": {
      const result = await getMachineLifecycleHistory(
        machineId,
        page,
      );

      if (page > result.totalPages) {
        redirect(
          `${basePath}?tab=lifecycle&page=${result.totalPages}`,
        );
      }

      content = (
        <MachineLifecycleHistory
          machineId={machineId}
          result={result}
        />
      );

      break;
    }

    case "qr": {
      content = (
        <MachineQrLabel machine={machine} />
      );

      break;
    }

    case "service": {
      const result = await getMachineServiceHistory(
        machineId,
        page,
      );

      if (page > result.totalPages) {
        redirect(
          `${basePath}?tab=service&page=${result.totalPages}`,
        );
      }

      content = (
        <MachineServiceHistory
          machineId={machineId}
          result={result}
        />
      );

      break;
    }

    case "meter": {
      const result = await getMachineMeterHistory(
        machineId,
        page,
      );

      if (page > result.totalPages) {
        redirect(
          `${basePath}?tab=meter&page=${result.totalPages}`,
        );
      }

      content = (
        <MachineMeterHistory
          machineId={machineId}
          result={result}
        />
      );

      break;
    }

    case "overview":
    default:
      content = <MachineOverview machine={machine} />;
  }

  return (
    <main className="mx-auto max-w-screen-2xl px-6 py-10">
      <MachineDetails machine={machine} tab={tab}>
        {content}
      </MachineDetails>
    </main>
  );
}