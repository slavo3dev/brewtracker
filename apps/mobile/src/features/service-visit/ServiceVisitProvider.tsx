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
  loadMultiMachineServiceVisit, // Temporary until 07-B-2B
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
  advanceUnifiedVisit: () => Promise<MultiMachineServiceVisit>;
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

  const [savedVisits, setSavedVisits] = useState<
    MultiMachineServiceVisit[]
  >([]);

  const restoreRequestRef = useRef(0);

  const restoreInProgressRef = useRef(false);
  const pendingRestoreCountRef = useRef(0);

  const unifiedStartInProgressRef = useRef(false);
  const photoSyncInProgressRef = useRef(false);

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

  const refreshSavedVisits = useCallback(async () => {
    if (authStatus !== "authenticated" || !userId) {
      setSavedVisits([]);
      return [];
    }

    const generation = getAuthGeneration();

    const visits = await listMultiMachineServiceVisits(userId);

    if (getAuthGeneration() !== generation) {
      throw new Error(
        "Authentication changed while loading saved visits.",
      );
    }

    setSavedVisits(visits);

    return visits;
  }, [authStatus, userId, getAuthGeneration]);

  const activateVisitForStop = useCallback(
    async (
      stopId: string,
    ): Promise<MultiMachineServiceVisit | null> => {
      if (authStatus !== "authenticated" || !userId) {
        throw new Error("You must be signed in.");
      }

      if (restoreInProgressRef.current) {
        throw new Error(
          "Wait for visit restoration to finish.",
        );
      }

      if (unifiedStartInProgressRef.current) {
        throw new Error(
          "Wait for the service visit to finish starting.",
        );
      }

      if (photoSyncInProgressRef.current) {
        throw new Error(
          "Wait for photo synchronization to finish before switching visits.",
        );
      }

      const generation = getAuthGeneration();

      const activatedVisit = await runUnifiedVisitLifecycle(
        async (currentVisit) => {
          if (photoSyncInProgressRef.current) {
            throw new Error(
              "Photo synchronization is still running.",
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

          const storedVisit =
            await loadMultiMachineServiceVisitForStop(
              userId,
              stopId,
            );

          if (getAuthGeneration() !== generation) {
            throw new Error(
              "Authentication changed during visit switching.",
            );
          }

          if (!storedVisit) {
            return null;
          }

          const recoveredVisit =
            recoverInterruptedPhotoUploads(storedVisit);

          if (recoveredVisit !== storedVisit) {
            await saveMultiMachineServiceVisit(recoveredVisit);
          }

          if (getAuthGeneration() !== generation) {
            throw new Error(
              "Authentication changed during visit switching.",
            );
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

  const completeUnifiedArrival = useCallback(
    async (input: CompleteArrivalInput): Promise<MultiMachineServiceVisit> => {
      const savedVisit = await commitUnifiedVisitMutation((visit) => {
        if (visit.status !== "in_progress" || visit.currentStep !== "arrival") {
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

        if (input.method === "geofence") {
          if (!input.driverPosition || !input.targetPosition) {
            throw new Error(
              "A valid GPS position is required to confirm arrival.",
            );
          }

          if (
            input.distanceMeters == null ||
            !Number.isFinite(input.distanceMeters) ||
            input.distanceMeters < 0
          ) {
            throw new Error(
              "The distance from the client could not be calculated.",
            );
          }

          if (input.distanceMeters > expectedRadius) {
            throw new Error("You are outside the client geofence.");
          }
        } else if (input.method !== "manual_override") {
          throw new Error("Invalid arrival verification method.");
        }

        const overrideReason = input.overrideReason?.trim() ?? "";

        if (input.method === "manual_override" && overrideReason.length < 10) {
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
            targetPosition: input.targetPosition,
            distanceMeters: input.distanceMeters,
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
    },
    [commitUnifiedVisitMutation],
  );

  const retryUnifiedArrivalSync =
    useCallback(async (): Promise<MultiMachineServiceVisit> => {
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

  const unifiedDrinkCount = useUnifiedDrinkCountStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const unifiedMachineRefill = useUnifiedMachineRefillStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const unifiedAfterService = useUnifiedAfterServiceStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const unifiedRestock = useUnifiedRestockStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

  const unifiedReserveAfter = useUnifiedReserveAfterStep({
    commitVisitMutation: commitUnifiedVisitMutation,
    clearError,
  });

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

  const { completeUnifiedSummary, retryUnifiedSummarySync } =
    useUnifiedSummaryStep({
      commitVisitMutation: commitUnifiedVisitMutation,
      setErrorMessage,
    });

  const {
    saveSignature: saveUnifiedSignature,
    updateSignatureUpload: updateUnifiedSignatureUpload,
    removeSignature: removeUnifiedSignature,
  } = useClientConfirmation({
    commitVisitMutation: commitUnifiedVisitMutation,
    setErrorMessage,
  });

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

        const loadedUnifiedVisit = await loadMultiMachineServiceVisit(userId);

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
  ]);

  useEffect(() => {
    void restoreVisit();
  }, [restoreVisit]);

  const retryRestore = useCallback(async (): Promise<void> => {
    await restoreVisit();
  }, [restoreVisit]);

  const clearLocalVisit = useCallback(async (): Promise<void> => {
    if (!userId) {
      setUnifiedVisit(null);
      setErrorMessage(null);
      setRestoreErrorMessage(null);
      setRestoringVisit(false);
      return;
    }

    setRestoringVisit(true);

    try {
      await runUnifiedVisitLifecycle(async (currentVisit) => {
        const storedVisit = await loadMultiMachineServiceVisit(userId);

        const visitId = storedVisit?.id ?? currentVisit?.id;

        if (visitId) {
          await removeMultiMachineServiceVisit(userId, visitId);
        }

        return null;
      });

      setErrorMessage(null);
      setRestoreErrorMessage(null);
    } catch (error) {
      setRestoreErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to discard the saved unified service visit.",
      );
      throw error;
    } finally {
      setRestoringVisit(false);
    }
  }, [userId, runUnifiedVisitLifecycle]);

  /*
   * Start a new visit.
   */
  const startUnifiedVisit = useCallback(
    async (
      input: StartUnifiedServiceVisitInput,
    ): Promise<MultiMachineServiceVisit> => {
      if (restoreInProgressRef.current) {
        throw new Error(
          "Wait for the saved service visit to finish restoring.",
        );
      }

      if (unifiedStartInProgressRef.current) {
        throw new Error("A service visit is already being started.");
      }

      unifiedStartInProgressRef.current = true;

      try {
        if (authStatus !== "authenticated" || !userId) {
          throw new Error("You must be signed in to start a service visit.");
        }

        if (restoringVisit || restoreErrorMessage) {
          throw new Error(
            "Restore the saved service visit before starting another service.",
          );
        }

        if (unifiedVisit?.status === "in_progress") {
          if (unifiedVisit.stopId === input.stopId) {
            return unifiedVisit;
          }

          throw new Error(
            "Complete or cancel the active service visit before starting another stop.",
          );
        }

        if (
          unifiedVisit?.status === "completed" &&
          (unifiedVisit.summary.syncStatus !== "synced" ||
            hasUnsyncedMachinePhotos(unifiedVisit))
        ) {
          throw new Error(
            "Sync the completed service visit and all machine photos before starting another service.",
          );
        }

        const generation = getAuthGeneration();

        const savedVisitBeforeStart =
          await loadMultiMachineServiceVisit(userId);

        if (
          savedVisitBeforeStart?.status === "in_progress" ||
          (savedVisitBeforeStart?.status === "completed" &&
            (savedVisitBeforeStart.summary.syncStatus !== "synced" ||
              hasUnsyncedMachinePhotos(savedVisitBeforeStart)))
        ) {
          throw new Error(
            "An unfinished service visit is saved on this device. Restore or synchronize it before starting another.",
          );
        }

        await assertStopCanStartService(input.stopId);

        if (getAuthGeneration() !== generation) {
          throw new Error("The authentication session changed.");
        }

        const createdVisit = await runUnifiedVisitLifecycle(
          async (currentVisit) => {
            if (currentVisit) {
              if (
                currentVisit.status === "in_progress" &&
                currentVisit.stopId === input.stopId
              ) {
                return currentVisit;
              }

              if (
                currentVisit.status === "in_progress" ||
                (currentVisit.status === "completed" &&
                  (currentVisit.summary.syncStatus !== "synced" ||
                    hasUnsyncedMachinePhotos(currentVisit)))
              ) {
                throw new Error(
                  "Resolve the existing unified service visit before starting another.",
                );
              }
            }

            const savedVisit = await loadMultiMachineServiceVisit(userId);

            if (getAuthGeneration() !== generation) {
              throw new Error("The authentication session changed.");
            }

            if (
              savedVisit?.status === "in_progress" ||
              (savedVisit?.status === "completed" &&
                (savedVisit.summary.syncStatus !== "synced" ||
                  hasUnsyncedMachinePhotos(savedVisit)))
            ) {
              throw new Error(
                "A saved service visit requires attention. Restore or sync it before starting another.",
              );
            }

            const visit = createMultiMachineVisit({
              ...input,
              userId,
            });

            await saveMultiMachineServiceVisit(visit);

            if (getAuthGeneration() !== generation) {
              throw new Error(
                "The authentication session changed while saving the visit.",
              );
            }

            return visit;
          },
        );

        if (!createdVisit) {
          throw new Error("Unable to start the unified service visit.");
        }

        setErrorMessage(null);

        return createdVisit;
      } finally {
        unifiedStartInProgressRef.current = false;
      }
    },
    [
      authStatus,
      userId,
      restoringVisit,
      restoreErrorMessage,
      unifiedVisit,
      getAuthGeneration,
      runUnifiedVisitLifecycle,
    ],
  );

  const clearCompletedUnifiedVisit = useCallback(async (): Promise<void> => {
    if (authStatus !== "authenticated" || !userId) {
      throw new Error("You must be signed in to clear a service visit.");
    }

    const expectedUserId = userId;
    const expectedGeneration = getAuthGeneration();
    const expectedVisitId = unifiedVisit?.id ?? null;

    await runUnifiedVisitLifecycle(async () => {
      const storedVisit = await loadMultiMachineServiceVisit(expectedUserId);

      if (!storedVisit) {
        return null;
      }

      if (!expectedVisitId || storedVisit.id !== expectedVisitId) {
        throw new Error(
          "The saved unified visit changed. Local data was preserved.",
        );
      }

      if (storedVisit.userId !== expectedUserId) {
        throw new Error("The saved visit belongs to another user.");
      }

      if (storedVisit.status === "in_progress") {
        throw new Error("An in-progress visit cannot be removed.");
      }

      if (
        storedVisit.status === "completed" &&
        storedVisit.summary.syncStatus !== "synced"
      ) {
        throw new Error(
          "The completed service visit must sync successfully before it can be removed.",
        );
      }

      if (
        storedVisit.status === "completed" &&
        hasUnsyncedMachinePhotos(storedVisit)
      ) {
        throw new Error(
          "Some machine photos have not uploaded yet. Retry photo synchronization before finishing.",
        );
      }

      if (
        storedVisit.status !== "completed" &&
        storedVisit.status !== "cancelled"
      ) {
        throw new Error(
          "This unified visit cannot be removed in its current state.",
        );
      }

      // Recheck authentication immediately before deleting local data.
      if (getAuthGeneration() !== expectedGeneration) {
        throw new Error(
          "Authentication changed. The saved visit was preserved.",
        );
      }

      await removeMultiMachineServiceVisit(expectedUserId, expectedVisitId);

      return null;
    });

    setErrorMessage(null);
  }, [
    authStatus,
    getAuthGeneration,
    runUnifiedVisitLifecycle,
    unifiedVisit,
    userId,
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
      unifiedInventoryAudit,
      unifiedDrinkCount,
      unifiedMachineRefill,
      unifiedAfterService,
      unifiedRestock,
      unifiedReserveAfter,
      completeUnifiedSummary,
      retryUnifiedSummarySync,
      saveUnifiedSignature,
      updateUnifiedSignatureUpload,
      removeUnifiedSignature,
      retryUnifiedPhotoSync,
      advanceUnifiedVisit,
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
      unifiedInventoryAudit,
      unifiedDrinkCount,
      unifiedMachineRefill,
      unifiedAfterService,
      unifiedRestock,
      unifiedReserveAfter,
      completeUnifiedSummary,
      retryUnifiedSummarySync,
      saveUnifiedSignature,
      updateUnifiedSignatureUpload,
      removeUnifiedSignature,
      retryUnifiedPhotoSync,
      advanceUnifiedVisit,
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
