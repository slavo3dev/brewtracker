import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  TodayRoute,
  TodayRouteSnapshot,
  TodayRouteStop,
} from "./route.types";

const ROUTE_CACHE_PREFIX = "@brewtracker/today-route";

function createCacheKey(userId: string, routeDate: string): string {
  return `${ROUTE_CACHE_PREFIX}:${userId}:${routeDate}`;
}

function normalizeCachedStop(stop: TodayRouteStop): TodayRouteStop {
  if (Array.isArray(stop.machines)) {
    return stop;
  }

  return {
    ...stop,
    machines:
      stop.machineId && stop.machine
        ? [
            {
              machineId: stop.machineId,
              sequenceNumber: 1,
              drinkCountRequired: stop.drinkCountRequired,
              machine: stop.machine,
            },
          ]
        : [],
  };
}

export async function saveTodayRouteSnapshot(
  snapshot: TodayRouteSnapshot,
): Promise<void> {
  const key = createCacheKey(snapshot.userId, snapshot.routeDate);

  await AsyncStorage.setItem(key, JSON.stringify(snapshot));
}

export async function readTodayRouteSnapshot(
  userId: string,
  routeDate: string,
): Promise<TodayRouteSnapshot | null> {
  const key = createCacheKey(userId, routeDate);
  const storedValue = await AsyncStorage.getItem(key);

  if (!storedValue) {
    return null;
  }

  try {
    const parsedValue = JSON.parse(
      storedValue,
    ) as Partial<TodayRouteSnapshot> & {
      route?: TodayRoute | null;
    };

    if (parsedValue.userId !== userId || parsedValue.routeDate !== routeDate) {
      await AsyncStorage.removeItem(key);
      return null;
    }

    const routes = Array.isArray(parsedValue.routes)
      ? parsedValue.routes
      : parsedValue.route
        ? [parsedValue.route]
        : [];

    if (typeof parsedValue.syncedAt !== "string") {
      throw new Error("Invalid route cache timestamp.");
    }

    return {
      userId,
      routeDate,
      syncedAt: parsedValue.syncedAt,
      routes: routes.map((route) => ({
        ...route,
        stops: route.stops.map(normalizeCachedStop),
      })),
    };
  } catch {
    await AsyncStorage.removeItem(key);
    return null;
  }
}

export async function clearTodayRouteSnapshot(
  userId: string,
  routeDate: string,
): Promise<void> {
  const key = createCacheKey(userId, routeDate);

  await AsyncStorage.removeItem(key);
}
