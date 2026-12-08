export type ServiceVisitStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "skipped";

export type MachineServiceOutcome =
  | "refilled"
  | "not_needed"
  | "unable_to_refill";

export type MachineServiceConfirmation = {
  outcome: MachineServiceOutcome;
  reason: string | null;
  confirmedAt: string;
};

export type MachineDrinkCount = {
  reading: number;
  archiveTotal: number;
  recordedAt: string;
};

export type MachineServicePhoto = {
  id: string;
  kind: "exterior" | "interior_hopper" | "completed_machine";
  stage: "before" | "after";
  storagePath: string;
  capturedAt: string;
  signedUrl: string | null;
};

export type ServiceVisitSignature = {
  id: string;
  signedAt: string;
  storagePath: string;
  signedUrl: string | null;
};

export type ServiceVisitListItem = {
  id: string;
  status: ServiceVisitStatus;

  arrivedAt: string | null;
  completedAt: string | null;
  signature: ServiceVisitSignature | null;

  client: {
    id: string;
    name: string;
  };

  /*
   * Machines serviced at this stop, in service order.
   *
   * INV-V3-05: a stop can cover several machines (stop_machines).
   * Stops created before that keep a single legacy stops.machine_id.
   * Empty when neither exists or RLS hides the machine rows.
   */
  machines: Array<{
    id: string;
    name: string | null;
    serialNumber: string | null;
    confirmation: MachineServiceConfirmation | null;
    drinkCount: MachineDrinkCount | null;
    photos: MachineServicePhoto[];
  }>;

  driver: {
    id: string;
    fullName: string;
  };
};
