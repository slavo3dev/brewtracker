import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAuth } from "../auth/AuthProvider";
import type {
  MultiMachineServiceVisit,
  StartUnifiedServiceVisitInput,
} from "./multi-machine-visit.types";
import { createMultiMachineVisit } from "./state/multi-machine-visit.factory";
import { advanceMultiMachineVisitStep } from "./state/multi-machine-visit.workflow";
import { advanceActiveMachine } from "./state/multi-machine-visit.transitions";
import {
  listMultiMachineServiceVisits,
  loadMultiMachineServiceVisitForStop,
  saveMultiMachineServiceVisit,
  removeMultiMachineServiceVisit,
  recoverInterruptedPhotoUploads,
} from "./multi-machine-visit.storage";
import { useUnifiedBeforePhotosStep } from "../../hooks/useUnifiedBeforePhotosStep";
import { useUnifiedInventoryAuditStep } from "../../hooks/useUnifiedInventoryAuditStep";
import { useUnifiedDrinkCountStep } from "../../hooks/useUnifiedDrinkCountStep";
import { useUnifiedRestockStep } from "../../hooks/useUnifiedRestockStep";
import { useUnifiedReserveAfterStep } from "../../hooks/useUnifiedReserveAfterStep";
import { useVisitMutation } from "../../hooks/useVisitMutation";
import { useClientConfirmation } from "../../hooks/useClientConfirmation";
import { useUnifiedSummaryStep } from "../../hooks/useUnifiedSummaryStep";
import { useUnifiedMachineRefillStep } from "../../hooks/useUnifiedMachineRefillStep";
import { useUnifiedAfterServiceStep } from "../../hooks/useUnifiedAfterServiceStep";
import { hasUnsyncedMachinePhotos } from "./state/multi-machine-photo-sync";
import { markServiceStopArrived } from "./service-visit-stop.service";
import { assertStopCanStartService } from "../routes/route.service";
import {
  claimBeforePhotoUpload,
  claimAfterPhotoUpload,
} from "./state/multi-machine-photo-claim";
import type {
  BeforePhotoKind,
  CompleteArrivalInput,
  CompleteMachineScanInput,
  SaveSignatureInput,
  UpdateMediaUploadInput,
} from "./service-visit.types";
import {
  syncMultiMachinePhotos,
  type MachinePhotoSyncResult,
} from "./multi-machine-photo-sync.service";

import { distanceMeters as calculateDistanceMeters } from "@brewtracker/types";
import { loadCurrentArrivalTarget } from "./arrival-target.service";

type ServiceVisitContextValue = {
  unifiedVisit: MultiMachineServiceVisit | null;
  savedVisits: MultiMachineServiceVisit[];
  activateVisitForStop: (
    stopId: string,
  ) => Promise<MultiMachineServiceVisit | null>;
  unifiedBeforePhotos: ReturnType<typeof useUnifiedBeforePhotosStep>;
  claimUnifiedBeforePhotoUpload: (
    machineId: string,
    kind: BeforePhotoKind,
    localUri: string,
  ) => Promise<MultiMachineServiceVisit>;
  claimUnifiedAfterPhotoUpload: (
    machineId: string,
    localUri: string,
  ) => Promise<MultiMachineServiceVisit>;
  unifiedInventoryAudit: ReturnType<typeof useUnifiedInventoryAuditStep>;
  unifiedDrinkCount: ReturnType<typeof useUnifiedDrinkCountStep>;
  unifiedMachineRefill: ReturnType<typeof useUnifiedMachineRefillStep>;
  unifiedRestock: ReturnType<typeof useUnifiedRestockStep>;
  unifiedReserveAfter: ReturnType<typeof useUnifiedReserveAfterStep>;
  unifiedAfterService: ReturnType<typeof useUnifiedAfterServiceStep>;
  completeUnifiedSummary: () => Promise<MultiMachineServiceVisit>;
  retryUnifiedSummarySync: () => Promise<MultiMachineServiceVisit>;
  saveUnifiedSignature: (
    input: SaveSignatureInput,
  ) => Promise<MultiMachineServiceVisit>;
  updateUnifiedSignatureUpload: (
    localUri: string,
    input: UpdateMediaUploadInput,
  ) => Promise<MultiMachineServiceVisit>;
  removeUnifiedSignature: () => Promise<MultiMachineServiceVisit>;
  retryUnifiedPhotoSync: () => Promise<MachinePhotoSyncResult>;
  runProtectedPhotoOperation: (operation: () => Promise<void>) => Promise<void>;
  advanceUnifiedVisit: () => Promise<MultiMachineServiceVisit>;
  refreshUnifiedArrivalTarget: (
    expectedVisitId: string,
  ) => Promise<"network" | "cache">;
  completeUnifiedArrival: (
    input: CompleteArrivalInput,
  ) => Promise<MultiMachineServiceVisit>;
  retryUnifiedArrivalSync: () => Promise<MultiMachineServiceVisit>;
  completeUnifiedMachineScan: (
    input: CompleteMachineScanInput,
  ) => Promise<MultiMachineServiceVisit>;
  restoringVisit: boolean;
  errorMessage: string | null;
  restoreErrorMessage: string | null;
  startUnifiedVisit: (
    input: StartUnifiedServiceVisitInput,
  ) => Promise<MultiMachineServiceVisit>;
  clearCompletedUnifiedVisit: () => Promise<void>;
  retryRestore: () => Promise<void>;
  clearLocalVisit: () => Promise<void>;
  isVisitForStop: (stopId: string) => boolean;
};

const ServiceVisitContext = createContext<ServiceVisitContextValue | null>(
  null,
);

