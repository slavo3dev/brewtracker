import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MultiMachineServiceVisit } from "./multi-machine-visit.types";
import { validateRestoredMultiMachineVisit } from "./state/multi-machine-visit.validation";
import { hasUnsyncedMachinePhotos } from "./state/multi-machine-photo-sync";

const STORAGE_KEY_PREFIX = "brewtracker:service-visits:v3";

const storageQueues = new Map<string, Promise<void>>();

function enqueueStorage<T>(
  userId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = storageQueues.get(userId) ?? Promise.resolve();
  const result = previous.then(operation);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );

  storageQueues.set(userId, tail);
  void tail.then(() => {
    if (storageQueues.get(userId) === tail) {
      storageQueues.delete(userId);
    }
  });

  return result;
}

function indexKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}:${userId}:index`;
}

function visitKeyPrefix(userId: string): string {
  return `${STORAGE_KEY_PREFIX}:${userId}:visit:`;
}

function visitKey(userId: string, visitId: string): string {
  return `${visitKeyPrefix(userId)}${encodeURIComponent(visitId)}`;
}

function parseVisit(raw: string, userId: string): MultiMachineServiceVisit {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Unable to read a saved service visit. Local data was preserved.");
  }

  const visit = validateRestoredMultiMachineVisit(parsed, userId);
  if (!visit) {
    throw new Error("A saved service visit is invalid. Local data was preserved.");
  }
  return visit;
}

function isProtectedVisit(visit: MultiMachineServiceVisit): boolean {
  return (
    visit.status === "in_progress" ||
    (visit.status === "completed" &&
      (visit.summary.syncStatus !== "synced" ||
        hasUnsyncedMachinePhotos(visit)))
  );
}

async function readIndex(userId: string): Promise<string[]> {
  const raw = await AsyncStorage.getItem(indexKey(userId));
  if (raw === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Saved visit index is unreadable. Local data was preserved.");
  }

  if (
    !Array.isArray(parsed) ||
    !parsed.every((id) => typeof id === "string" && id.trim().length > 0)
  ) {
    throw new Error("Saved visit index is invalid. Local data was preserved.");
  }
  return [...new Set(parsed as string[])];
}

async function writeIndex(userId: string, ids: string[]): Promise<void> {
  await AsyncStorage.setItem(indexKey(userId), JSON.stringify([...new Set(ids)]));
}

async function readVisitById(
  userId: string,
  visitId: string,
): Promise<MultiMachineServiceVisit | null> {
  const raw = await AsyncStorage.getItem(visitKey(userId, visitId));
  if (raw === null) return null;
  const visit = parseVisit(raw, userId);
  if (visit.id !== visitId) {
    throw new Error("Saved visit identity mismatch. Local data was preserved.");
  }
  return visit;
}

// Must be called inside enqueueStorage; never enqueue recursively.
async function prepareStorage(userId: string): Promise<MultiMachineServiceVisit[]> {
  const ids = await readIndex(userId);
  const allKeys = await AsyncStorage.getAllKeys();
  const prefix = visitKeyPrefix(userId);
  const recordKeys = allKeys.filter((key) => key.startsWith(prefix));
  const visits = new Map<string, MultiMachineServiceVisit>();

  for (const key of recordKeys) {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) continue;
    const visit = parseVisit(raw, userId);
    if (visitKey(userId, visit.id) !== key) {
      throw new Error("Saved visit key mismatch. Local data was preserved.");
    }
    visits.set(visit.id, visit);
  }

  // An index entry without its record may indicate an interrupted write or
  // external data loss. Do not silently forget it.
  for (const id of ids) {
    if (!visits.has(id)) {
      throw new Error("A saved visit is missing. Local data was preserved.");
    }
  }

  const nextIds = [...new Set([...ids, ...visits.keys()])];
  if (nextIds.length !== ids.length || nextIds.some((id, i) => id !== ids[i])) {
    await writeIndex(userId, nextIds);
  }

  return nextIds.map((id) => visits.get(id)!);
}

export function recoverInterruptedPhotoUploads(
  visit: MultiMachineServiceVisit,
): MultiMachineServiceVisit {
  let changed = false;

  const machines = visit.machines.map((machine) => {
    const beforePhotos = machine.beforePhotos.map((photo) => {
      if (photo.uploadStatus !== "uploading") return photo;
      changed = true;
      return {
        ...photo,
        uploadStatus: "failed" as const,
        uploadAttemptId: null,
        uploadError: "Photo upload was interrupted. Reconnect and retry.",
      };
    });

    const afterPhoto = machine.afterService.afterPhoto;
    const recoveredAfterPhoto =
      afterPhoto?.uploadStatus === "uploading"
        ? {
            ...afterPhoto,
            uploadStatus: "failed" as const,
            uploadAttemptId: null,
            uploadError: "Photo upload was interrupted. Reconnect and retry.",
          }
        : afterPhoto;

    if (recoveredAfterPhoto !== afterPhoto) changed = true;
    return {
      ...machine,
      beforePhotos,
      afterService: {
        ...machine.afterService,
        afterPhoto: recoveredAfterPhoto,
      },
    };
  });

  return changed ? { ...visit, machines } : visit;
}

export async function listMultiMachineServiceVisits(
  userId: string,
): Promise<MultiMachineServiceVisit[]> {
  return enqueueStorage(userId, () => prepareStorage(userId));
}

export async function loadMultiMachineServiceVisitForStop(
  userId: string,
  stopId: string,
): Promise<MultiMachineServiceVisit | null> {
  return enqueueStorage(userId, async () => {
    const visits = await prepareStorage(userId);
    const matching = visits.filter((visit) => visit.stopId === stopId);
    const protectedVisits = matching.filter(isProtectedVisit);
    if (protectedVisits.length > 1) {
      throw new Error("Multiple unfinished visits exist for this stop. Local data was preserved.");
    }
    return protectedVisits[0] ?? matching.at(-1) ?? null;
  });
}

export async function saveMultiMachineServiceVisit(
  visit: MultiMachineServiceVisit,
): Promise<void> {
  const validated = validateRestoredMultiMachineVisit(visit, visit.userId);
  if (!validated) {
    throw new Error("Service visit contains invalid data. Local data was preserved.");
  }

  await enqueueStorage(visit.userId, async () => {
    const visits = await prepareStorage(visit.userId);
    const existing = visits.find((item) => item.id === visit.id);

    if (existing && (existing.stopId !== visit.stopId || existing.routeId !== visit.routeId)) {
      throw new Error("Saved visit identity changed. Local data was preserved.");
    }

    if (
      isProtectedVisit(visit) &&
      visits.some(
        (item) =>
          item.id !== visit.id &&
          item.stopId === visit.stopId &&
          isProtectedVisit(item),
      )
    ) {
      throw new Error(
        "An unfinished visit already exists for this stop. Resume it instead.",
      );
    }

    await AsyncStorage.setItem(visitKey(visit.userId, visit.id), JSON.stringify(visit));
    if (!existing) {
      const ids = visits.map((item) => item.id);
      await writeIndex(visit.userId, [...ids, visit.id]);
    }
  });
}

export async function removeMultiMachineServiceVisit(
  userId: string,
  expectedVisitId: string,
): Promise<void> {
  await enqueueStorage(userId, async () => {
    const visits = await prepareStorage(userId);
    const existing = visits.find((visit) => visit.id === expectedVisitId);
    if (!existing) return;

    if (isProtectedVisit(existing)) {
      throw new Error("The saved service visit is unfinished. Local data was preserved.");
    }
    if (existing.status !== "completed" && existing.status !== "cancelled") {
      throw new Error("The saved service visit cannot be removed in its current state.");
    }

    // Remove the index entry first. If interrupted, reconciliation can
    // safely recover the remaining record instead of reporting data loss.
    await writeIndex(
      userId,
      visits.filter((visit) => visit.id !== expectedVisitId).map((visit) => visit.id),
    );
    await AsyncStorage.removeItem(visitKey(userId, expectedVisitId));
  });
}
