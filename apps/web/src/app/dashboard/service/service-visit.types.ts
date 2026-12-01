export type ServiceVisitStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "skipped";

export type ServiceVisitListItem = {
  id: string;
  status: ServiceVisitStatus;

  arrivedAt: string | null;
  completedAt: string | null;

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
  }>;

  driver: {
    id: string;
    fullName: string;
  };
};