function getUnifiedServiceVisitId(visit: MultiMachineServiceVisit): string {
  return visit.id;
}

function getUnifiedServiceVisitUserId(visit: MultiMachineServiceVisit): string {
  return visit.userId;
}

export function ServiceVisitProvider({ children }: PropsWithChildren) {
  const {
    session,
    status: authStatus,
    authGeneration,
    getAuthGeneration,
  } = useAuth();

  const [unifiedVisit, setUnifiedVisit] =
    useState<MultiMachineServiceVisit | null>(null);

  const [savedVisits, setSavedVisits] = useState<MultiMachineServiceVisit[]>(
    [],
  );

  const restoreRequestRef = useRef(0);

  const restoreInProgressRef = useRef(false);
  const pendingRestoreCountRef = useRef(0);

  const unifiedStartInProgressRef = useRef(false);
  const photoSyncInProgressRef = useRef(false);
  const arrivalSyncInProgressRef = useRef(false);
  const pendingVisitOperationsRef = useRef(0);

  const [restoringVisit, setRestoringVisit] = useState(true);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [restoreErrorMessage, setRestoreErrorMessage] = useState<string | null>(
    null,
  );

  const userId = session?.user.id ?? null;

  /*
   * Shared helper passed into hooks which only
   * need to clear an existing provider error.
   */
  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const {
    commitVisitMutation: commitUnifiedVisitMutation,
    runVisitLifecycle: runUnifiedVisitLifecycle,
    readCurrentVisit: readCurrentUnifiedVisit,
  } = useVisitMutation({
    activeVisit: unifiedVisit,
    setActiveVisit: setUnifiedVisit,
    persistVisit: saveMultiMachineServiceVisit,
    getVisitId: getUnifiedServiceVisitId,
    getVisitUserId: getUnifiedServiceVisitUserId,
    authenticatedUserId: authStatus === "authenticated" ? userId : null,
    authGeneration,
    getAuthGeneration,
  });

  const runProtectedVisitOperation = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      pendingVisitOperationsRef.current += 1;

      try {
        return await operation();
      } finally {
        pendingVisitOperationsRef.current -= 1;
      }
    },
    [],
  );

  const runProtectedPhotoOperation = useCallback(
    (operation: () => Promise<void>): Promise<void> =>
      runProtectedVisitOperation(operation),
    [runProtectedVisitOperation],
  );

  const refreshSavedVisits = useCallback(async () => {
    if (authStatus !== "authenticated" || !userId) {
      setSavedVisits([]);
      return [];
    }

    const generation = getAuthGeneration();

    const visits = await listMultiMachineServiceVisits(userId);

    if (getAuthGeneration() !== generation) {
      throw new Error("Authentication changed while loading saved visits.");
    }

    setSavedVisits(visits);

    return visits;
  }, [authStatus, userId, getAuthGeneration]);

  const findSavedVisitForStop = useCallback(
    async (stopId: string): Promise<MultiMachineServiceVisit | null> => {
      if (authStatus !== "authenticated" || !userId) {
        throw new Error("You must be signed in.");
      }

      return loadMultiMachineServiceVisitForStop(userId, stopId);
    },
    [authStatus, userId],
  );

  const activateVisitForStop = useCallback(
    async (stopId: string): Promise<MultiMachineServiceVisit | null> => {
      if (authStatus !== "authenticated" || !userId) {
        throw new Error("You must be signed in.");
      }

      if (restoreInProgressRef.current) {
        throw new Error("Wait for visit restoration to finish.");
      }

      if (unifiedStartInProgressRef.current) {
        throw new Error("Wait for the service visit to finish starting.");
      }

      if (photoSyncInProgressRef.current) {
        throw new Error(
          "Wait for photo synchronization to finish before switching visits.",
        );
      }

      if (arrivalSyncInProgressRef.current) {
        throw new Error(
          "Wait for arrival synchronization before switching stops.",
        );
      }

      if (pendingVisitOperationsRef.current > 0) {
        throw new Error(
          "Wait for the current service operation to finish before switching stops.",
        );
      }

      const generation = getAuthGeneration();

      const activatedVisit = await runUnifiedVisitLifecycle(
        async (currentVisit) => {
          if (photoSyncInProgressRef.current) {
            throw new Error("Photo synchronization is still running.");
          }

          if (arrivalSyncInProgressRef.current) {
            throw new Error(
              "Wait for arrival synchronization before switching stops.",
            );
          }

          if (pendingVisitOperationsRef.current > 0) {
            throw new Error(
              "Wait for the current service operation to finish before switching stops.",
            );
          }

          if (
            currentVisit?.stopId === stopId &&
            (currentVisit.status === "in_progress" ||
              (currentVisit.status === "completed" &&
                (currentVisit.summary.syncStatus !== "synced" ||
                  hasUnsyncedMachinePhotos(currentVisit))))
          ) {
            return currentVisit;
          }

          const storedVisit = await loadMultiMachineServiceVisitForStop(
            userId,
            stopId,
          );

          if (getAuthGeneration() !== generation) {
            throw new Error("Authentication changed during visit switching.");
          }

          if (!storedVisit) {
            return null;
          }

          const recoveredVisit = recoverInterruptedPhotoUploads(storedVisit);

          if (recoveredVisit !== storedVisit) {
            await saveMultiMachineServiceVisit(recoveredVisit);
          }

          if (getAuthGeneration() !== generation) {
            throw new Error("Authentication changed during visit switching.");
          }

          return recoveredVisit;
        },
      );

      await refreshSavedVisits();

      setErrorMessage(null);

      return activatedVisit;
    },
    [
      authStatus,
      userId,
      getAuthGeneration,
      runUnifiedVisitLifecycle,
      refreshSavedVisits,
    ],
  );

  const claimUnifiedBeforePhotoUpload = useCallback(
    (
      machineId: string,
      kind: BeforePhotoKind,
      localUri: string,
    ): Promise<MultiMachineServiceVisit> =>
      commitUnifiedVisitMutation((visit) =>
        claimBeforePhotoUpload(visit, machineId, kind, localUri),
      ),
    [commitUnifiedVisitMutation],
  );

  const claimUnifiedAfterPhotoUpload = useCallback(
    (machineId: string, localUri: string): Promise<MultiMachineServiceVisit> =>
      commitUnifiedVisitMutation((visit) =>
        claimAfterPhotoUpload(visit, machineId, localUri),
      ),
    [commitUnifiedVisitMutation],
  );

  const advanceUnifiedVisit = useCallback(
    (): Promise<MultiMachineServiceVisit> =>
      commitUnifiedVisitMutation((visit) =>
        visit.currentStep === "machine_service"
          ? advanceActiveMachine(visit)
          : advanceMultiMachineVisitStep(visit),
      ),
    [commitUnifiedVisitMutation],
  );

  const refreshUnifiedArrivalTarget = useCallback(
    async (
      expectedVisitId: string,
    ): Promise<"network" | "cache"> => {
      let usedCachedTarget = false;

      await commitUnifiedVisitMutation(async (visit) => {
        if (visit.id !== expectedVisitId) {
          throw new Error(
            "The active service visit has changed.",
          );
        }

        if (
          visit.status !== "in_progress" ||
          visit.currentStep !== "arrival" ||
          visit.arrivalVerification !== null
        ) {
          throw new Error(
            "This service visit is no longer awaiting arrival verification.",
          );
        }

        const target = await loadCurrentArrivalTarget({
          stopId: visit.stopId,
          routeId: visit.routeId,
          clientId: visit.clientId,
        });

        if (!target) {
          usedCachedTarget = true;
          return visit;
        }

        return {
          ...visit,
          target,
          updatedAt: new Date().toISOString(),
        };
      });

      return usedCachedTarget ? "cache" : "network";
    },
    [commitUnifiedVisitMutation],
  );

  const completeUnifiedArrival = useCallback(
    async (input: CompleteArrivalInput): Promise<MultiMachineServiceVisit> => {
      if (arrivalSyncInProgressRef.current) {
        throw new Error("Arrival synchronization is already running.");
      }

      arrivalSyncInProgressRef.current = true;

      try {
        const savedVisit = await commitUnifiedVisitMutation((visit) => {
          if (visit.id !== input.visitId) {
            throw new Error(
              "The active service visit has changed. Reopen the current stop.",
            );
          }
          if (
            visit.status !== "in_progress" ||
            visit.currentStep !== "arrival"
          ) {
            throw new Error("Arrival is not the current visit step.");
          }

          if (visit.arrivalVerification) {
            throw new Error(
              "Arrival is already verified. Retry synchronization instead.",
            );
          }

          const expectedRadius = visit.target.geofenceRadiusMeters;

          if (!Number.isFinite(expectedRadius) || expectedRadius <= 0) {
            throw new Error("The client geofence radius is invalid.");
          }

          const expectedTarget =
            visit.target.latitude !== null &&
            visit.target.longitude !== null
              ? {
                  latitude: visit.target.latitude,
                  longitude: visit.target.longitude,
                }
              : null;

          if (
            input.targetPosition?.latitude !== expectedTarget?.latitude ||
            input.targetPosition?.longitude !== expectedTarget?.longitude ||
            input.geofenceRadiusMeters !== expectedRadius
          ) {
            throw new Error(
              "The client location has changed. Refresh the location and try again.",
            );
          }

          let verifiedDistance: number | null = null;

          if (input.driverPosition) {
            const { latitude, longitude } = input.driverPosition;

            if (
              !Number.isFinite(latitude) ||
              !Number.isFinite(longitude) ||
              latitude < -90 ||
              latitude > 90 ||
              longitude < -180 ||
              longitude > 180
            ) {
              throw new Error("The driver GPS coordinates are invalid.");
            }

            if (expectedTarget) {
              verifiedDistance = calculateDistanceMeters(
                input.driverPosition,
                expectedTarget,
              );

              if (
                !Number.isFinite(verifiedDistance) ||
                verifiedDistance < 0
              ) {
                throw new Error(
                  "The distance from the client could not be calculated.",
                );
              }
            }
          }

          if (input.method === "geofence") {
            if (
              !input.driverPosition ||
              !expectedTarget ||
              verifiedDistance === null
            ) {
              throw new Error(
                "A valid GPS position is required to confirm arrival.",
              );
            }

            if (verifiedDistance > expectedRadius) {
              throw new Error("You are outside the client geofence.");
            }
          } else if (input.method !== "manual_override") {
            throw new Error("Invalid arrival verification method.");
          }

          const overrideReason = input.overrideReason?.trim() ?? "";

          if (
            input.method === "manual_override" &&
            overrideReason.length < 10
          ) {
            throw new Error(
              "Enter a clear override reason of at least 10 characters.",
            );
          }

          const now = new Date().toISOString();

          return {
            ...visit,
            arrivalVerification: {
              method: input.method,
              driverPosition: input.driverPosition,
              targetPosition: expectedTarget,
              distanceMeters: verifiedDistance,
              geofenceRadiusMeters: expectedRadius,
              overrideReason:
                input.method === "manual_override" ? overrideReason : null,
              verifiedAt: now,
            },
            arrivalSyncStatus: "pending_sync" as const,
            updatedAt: now,
          };
        });

        try {
          await markServiceStopArrived(
            savedVisit.stopId,
            savedVisit.arrivalVerification!.verifiedAt,
          );
        } catch (error) {
          console.warn("Unified arrival sync pending:", error);
          return savedVisit;
        }

        return commitUnifiedVisitMutation((visit) => {
          if (
            visit.id !== savedVisit.id ||
            visit.currentStep !== "arrival" ||
            visit.arrivalVerification?.verifiedAt !==
              savedVisit.arrivalVerification?.verifiedAt
          ) {
            throw new Error("Arrival changed during synchronization.");
          }

          return advanceMultiMachineVisitStep({
            ...visit,
            arrivalSyncStatus: "synced",
          });
        });
      } finally {
        arrivalSyncInProgressRef.current = false;
      }
    },
    [commitUnifiedVisitMutation],
  );

  const retryUnifiedArrivalSync =
    useCallback(async (): Promise<MultiMachineServiceVisit> => {
      if (arrivalSyncInProgressRef.current) {
        throw new Error("Arrival synchronization is already running.");
      }

      arrivalSyncInProgressRef.current = true;

      try {
        const savedVisit = await commitUnifiedVisitMutation((visit) => {
          if (
            visit.status !== "in_progress" ||
            visit.currentStep !== "arrival" ||
            !visit.arrivalVerification
          ) {
            throw new Error(
              "There is no verified arrival awaiting synchronization.",
            );
          }

          return visit;
        });

        if (savedVisit.arrivalSyncStatus !== "synced") {
          await markServiceStopArrived(
            savedVisit.stopId,
            savedVisit.arrivalVerification!.verifiedAt,
          );
        }

        return commitUnifiedVisitMutation((visit) => {
          if (
            visit.id !== savedVisit.id ||
            visit.currentStep !== "arrival" ||
            visit.arrivalVerification?.verifiedAt !==
              savedVisit.arrivalVerification?.verifiedAt
          ) {
            throw new Error("Arrival changed during synchronization.");
          }

          return advanceMultiMachineVisitStep({
            ...visit,
            arrivalSyncStatus: "synced",
          });
        });
      } finally {
        arrivalSyncInProgressRef.current = false;
      }
    }, [commitUnifiedVisitMutation]);

  const completeUnifiedMachineScan = useCallback(
    (input: CompleteMachineScanInput): Promise<MultiMachineServiceVisit> =>
      commitUnifiedVisitMutation((visit) => {
        if (
          visit.status !== "in_progress" ||
          visit.currentStep !== "machine_service"
        ) {
          throw new Error("The visit is not servicing a machine.");
        }

        const index = visit.activeMachineIndex;
        const machine = visit.machines[index];

        if (!machine || machine.currentStep !== "machine_scan") {
          throw new Error("Machine scanning is not the current step.");
        }

        const scannedValue = input.scannedValue.trim();
        const expectedQrCode = machine.machineTarget.qrCode.trim();

        if (!scannedValue || !expectedQrCode) {
          throw new Error("A valid machine QR code is required.");
        }

        if (scannedValue !== expectedQrCode) {
          throw new Error("This QR code belongs to a different machine.");
        }

        const now = new Date().toISOString();

        const machines = visit.machines.map((item, itemIndex) =>
          itemIndex === index
            ? {
                ...item,
                machineScanVerification: {
                  scannedValue,
                  expectedQrCode,
                  machineId: item.machineId,
                  verifiedAt: now,
                },
              }
            : item,
        );

        return advanceActiveMachine(
          {
            ...visit,
            machines,
            updatedAt: now,
          },
          now,
        );
      }),
    [commitUnifiedVisitMutation],
  );

  const unifiedBeforePhotos = useUnifiedBeforePhotosStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const unifiedInventoryAudit = useUnifiedInventoryAuditStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const completeUnifiedInventoryAudit = useCallback(
    (
      input: Parameters<typeof unifiedInventoryAudit.completeInventoryAudit>[0],
    ): Promise<MultiMachineServiceVisit> =>
      runProtectedVisitOperation(() =>
        unifiedInventoryAudit.completeInventoryAudit(input),
      ),
    [runProtectedVisitOperation, unifiedInventoryAudit.completeInventoryAudit],
  );

  const retryUnifiedInventoryAuditSync = useCallback(
    (): Promise<MultiMachineServiceVisit> =>
      runProtectedVisitOperation(() =>
        unifiedInventoryAudit.retryInventoryAuditSync(),
      ),
    [runProtectedVisitOperation, unifiedInventoryAudit.retryInventoryAuditSync],
  );

  const unifiedDrinkCount = useUnifiedDrinkCountStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const completeUnifiedDrinkCount = useCallback(
    (
      ...args: Parameters<typeof unifiedDrinkCount.completeDrinkCount>
    ): ReturnType<typeof unifiedDrinkCount.completeDrinkCount> =>
      runProtectedVisitOperation(() =>
        unifiedDrinkCount.completeDrinkCount(...args),
      ),
    [runProtectedVisitOperation, unifiedDrinkCount.completeDrinkCount],
  );

  const correctUnifiedDrinkCount = useCallback(
    (
      ...args: Parameters<typeof unifiedDrinkCount.correctDrinkCount>
    ): ReturnType<typeof unifiedDrinkCount.correctDrinkCount> =>
      runProtectedVisitOperation(() =>
        unifiedDrinkCount.correctDrinkCount(...args),
      ),
    [runProtectedVisitOperation, unifiedDrinkCount.correctDrinkCount],
  );

  const retryUnifiedDrinkCountSync = useCallback(
    (
      ...args: Parameters<typeof unifiedDrinkCount.retryDrinkCountSync>
    ): ReturnType<typeof unifiedDrinkCount.retryDrinkCountSync> =>
      runProtectedVisitOperation(() =>
        unifiedDrinkCount.retryDrinkCountSync(...args),
      ),
    [runProtectedVisitOperation, unifiedDrinkCount.retryDrinkCountSync],
  );

  const unifiedMachineRefill = useUnifiedMachineRefillStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const completeUnifiedMachineRefill = useCallback(
    (
      ...args: Parameters<typeof unifiedMachineRefill.completeMachineRefill>
    ): ReturnType<typeof unifiedMachineRefill.completeMachineRefill> =>
      runProtectedVisitOperation(() =>
        unifiedMachineRefill.completeMachineRefill(...args),
      ),
    [runProtectedVisitOperation, unifiedMachineRefill.completeMachineRefill],
  );

  const retryUnifiedMachineRefillSync = useCallback(
    (
      ...args: Parameters<typeof unifiedMachineRefill.retryMachineRefillSync>
    ): ReturnType<typeof unifiedMachineRefill.retryMachineRefillSync> =>
      runProtectedVisitOperation(() =>
        unifiedMachineRefill.retryMachineRefillSync(...args),
      ),
    [runProtectedVisitOperation, unifiedMachineRefill.retryMachineRefillSync],
  );

  const unifiedAfterService = useUnifiedAfterServiceStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const unifiedRestock = useUnifiedRestockStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const completeUnifiedRestockDrop = useCallback(
    (
      ...args: Parameters<typeof unifiedRestock.completeRestockDrop>
    ): ReturnType<typeof unifiedRestock.completeRestockDrop> =>
      runProtectedVisitOperation(() =>
        unifiedRestock.completeRestockDrop(...args),
      ),
    [runProtectedVisitOperation, unifiedRestock.completeRestockDrop],
  );

  const retryUnifiedRestockSync = useCallback(
    (
      ...args: Parameters<typeof unifiedRestock.retryRestockSync>
    ): ReturnType<typeof unifiedRestock.retryRestockSync> =>
      runProtectedVisitOperation(() =>
        unifiedRestock.retryRestockSync(...args),
      ),
    [runProtectedVisitOperation, unifiedRestock.retryRestockSync],
  );

  const unifiedReserveAfter = useUnifiedReserveAfterStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const syncUnifiedReserveAfter = useCallback(
    (
      ...args: Parameters<typeof unifiedReserveAfter.syncReserveAfter>
    ): ReturnType<typeof unifiedReserveAfter.syncReserveAfter> =>
      runProtectedVisitOperation(() =>
        unifiedReserveAfter.syncReserveAfter(...args),
      ),
    [runProtectedVisitOperation, unifiedReserveAfter.syncReserveAfter],
  );

  const retryUnifiedPhotoSync =
    useCallback(async (): Promise<MachinePhotoSyncResult> => {
      if (photoSyncInProgressRef.current) {
        throw new Error("Photo synchronization is already running.");
      }

      photoSyncInProgressRef.current = true;

      try {
        const visit = await readCurrentUnifiedVisit();

        if (!visit) {
          throw new Error("There is no service visit to synchronize.");
        }

        if (!hasUnsyncedMachinePhotos(visit)) {
          return {
            attempted: 0,
            uploaded: 0,
            failed: 0,
            skippedUploading: 0,
            allPhotosSynced: true,
          };
        }

        return await syncMultiMachinePhotos({
          visit,
          commitVisitMutation: commitUnifiedVisitMutation,
          readCurrentVisit: readCurrentUnifiedVisit,
          updateBeforePhoto: unifiedBeforePhotos.updateBeforePhotoUpload,
          updateAfterPhoto: unifiedAfterService.updateAfterPhotoUpload,
        });
      } finally {
        photoSyncInProgressRef.current = false;
      }
    }, [
      commitUnifiedVisitMutation,
      readCurrentUnifiedVisit,
      unifiedBeforePhotos.updateBeforePhotoUpload,
      unifiedAfterService.updateAfterPhotoUpload,
    ]);

  const {
    completeUnifiedSummary: completeUnifiedSummaryInternal,
    retryUnifiedSummarySync: retryUnifiedSummarySyncInternal,
  } = useUnifiedSummaryStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    setErrorMessage,
  });

  const completeUnifiedSummary = useCallback(
    (): Promise<MultiMachineServiceVisit> =>
      runProtectedVisitOperation(completeUnifiedSummaryInternal),
    [runProtectedVisitOperation, completeUnifiedSummaryInternal],
  );

  const retryUnifiedSummarySync = useCallback(
    (): Promise<MultiMachineServiceVisit> =>
      runProtectedVisitOperation(retryUnifiedSummarySyncInternal),
    [runProtectedVisitOperation, retryUnifiedSummarySyncInternal],
  );

  const {
    saveSignature: saveUnifiedSignatureInternal,
    updateSignatureUpload: updateUnifiedSignatureUploadInternal,
    removeSignature: removeUnifiedSignatureInternal,
  } = useClientConfirmation({
    commitVisitMutation: commitUnifiedVisitMutation,
    setErrorMessage,
  });

  const saveUnifiedSignature = useCallback(
    (input: Parameters<typeof saveUnifiedSignatureInternal>[0]) =>
      runProtectedVisitOperation(() => saveUnifiedSignatureInternal(input)),
    [runProtectedVisitOperation, saveUnifiedSignatureInternal],
  );

  const updateUnifiedSignatureUpload = useCallback(
    (...args: Parameters<typeof updateUnifiedSignatureUploadInternal>) =>
      runProtectedVisitOperation(() =>
        updateUnifiedSignatureUploadInternal(...args),
      ),
    [runProtectedVisitOperation, updateUnifiedSignatureUploadInternal],
  );

  const removeUnifiedSignature = useCallback(
    () => runProtectedVisitOperation(removeUnifiedSignatureInternal),
    [runProtectedVisitOperation, removeUnifiedSignatureInternal],
  );

  /*
   * Restore an unfinished service visit for
   * the currently authenticated user.
   */
  const restoreVisit = useCallback(async (): Promise<void> => {
    if (unifiedStartInProgressRef.current) {
      throw new Error(
        "Wait for the service visit to finish starting before restoring.",
      );
    }

    if (authStatus !== "authenticated" || !userId) {
      restoreRequestRef.current += 1;
      setUnifiedVisit(null);
      setRestoringVisit(false);
      setRestoreErrorMessage(null);
      return;
    }

    const requestId = ++restoreRequestRef.current;
    const generation = getAuthGeneration();

    pendingRestoreCountRef.current += 1;
    restoreInProgressRef.current = true;

    const isCurrentRequest = () =>
      restoreRequestRef.current === requestId &&
      getAuthGeneration() === generation;

    setRestoringVisit(true);
    setRestoreErrorMessage(null);

    try {
      const currentUnifiedVisit = await readCurrentUnifiedVisit();

      if (__DEV__) {
        console.log("[Unified Current Visit Diagnostic]", {
          visitId: currentUnifiedVisit?.id ?? null,
          stopId: currentUnifiedVisit?.stopId ?? null,
          status: currentUnifiedVisit?.status ?? null,
          currentStep: currentUnifiedVisit?.currentStep ?? null,
          arrivalVerifiedAt:
            currentUnifiedVisit?.arrivalVerification?.verifiedAt ?? null,
          arrivalSyncStatus: currentUnifiedVisit?.arrivalSyncStatus ?? null,
          completionSyncStatus: currentUnifiedVisit?.summary.syncStatus ?? null,
        });
      }

      if (!isCurrentRequest()) {
        return;
      }

      await runUnifiedVisitLifecycle(async (currentVisit) => {
        if (!isCurrentRequest()) {
          throw new Error("The restoration request is no longer current.");
        }

        if (currentVisit !== null) {
          if (currentVisit.userId !== userId) {
            throw new Error(
              "The loaded service visit belongs to a different user.",
            );
          }

          // Preserve the already-loaded visit.
          // Do not replace it with potentially older persisted data.
          return currentVisit;
        }

        const visits = await listMultiMachineServiceVisits(userId);

        const protectedVisits = visits.filter(
          (visit) =>
            visit.status === "in_progress" ||
            (visit.status === "completed" &&
              (visit.summary.syncStatus !== "synced" ||
                hasUnsyncedMachinePhotos(visit))),
        );

        const loadedUnifiedVisit =
          protectedVisits.length === 1 ? protectedVisits[0] : null;

        if (__DEV__ && loadedUnifiedVisit) {
          console.log("[Unified Restore Diagnostic]", {
            visitId: loadedUnifiedVisit.id,
            routeId: loadedUnifiedVisit.routeId,
            stopId: loadedUnifiedVisit.stopId,
            status: loadedUnifiedVisit.status,
            currentStep: loadedUnifiedVisit.currentStep,
            arrivalVerifiedAt:
              loadedUnifiedVisit.arrivalVerification?.verifiedAt ?? null,
            arrivalSyncStatus: loadedUnifiedVisit.arrivalSyncStatus,
            completionSyncStatus: loadedUnifiedVisit.summary.syncStatus,
          });
        }

        if (!isCurrentRequest()) {
          throw new Error("The restoration request is no longer current.");
        }

        const recoveredVisit = loadedUnifiedVisit
          ? recoverInterruptedPhotoUploads(loadedUnifiedVisit)
          : null;

        if (recoveredVisit && recoveredVisit !== loadedUnifiedVisit) {
          if (!isCurrentRequest()) {
            throw new Error("The restoration request is no longer current.");
          }

          await saveMultiMachineServiceVisit(recoveredVisit);
        }

        if (!isCurrentRequest()) {
          throw new Error("The restoration request is no longer current.");
        }

        return recoveredVisit;
      });

      await refreshSavedVisits();

      if (!isCurrentRequest()) return;
    } catch (error) {
      if (!isCurrentRequest()) return;

      setRestoreErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to restore the active service visit.",
      );
    } finally {
      pendingRestoreCountRef.current = Math.max(
        0,
        pendingRestoreCountRef.current - 1,
      );
      restoreInProgressRef.current = pendingRestoreCountRef.current > 0;

      if (isCurrentRequest()) {
        setRestoringVisit(false);
      }
    }
  }, [
    authStatus,
    userId,
    getAuthGeneration,
    runUnifiedVisitLifecycle,
    readCurrentUnifiedVisit,
    refreshSavedVisits,
  ]);

  useEffect(() => {
    void restoreVisit();
  }, [restoreVisit]);

  const retryRestore = useCallback(async (): Promise<void> => {
    await restoreVisit();
  }, [restoreVisit]);

  const clearLocalVisit = useCallback(async (): Promise<void> => {
    if (authStatus !== "authenticated" || !userId) {
      setUnifiedVisit(null);
      setSavedVisits([]);
      setErrorMessage(null);
      setRestoreErrorMessage(null);
      setRestoringVisit(false);
      return;
    }

    if (photoSyncInProgressRef.current) {
      throw new Error(
        "Wait for photo synchronization before clearing the visit.",
      );
    }

    if (arrivalSyncInProgressRef.current) {
      throw new Error(
        "Wait for arrival synchronization before clearing the visit.",
      );
    }

    if (pendingVisitOperationsRef.current > 0) {
      throw new Error(
        "Wait for the current service operation to finish before clearing the visit.",
      );
    }

    const generation = getAuthGeneration();

    setRestoringVisit(true);

    try {
      await runUnifiedVisitLifecycle(async (currentVisit) => {
        if (
          photoSyncInProgressRef.current ||
          arrivalSyncInProgressRef.current ||
          pendingVisitOperationsRef.current > 0
        ) {
          throw new Error(
            "Wait for active service operations to finish before clearing the visit.",
          );
        }
        if (!currentVisit) {
          return null;
        }

        if (getAuthGeneration() !== generation) {
          throw new Error("Authentication session changed.");
        }

        await removeMultiMachineServiceVisit(userId, currentVisit.id);

        return null;
      });

      await refreshSavedVisits();

      setErrorMessage(null);
      setRestoreErrorMessage(null);
    } catch (error) {
      setRestoreErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to discard the selected service visit.",
      );

      throw error;
    } finally {
      setRestoringVisit(false);
    }
  }, [
    authStatus,
    userId,
    getAuthGeneration,
    runUnifiedVisitLifecycle,
    refreshSavedVisits,
  ]);

  /*
   * Start a new visit.
   */
  const startUnifiedVisit = useCallback(
    async (
      input: StartUnifiedServiceVisitInput,
    ): Promise<MultiMachineServiceVisit> => {
      if (restoreInProgressRef.current || restoringVisit) {
        throw new Error("Wait for saved service visits to finish restoring.");
      }

      if (restoreErrorMessage) {
        throw new Error("Resolve the service visit restoration error first.");
      }

      if (unifiedStartInProgressRef.current) {
        throw new Error("A service visit is already being started.");
      }

      if (photoSyncInProgressRef.current) {
        throw new Error(
          "Wait for photo synchronization before switching stops.",
        );
      }

      if (authStatus !== "authenticated" || !userId) {
        throw new Error("You must be signed in.");
      }

      if (arrivalSyncInProgressRef.current) {
        throw new Error(
          "Wait for arrival synchronization before switching stops.",
        );
      }

      if (pendingVisitOperationsRef.current > 0) {
        throw new Error(
          "Wait for the current service operation to finish before switching stops.",
        );
      }

      unifiedStartInProgressRef.current = true;

      const generation = getAuthGeneration();

      try {
        const visit = await runUnifiedVisitLifecycle(async (currentVisit) => {
          if (getAuthGeneration() !== generation) {
            throw new Error("Authentication session changed.");
          }

          if (photoSyncInProgressRef.current) {
            throw new Error("Photo synchronization is still running.");
          }

          if (arrivalSyncInProgressRef.current) {
            throw new Error(
              "Wait for arrival synchronization before switching stops.",
            );
          }

          if (pendingVisitOperationsRef.current > 0) {
            throw new Error(
              "Wait for the current service operation to finish before switching stops.",
            );
          }

          if (
            currentVisit?.stopId === input.stopId &&
            (currentVisit.status === "in_progress" ||
              (currentVisit.status === "completed" &&
                (currentVisit.summary.syncStatus !== "synced" ||
                  hasUnsyncedMachinePhotos(currentVisit))))
          ) {
            return currentVisit;
          }

          const existingVisit = await loadMultiMachineServiceVisitForStop(
            userId,
            input.stopId,
          );

          if (getAuthGeneration() !== generation) {
            throw new Error("Authentication session changed.");
          }

          if (
            existingVisit &&
            (existingVisit.status === "in_progress" ||
              (existingVisit.status === "completed" &&
                (existingVisit.summary.syncStatus !== "synced" ||
                  hasUnsyncedMachinePhotos(existingVisit))))
          ) {
            const recovered = recoverInterruptedPhotoUploads(existingVisit);

            if (recovered !== existingVisit) {
              await saveMultiMachineServiceVisit(recovered);
            }

            return recovered;
          }

          // Only validate eligibility when creating a new visit.
          await assertStopCanStartService(input.stopId);

          if (getAuthGeneration() !== generation) {
            throw new Error("Authentication session changed.");
          }

          const createdVisit = createMultiMachineVisit({
            ...input,
            userId,
          });

          await saveMultiMachineServiceVisit(createdVisit);

          if (getAuthGeneration() !== generation) {
            throw new Error("Authentication changed while saving the visit.");
          }

          return createdVisit;
        });

        if (!visit) {
          throw new Error("Unable to activate the service visit.");
        }

        await refreshSavedVisits();
        setErrorMessage(null);

        return visit;
      } finally {
        unifiedStartInProgressRef.current = false;
      }
    },
    [
      authStatus,
      userId,
      restoringVisit,
      restoreErrorMessage,
      getAuthGeneration,
      runUnifiedVisitLifecycle,
      refreshSavedVisits,
    ],
  );

  const clearCompletedUnifiedVisit = useCallback(async (): Promise<void> => {
    if (authStatus !== "authenticated" || !userId) {
      throw new Error("You must be signed in to clear a service visit.");
    }

    if (photoSyncInProgressRef.current) {
      throw new Error(
        "Wait for photo synchronization before clearing the visit.",
      );
    }

    if (arrivalSyncInProgressRef.current) {
      throw new Error(
        "Wait for arrival synchronization before clearing the visit.",
      );
    }

    if (pendingVisitOperationsRef.current > 0) {
      throw new Error(
        "Wait for the current service operation to finish before clearing the visit.",
      );
    }

    const generation = getAuthGeneration();
    const expectedVisitId = unifiedVisit?.id ?? null;

    if (!expectedVisitId) {
      throw new Error("There is no active service visit to clear.");
    }

    await runUnifiedVisitLifecycle(async (currentVisit) => {
      if (
        photoSyncInProgressRef.current ||
        arrivalSyncInProgressRef.current ||
        pendingVisitOperationsRef.current > 0
      ) {
        throw new Error(
          "Wait for active service operations to finish before clearing the visit.",
        );
      }

      if (!currentVisit || currentVisit.id !== expectedVisitId) {
        throw new Error(
          "The active service visit changed. Local data was preserved.",
        );
      }

      if (getAuthGeneration() !== generation) {
        throw new Error("Authentication changed. Local data was preserved.");
      }

      if (currentVisit.status === "in_progress") {
        throw new Error("An in-progress visit cannot be removed.");
      }

      if (
        currentVisit.status === "completed" &&
        (currentVisit.summary.syncStatus !== "synced" ||
          hasUnsyncedMachinePhotos(currentVisit))
      ) {
        throw new Error(
          "Synchronize the completed visit and its photos before clearing.",
        );
      }

      await removeMultiMachineServiceVisit(userId, expectedVisitId);

      return null;
    });

    await refreshSavedVisits();
    setErrorMessage(null);
  }, [
    authStatus,
    userId,
    unifiedVisit,
    getAuthGeneration,
    runUnifiedVisitLifecycle,
    refreshSavedVisits,
  ]);

  const isVisitForStop = useCallback(
    (stopId: string): boolean => {
      return (
        unifiedVisit !== null &&
        unifiedVisit.stopId === stopId &&
        (unifiedVisit.status === "in_progress" ||
          (unifiedVisit.status === "completed" &&
            unifiedVisit.summary.syncStatus !== "synced"))
      );
    },
    [unifiedVisit],
  );

  const value = useMemo<ServiceVisitContextValue>(
    () => ({
      unifiedVisit,
      savedVisits,
      activateVisitForStop,
      unifiedBeforePhotos,
      claimUnifiedBeforePhotoUpload,
      claimUnifiedAfterPhotoUpload,
      unifiedInventoryAudit: {
        completeInventoryAudit: completeUnifiedInventoryAudit,
        retryInventoryAuditSync: retryUnifiedInventoryAuditSync,
      },
      unifiedDrinkCount: {
        completeDrinkCount: completeUnifiedDrinkCount,
        correctDrinkCount: correctUnifiedDrinkCount,
        retryDrinkCountSync: retryUnifiedDrinkCountSync,
      },
      unifiedMachineRefill: {
        completeMachineRefill: completeUnifiedMachineRefill,
        retryMachineRefillSync: retryUnifiedMachineRefillSync,
      },
      unifiedAfterService,
      unifiedRestock: {
        completeRestockDrop: completeUnifiedRestockDrop,
        retryRestockSync: retryUnifiedRestockSync,
      },
      unifiedReserveAfter: {
        syncReserveAfter: syncUnifiedReserveAfter,
        retryReserveAfterSync: syncUnifiedReserveAfter,
      },
      completeUnifiedSummary,
      retryUnifiedSummarySync,
      saveUnifiedSignature,
      updateUnifiedSignatureUpload,
      removeUnifiedSignature,
      retryUnifiedPhotoSync,
      runProtectedPhotoOperation,
      advanceUnifiedVisit,
      refreshUnifiedArrivalTarget,
      completeUnifiedArrival,
      retryUnifiedArrivalSync,
      completeUnifiedMachineScan,
      restoringVisit,
      errorMessage,
      restoreErrorMessage,
      startUnifiedVisit,
      clearCompletedUnifiedVisit,
      retryRestore,
      clearLocalVisit,
      isVisitForStop,
    }),
    [
      unifiedVisit,
      savedVisits,
      activateVisitForStop,
      unifiedBeforePhotos,
      claimUnifiedBeforePhotoUpload,
      claimUnifiedAfterPhotoUpload,
      completeUnifiedInventoryAudit,
      retryUnifiedInventoryAuditSync,
      completeUnifiedDrinkCount,
      correctUnifiedDrinkCount,
      retryUnifiedDrinkCountSync,
      completeUnifiedMachineRefill,
      retryUnifiedMachineRefillSync,
      unifiedAfterService,
      completeUnifiedRestockDrop,
      retryUnifiedRestockSync,
      syncUnifiedReserveAfter,
      completeUnifiedSummary,
      retryUnifiedSummarySync,
      saveUnifiedSignature,
      updateUnifiedSignatureUpload,
      removeUnifiedSignature,
      retryUnifiedPhotoSync,
      runProtectedPhotoOperation,
      advanceUnifiedVisit,
      refreshUnifiedArrivalTarget,
      completeUnifiedArrival,
      retryUnifiedArrivalSync,
      completeUnifiedMachineScan,
      restoringVisit,
      errorMessage,
      restoreErrorMessage,
      startUnifiedVisit,
      clearCompletedUnifiedVisit,
      retryRestore,
      clearLocalVisit,
      isVisitForStop,
    ],
  );

  return (
    <ServiceVisitContext.Provider value={value}>
      {children}
    </ServiceVisitContext.Provider>
  );
}

export function useServiceVisit(): ServiceVisitContextValue {
  const context = useContext(ServiceVisitContext);

  if (!context) {
    throw new Error(
      "useServiceVisit must be used inside ServiceVisitProvider.",
    );
  }

  return context;
}
