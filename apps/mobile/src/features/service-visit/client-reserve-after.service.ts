import { supabase } from "../../lib/supabase";

type SaveClientReserveAfterServiceInput = {
  sourceVisitId: string;
  clientId: string;
  stopId: string;
  machineId: string | null;
  calculatedAt: string;
};

export async function saveClientReserveAfterService({
  sourceVisitId,
  clientId,
  stopId,
  machineId,
  calculatedAt,
}: SaveClientReserveAfterServiceInput): Promise<string> {
  const { data, error } = await supabase.rpc(
    "save_client_reserve_after_service",
    {
      p_source_visit_id: sourceVisitId,
      p_client_id: clientId,
      p_stop_id: stopId,
      // PostgreSQL accepts NULL for multi-machine stops.
      // Supabase's generated RPC type does not represent this nullable argument.
      p_machine_id: machineId as string,
      p_calculated_at: calculatedAt,
    },
  );

  if (error) {
    throw new Error(error.message);
  }

  if (typeof data !== "string" || !data.trim()) {
    throw new Error(
      "Client reserve after-service calculation did not return a snapshot ID.",
    );
  }

  return data;
}
