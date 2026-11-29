import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MultiMachineServiceVisit } from "./multi-machine-visit.types";
import { validateRestoredMultiMachineVisit } from "./state/multi-machine-visit.validation";
import { hasUnsyncedMachinePhotos } from "./state/multi-machine-photo-sync";

const STORAGE_KEY_PREFIX = "brewtracker:service-visit:v2";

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

function getStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}:${userId}`;
}

export function recoverInterruptedPhotoUploads(
  visit: MultiMachineServiceVisit,
): MultiMachineServiceVisit {
  let changed = false;

  const machines = visit.machines.map((machine) => {
    const beforePhotos = machine.beforePhotos.map((photo) => {
      if (photo.uploadStatus !== "uploading") {
        return photo;
      }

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

    if (recoveredAfterPhoto !== afterPhoto) {
      changed = true;
    }

    return {
      ...machine,
      beforePhotos,
      afterService: {
        ...machine.afterService,
        afterPhoto: recoveredAfterPhoto,
      },
    };
  });

  if (!changed) {
    return visit;
  }

  return {
    ...visit,
    machines,
  };
}

export async function saveMultiMachineServiceVisit(
  visit: MultiMachineServiceVisit,
): Promise<void> {
  const validatedVisit = validateRestoredMultiMachineVisit(visit, visit.userId);

  if (!validatedVisit) {
    throw new Error(
      "Service visit contains invalid data. Local data was preserved.",
    );
  }

  await enqueueStorage(visit.userId, async () => {
    const key = getStorageKey(visit.userId);
    const stored = await AsyncStorage.getItem(key);

    if (stored !== null) {
      let parsed: unknown;

      try {
        parsed = JSON.parse(stored);
      } catch {
        throw new Error(
          "Unable to read the saved service visit. Local data was preserved.",
        );
      }

      const existing = validateRestoredMultiMachineVisit(parsed, visit.userId);

      if (!existing) {
        throw new Error(
          "Saved service visit is invalid. Local data was preserved.",
        );
      }

      if (existing.id !== visit.id) {
        const unfinished =
          existing.status === "in_progress" ||
          (existing.status === "completed" &&
            (existing.summary?.syncStatus !== "synced" ||
              hasUnsyncedMachinePhotos(existing)));

        if (unfinished) {
          throw new Error(
            "An unfinished service visit is already saved. Restore or synchronize it before starting another.",
          );
        }
      }
    }

    await AsyncStorage.setItem(key, JSON.stringify(visit));
  });
}

export async function loadMultiMachineServiceVisit(
  userId: string,
): Promise<MultiMachineServiceVisit | null> {
  return enqueueStorage(userId, async () => {
    const stored = await AsyncStorage.getItem(getStorageKey(userId));

    if (stored === null) {
      return null;
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(stored);
    } catch {
      throw new Error(
        "Unable to read the saved service visit. Local data was preserved.",
      );
    }

    const visit = validateRestoredMultiMachineVisit(parsed, userId);

    if (!visit) {
      throw new Error(
        "Saved service visit is invalid. Local data was preserved.",
      );
    }

    return visit;
  });
}

export async function removeMultiMachineServiceVisit(
  userId: string,
  expectedVisitId: string,
): Promise<void> {
  await enqueueStorage(userId, async () => {
    const key = getStorageKey(userId);
    const stored = await AsyncStorage.getItem(key);

    if (stored === null) {
      return;
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(stored);
    } catch {
      throw new Error(
        "Unable to read the saved service visit. Local data was preserved.",
      );
    }

    const existing = validateRestoredMultiMachineVisit(parsed, userId);

    if (!existing) {
      throw new Error(
        "Saved service visit is invalid. Local data was preserved.",
      );
    }

    if (existing.id !== expectedVisitId) {
      throw new Error(
        "The saved unified visit changed. Local data was preserved.",
      );
    }

    if (
      existing.status === "in_progress" ||
      (existing.status === "completed" &&
        (existing.summary.syncStatus !== "synced" ||
          hasUnsyncedMachinePhotos(existing)))
    ) {
      throw new Error(
        "The saved service visit is unfinished. Local data was preserved.",
      );
    }

    if (existing.status !== "completed" && existing.status !== "cancelled") {
      throw new Error(
        "The saved service visit cannot be removed in its current state.",
      );
    }

    await AsyncStorage.removeItem(key);
  });
}
