import { supabase } from "../../lib/supabase";
import type { ServiceVisitTarget } from "./service-visit.types";

type ArrivalTargetInput = {
  stopId: string;
  routeId: string;
  clientId: string;
};

function isNetworkError(error: {
  message: string;
  code?: string;
}): boolean {
  const message = error.message.toLowerCase();

  return (
    !error.code &&
    (
      message.includes("network request failed") ||
      message.includes("failed to fetch") ||
      message.includes("networkerror") ||
      message.includes("network error") ||
      message.includes("fetch failed")
    )
  );
}

export async function loadCurrentArrivalTarget({
  stopId,
  routeId,
  clientId,
}: ArrivalTargetInput): Promise<ServiceVisitTarget | null> {
  const { data: stop, error: stopError } = await supabase
    .from("stops")
    .select("id, route_id, client_id")
    .eq("id", stopId)
    .eq("route_id", routeId)
    .eq("client_id", clientId)
    .maybeSingle();

  if (stopError) {
    if (isNetworkError(stopError)) {
      return null;
    }

    throw new Error(
      `Unable to verify the current service stop: ${stopError.message}`,
    );
  }

  if (!stop) {
    throw new Error(
      "The current service stop could not be verified.",
    );
  }

  const { data: client, error: clientError } = await supabase
    .from("clients")
    .select(
      "id, name, latitude, longitude, geofence_radius_meters",
    )
    .eq("id", stop.client_id)
    .maybeSingle();

  if (clientError) {
    if (isNetworkError(clientError)) {
      return null;
    }

    throw new Error(
      `Unable to load the current client location: ${clientError.message}`,
    );
  }

  if (!client) {
    throw new Error("The client location could not be found.");
  }

  const radius = client.geofence_radius_meters;

  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error("The client geofence radius is invalid.");
  }

  const latitude = client.latitude;
  const longitude = client.longitude;

  const hasValidCoordinates =
    latitude !== null &&
    longitude !== null &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180;

  if (
    !hasValidCoordinates &&
    !(latitude === null && longitude === null)
  ) {
    throw new Error("The client geofence coordinates are invalid.");
  }

  return {
    clientName: client.name,
    latitude,
    longitude,
    geofenceRadiusMeters: radius,
  };
}