import { CameraView, type CameraType, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  deleteLocalBeforePhoto,
  deleteUploadedBeforePhoto,
  persistBeforePhotoLocally,
  uploadBeforePhoto,
} from "./before-photo.service";
import { useServiceVisit } from "./ServiceVisitProvider";
import { PhotoUploadNotEligibleError } from "./state/multi-machine-photo-claim";
import type { BeforePhotoKind, BeforePhotoRecord } from "./service-visit.types";
import type { MultiMachineServiceVisit } from "./multi-machine-visit.types";

type CaptureState = "overview" | "camera" | "preview" | "saving";

function getPhotoTitle(kind: BeforePhotoKind): string {
  switch (kind) {
    case "exterior":
      return "Machine exterior";

    case "interior_hopper":
      return "Interior / hopper";
  }
}

function getPhotoInstruction(kind: BeforePhotoKind): string {
  switch (kind) {
    case "exterior":
      return "Capture the complete front and exterior condition of the machine.";

    case "interior_hopper":
      return "Open the required area and clearly capture the interior or hopper condition.";
  }
}

function getUploadLabel(photo: BeforePhotoRecord): string {
  switch (photo.uploadStatus) {
    case "pending_upload":
      return "Queued for upload";

    case "uploading":
      return "Uploading…";

    case "uploaded":
      return "Uploaded";

    case "failed":
      return "Saved locally · upload pending";
  }
}

function getFriendlyUploadError(error: unknown): string {
  const technicalMessage = error instanceof Error ? error.message : "";

  const normalizedMessage = technicalMessage.toLowerCase();

  const isNetworkError =
    normalizedMessage.includes("network request failed") ||
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("network") ||
    normalizedMessage.includes("offline");

  if (isNetworkError) {
    return "Saved locally · upload pending. Reconnect and retry the upload.";
  }

  return "The photo was saved locally, but could not be uploaded. Please retry.";
}

export default function BeforePhotosStep() {
  const cameraRef = useRef<CameraView | null>(null);

  const [permission, requestPermission] = useCameraPermissions();

  const {
    unifiedVisit,
    unifiedBeforePhotos,
    claimUnifiedBeforePhotoUpload,
    runProtectedPhotoOperation,
  } = useServiceVisit();

  const activeMachine =
    unifiedVisit?.currentStep === "machine_service"
      ? (unifiedVisit.machines[unifiedVisit.activeMachineIndex] ?? null)
      : null;

  const [captureState, setCaptureState] = useState<CaptureState>("overview");

  const [activeKind, setActiveKind] = useState<BeforePhotoKind | null>(null);

  const [temporaryPhotoUri, setTemporaryPhotoUri] = useState<string | null>(
    null,
  );

  const [capturing, setCapturing] = useState(false);

  const [uploadingKind, setUploadingKind] = useState<BeforePhotoKind | null>(
    null,
  );

  const [completing, setCompleting] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const machineIdentity = activeMachine?.machineId;

  const machineIdentityRef = useRef(machineIdentity);
  machineIdentityRef.current = machineIdentity;

  useEffect(() => {
    setCaptureState("overview");
    setActiveKind(null);
    setTemporaryPhotoUri(null);
    setErrorMessage(null);
  }, [machineIdentity]);

  if (!unifiedVisit || !activeMachine) {
    return null;
  }

  const beforePhotos = activeMachine.beforePhotos;

  const exteriorPhoto =
    beforePhotos.find((photo) => photo.kind === "exterior") ?? null;

  const interiorPhoto =
    beforePhotos.find((photo) => photo.kind === "interior_hopper") ?? null;

  const requiredPhotosUploaded =
    exteriorPhoto?.uploadStatus === "uploaded" &&
    interiorPhoto?.uploadStatus === "uploaded";

  const uploadInProgress =
    uploadingKind !== null ||
    beforePhotos.some((photo) => photo.uploadStatus === "uploading");

  function openCamera(kind: BeforePhotoKind): void {
    if (uploadInProgress || completing) {
      setErrorMessage(
        "Wait for the current photo upload to finish before replacing a photo.",
      );
      return;
    }

    setActiveKind(kind);
    setTemporaryPhotoUri(null);
    setErrorMessage(null);
    setCaptureState("camera");
  }

  function closeCamera(): void {
    if (capturing || captureState === "saving") {
      return;
    }

    setActiveKind(null);
    setTemporaryPhotoUri(null);
    setErrorMessage(null);
    setCaptureState("overview");
  }

  async function handleTakePhoto(): Promise<void> {
    if (!cameraRef.current || !activeKind || capturing) {
      return;
    }

    const captureMachineId = machineIdentityRef.current;

    setCapturing(true);
    setErrorMessage(null);

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.78,
        skipProcessing: false,
      });

      if (machineIdentityRef.current !== captureMachineId) {
        return;
      }

      if (!photo?.uri) {
        throw new Error("The camera did not return a photo.");
      }

      setTemporaryPhotoUri(photo.uri);
      setCaptureState("preview");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to capture the service photo.",
      );
    } finally {
      setCapturing(false);
    }
  }

  async function attemptUpload(
    visit: MultiMachineServiceVisit,
    machineId: string,
    kind: BeforePhotoKind,
    localUri: string,
  ): Promise<void> {
    return runProtectedPhotoOperation(async () => {
      setUploadingKind(kind);

      let claimedAttemptId: string | null = null;
      let uploadedResult: Awaited<ReturnType<typeof uploadBeforePhoto>> | null =
        null;

      const updateUpload = async (
        input: Parameters<
          typeof unifiedBeforePhotos.updateBeforePhotoUpload
        >[3],
      ) => {
        await unifiedBeforePhotos.updateBeforePhotoUpload(
          machineId,
          kind,
          localUri,
          input,
        );
      };

      try {
        const claimedVisit = await claimUnifiedBeforePhotoUpload(
          machineId,
          kind,
          localUri,
        );

        const localPhoto = claimedVisit.machines
          .find((machine) => machine.machineId === machineId)
          ?.beforePhotos.find(
            (photo) => photo.kind === kind && photo.localUri === localUri,
          );

        if (!localPhoto) {
          throw new Error("The claimed photo could not be found.");
        }

        if (!localPhoto.uploadAttemptId) {
          throw new Error("The claimed photo has no upload attempt ID.");
        }

        claimedAttemptId = localPhoto.uploadAttemptId;

        const result = await uploadBeforePhoto({
          userId: claimedVisit.userId,
          visitId: claimedVisit.id,
          stopId: claimedVisit.stopId,
          machineId,
          capturedAt: localPhoto.capturedAt,
          stage: "before",
          kind,
          localUri,
          schemaVersion: 2,
        });

        uploadedResult = result;

        await updateUpload({
          uploadStatus: "uploaded",
          uploadAttemptId: localPhoto.uploadAttemptId,
          storagePath: result.storagePath,
          databaseId: result.databaseId,
          uploadError: null,
          uploadedAt: new Date().toISOString(),
        });
      } catch (error) {
        if (error instanceof PhotoUploadNotEligibleError) {
          return;
        }

        if (uploadedResult && claimedAttemptId) {
          try {
            await updateUpload({
              uploadStatus: "uploaded",
              uploadAttemptId: claimedAttemptId,
              storagePath: uploadedResult.storagePath,
              databaseId: uploadedResult.databaseId,
              uploadError: null,
              uploadedAt: new Date().toISOString(),
            });
          } catch (retryError) {
            console.warn(
              "Before photo uploaded remotely, but local status could not be persisted:",
              retryError,
            );
          }

          return;
        }

        console.warn("Before-photo upload failed:", error);

        const message = getFriendlyUploadError(error);

        if (!claimedAttemptId) {
          console.warn(
            "Before-photo upload failed before an attempt ID was established.",
          );
          return;
        }

        try {
          await updateUpload({
            uploadStatus: "failed",
            uploadAttemptId: claimedAttemptId,
            uploadError: message,
          });
        } catch (updateError) {
          console.warn(
            "Unable to persist before-photo upload failure:",
            updateError,
          );
        }
      } finally {
        setUploadingKind(null);
      }
    });
  }

  async function handleUsePhoto(): Promise<void> {
    if (
      !activeKind ||
      !temporaryPhotoUri ||
      captureState === "saving" ||
      uploadInProgress ||
      completing
    ) {
      return;
    }

    const selectedVisit = unifiedVisit;
    const selectedMachineId = activeMachine?.machineId;

    if (!selectedVisit || !selectedMachineId) {
      setErrorMessage("The active machine could not be found.");
      return;
    }

    const savingMachineId = machineIdentityRef.current;

    if (savingMachineId !== selectedMachineId) {
      setErrorMessage(
        "The active machine changed. Please capture the photo again.",
      );
      return;
    }

    setCaptureState("saving");
    setErrorMessage(null);

    try {
      const capturedAt = new Date().toISOString();

      const localUri = await persistBeforePhotoLocally({
        visitId: selectedVisit.id,
        machineId: selectedMachineId,
        kind: activeKind,
        temporaryUri: temporaryPhotoUri,
      });

      if (machineIdentityRef.current !== savingMachineId) {
        await deleteLocalBeforePhoto(localUri);
        throw new Error(
          "The active machine changed while saving. Please capture the photo again.",
        );
      }

      const updatedVisit = await unifiedBeforePhotos.saveBeforePhoto(
        selectedMachineId,
        {
          kind: activeKind,
          localUri,
          capturedAt,
        },
      );

      // Preserve the previous photo until replacement upload and
      // database persistence have been confirmed. Cleanup must not
      // delete a database row reused by the replacement upsert.
      const savedKind = activeKind;

      setActiveKind(null);
      setTemporaryPhotoUri(null);
      setCaptureState("overview");

      void attemptUpload(updatedVisit, selectedMachineId, savedKind, localUri);
    } catch (error) {
      setCaptureState("preview");

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to save the service photo locally.",
      );
    }
  }

  async function handleRemovePhoto(photo: BeforePhotoRecord): Promise<void> {
    if (uploadInProgress || completing) {
      return;
    }

    setErrorMessage(null);

    try {
      if (!activeMachine) {
        throw new Error("The active machine could not be found.");
      }

      await unifiedBeforePhotos.removeBeforePhoto(
        activeMachine.machineId,
        photo.kind,
      );

      await deleteLocalBeforePhoto(photo.localUri);
      await deleteUploadedBeforePhoto(photo.storagePath, photo.databaseId);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to remove the service photo.",
      );
    }
  }

  async function handleRetryUpload(photo: BeforePhotoRecord): Promise<void> {
    if (uploadingKind) {
      return;
    }

    setErrorMessage(null);

    const selectedVisit = unifiedVisit;
    const selectedMachineId = activeMachine?.machineId;

    if (!selectedVisit || !selectedMachineId) {
      setErrorMessage("The active machine could not be found.");
      return;
    }

    await attemptUpload(
      selectedVisit,
      selectedMachineId,
      photo.kind,
      photo.localUri,
    );
  }

  async function handleCompleteStep(): Promise<void> {
    if (!requiredPhotosUploaded || uploadInProgress || completing) {
      return;
    }

    setCompleting(true);
    setErrorMessage(null);

    try {
      if (!activeMachine) {
        throw new Error("The active machine could not be found.");
      }

      await unifiedBeforePhotos.completeBeforePhotos(activeMachine.machineId);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to complete the before-photo step.",
      );
    } finally {
      setCompleting(false);
    }
  }

  if (!permission) {
    return (
      <View style={styles.card}>
        <ActivityIndicator color="#9c5621" />

        <Text style={styles.loadingText}>Checking camera permission…</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Camera permission required</Text>

        <Text style={styles.description}>
          Camera access is required to capture the two mandatory before-service
          photos.
        </Text>

        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={() => {
            if (permission.canAskAgain) {
              void requestPermission();
              return;
            }

            void Linking.openSettings();
          }}
        >
          <Text style={styles.primaryButtonText}>
            {permission.canAskAgain ? "Allow Camera Access" : "Open Settings"}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (captureState === "camera" && activeKind) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{getPhotoTitle(activeKind)}</Text>

        <Text style={styles.description}>
          {getPhotoInstruction(activeKind)}
        </Text>

        <View style={styles.cameraFrame}>
          <CameraView
            ref={cameraRef}
            facing={"back" satisfies CameraType}
            style={styles.camera}
          />
        </View>

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <View style={styles.cameraActions}>
          <Pressable
            accessibilityRole="button"
            disabled={capturing}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.buttonPressed,
              capturing && styles.buttonDisabled,
            ]}
            onPress={closeCamera}
          >
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={capturing}
            style={({ pressed }) => [
              styles.captureButton,
              pressed && styles.buttonPressed,
              capturing && styles.buttonDisabled,
            ]}
            onPress={() => {
              void handleTakePhoto();
            }}
          >
            {capturing ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.captureButtonText}>Take Photo</Text>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  if (
    temporaryPhotoUri &&
    activeKind &&
    (captureState === "preview" || captureState === "saving")
  ) {
    const saving = captureState === "saving";

    return (
      <View style={styles.card}>
        <Text style={styles.eyebrow}>Review photo</Text>

        <Text style={styles.title}>{getPhotoTitle(activeKind)}</Text>

        <Image
          resizeMode="cover"
          source={{ uri: temporaryPhotoUri }}
          style={styles.previewImage}
        />

        {errorMessage ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <View style={styles.cameraActions}>
          <Pressable
            accessibilityRole="button"
            disabled={saving}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.buttonPressed,
              saving && styles.buttonDisabled,
            ]}
            onPress={() => {
              setTemporaryPhotoUri(null);
              setErrorMessage(null);
              setCaptureState("camera");
            }}
          >
            <Text style={styles.secondaryButtonText}>Retake</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={saving}
            style={({ pressed }) => [
              styles.captureButton,
              pressed && styles.buttonPressed,
              saving && styles.buttonDisabled,
            ]}
            onPress={() => {
              void handleUsePhoto();
            }}
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.captureButtonText}>Use Photo</Text>
            )}
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.card}>
        <Text style={styles.title}>Before-service photos</Text>

        <Text style={styles.description}>
          Capture both required views before touching, cleaning, or restocking
          the machine. Photos are saved on this device first and uploaded when
          possible.
        </Text>

        <PhotoSlot
          kind="exterior"
          photo={exteriorPhoto}
          uploading={uploadingKind === "exterior"}
          onCapture={openCamera}
          onRemove={(photo) => {
            void handleRemovePhoto(photo);
          }}
          onRetry={(photo) => {
            void handleRetryUpload(photo);
          }}
        />

        <PhotoSlot
          kind="interior_hopper"
          photo={interiorPhoto}
          uploading={uploadingKind === "interior_hopper"}
          onCapture={openCamera}
          onRemove={(photo) => {
            void handleRemovePhoto(photo);
          }}
          onRetry={(photo) => {
            void handleRetryUpload(photo);
          }}
        />
      </View>

      {errorMessage ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        disabled={!requiredPhotosUploaded || uploadInProgress || completing}
        style={({ pressed }) => [
          styles.primaryButton,
          (!requiredPhotosUploaded || uploadInProgress || completing) &&
            styles.buttonDisabled,
          pressed &&
            requiredPhotosUploaded &&
            !uploadInProgress &&
            !completing &&
            styles.buttonPressed,
        ]}
        onPress={() => {
          void handleCompleteStep();
        }}
      >
        {completing ? (
          <ActivityIndicator color="#ffffff" />
        ) : (
          <Text style={styles.primaryButtonText}>
            {activeMachine.drinkCountRequired
              ? "Continue to Drink Count"
              : "Continue to Machine Refill"}
          </Text>
        )}
      </Pressable>

      {!requiredPhotosUploaded ? (
        <Text style={styles.requirementHint}>
          Both required photos must be uploaded before continuing.
        </Text>
      ) : null}
    </View>
  );
}

type PhotoSlotProps = {
  kind: BeforePhotoKind;
  photo: BeforePhotoRecord | null;
  uploading: boolean;
  onCapture: (kind: BeforePhotoKind) => void;
  onRemove: (photo: BeforePhotoRecord) => void;
  onRetry: (photo: BeforePhotoRecord) => void;
};

function PhotoSlot({
  kind,
  photo,
  uploading,
  onCapture,
  onRemove,
  onRetry,
}: PhotoSlotProps) {
  return (
    <View style={styles.photoSlot}>
      <View style={styles.photoSlotHeader}>
        <View style={styles.photoSlotTitleArea}>
          <Text style={styles.photoSlotTitle}>{getPhotoTitle(kind)}</Text>

          <Text style={styles.photoSlotInstruction}>
            {getPhotoInstruction(kind)}
          </Text>
        </View>

        <View style={[styles.requiredBadge, photo && styles.completeBadge]}>
          <Text
            style={[
              styles.requiredBadgeText,
              photo && styles.completeBadgeText,
            ]}
          >
            {photo ? "Captured" : "Required"}
          </Text>
        </View>
      </View>

      {photo ? (
        <>
          <Image
            resizeMode="cover"
            source={{ uri: photo.localUri }}
            style={styles.thumbnail}
          />

          <View style={styles.uploadStatusRow}>
            {uploading ? (
              <ActivityIndicator color="#9c5621" size="small" />
            ) : null}

            <Text style={styles.uploadStatusText}>{getUploadLabel(photo)}</Text>
          </View>

          {photo.uploadError ? (
            <Text style={styles.uploadErrorText}>{photo.uploadError}</Text>
          ) : null}

          <View style={styles.photoActions}>
            <Pressable
              accessibilityRole="button"
              disabled={uploading}
              style={({ pressed }) => [
                styles.smallSecondaryButton,
                pressed && styles.buttonPressed,
                uploading && styles.buttonDisabled,
              ]}
              onPress={() => {
                onCapture(kind);
              }}
            >
              <Text style={styles.smallSecondaryText}>Retake</Text>
            </Pressable>

            {photo.uploadStatus === "failed" ||
            photo.uploadStatus === "pending_upload" ? (
              <Pressable
                accessibilityRole="button"
                disabled={uploading}
                style={({ pressed }) => [
                  styles.smallPrimaryButton,
                  pressed && styles.buttonPressed,
                  uploading && styles.buttonDisabled,
                ]}
                onPress={() => {
                  onRetry(photo);
                }}
              >
                <Text style={styles.smallPrimaryText}>Retry Upload</Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={uploading}
              style={({ pressed }) => [
                styles.removeButton,
                pressed && styles.buttonPressed,
                uploading && styles.buttonDisabled,
              ]}
              onPress={() => {
                onRemove(photo);
              }}
            >
              <Text style={styles.removeButtonText}>Remove</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.addPhotoButton,
            pressed && styles.buttonPressed,
          ]}
          onPress={() => {
            onCapture(kind);
          }}
        >
          <Text style={styles.addPhotoButtonText}>Capture Photo</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fffdfa",
    borderColor: "#e2d4c0",
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  eyebrow: {
    color: "#9c5621",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  title: {
    color: "#2e1d12",
    fontSize: 22,
    fontWeight: "700",
    marginTop: 5,
  },
  description: {
    color: "#8a6f53",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 7,
  },
  loadingText: {
    color: "#8a6f53",
    fontSize: 13,
    marginTop: 10,
    textAlign: "center",
  },
  photoSlot: {
    backgroundColor: "#faf6f0",
    borderColor: "#e2d4c0",
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 16,
    padding: 14,
  },
  photoSlotHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  photoSlotTitleArea: {
    flex: 1,
    paddingRight: 10,
  },
  photoSlotTitle: {
    color: "#3d2b1f",
    fontSize: 15,
    fontWeight: "700",
  },
  photoSlotInstruction: {
    color: "#8c8076",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  requiredBadge: {
    backgroundColor: "#f3e2cf",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  requiredBadgeText: {
    color: "#9c5621",
    fontSize: 10,
    fontWeight: "700",
  },
  completeBadge: {
    backgroundColor: "#e3efe0",
  },
  completeBadgeText: {
    color: "#3a6b3e",
  },
  addPhotoButton: {
    alignItems: "center",
    borderColor: "#cfae8e",
    borderRadius: 10,
    borderStyle: "dashed",
    borderWidth: 1,
    justifyContent: "center",
    marginTop: 14,
    minHeight: 48,
  },
  addPhotoButtonText: {
    color: "#7a3f2c",
    fontSize: 13,
    fontWeight: "700",
  },
  thumbnail: {
    aspectRatio: 4 / 3,
    borderRadius: 12,
    marginTop: 14,
    width: "100%",
  },
  uploadStatusRow: {
    alignItems: "center",
    flexDirection: "row",
    marginTop: 10,
  },
  uploadStatusText: {
    color: "#6f6258",
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 6,
  },
  uploadErrorText: {
    color: "#9f302d",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  photoActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  smallSecondaryButton: {
    borderColor: "#cfae8e",
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  smallSecondaryText: {
    color: "#7a3f2c",
    fontSize: 12,
    fontWeight: "700",
  },
  smallPrimaryButton: {
    backgroundColor: "#9c5621",
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  smallPrimaryText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  removeButton: {
    borderColor: "#e6bab4",
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  removeButtonText: {
    color: "#9f302d",
    fontSize: 12,
    fontWeight: "700",
  },
  cameraFrame: {
    aspectRatio: 3 / 4,
    borderRadius: 16,
    marginTop: 18,
    overflow: "hidden",
  },
  camera: {
    flex: 1,
  },
  previewImage: {
    aspectRatio: 3 / 4,
    borderRadius: 16,
    marginTop: 18,
    width: "100%",
  },
  cameraActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  secondaryButton: {
    alignItems: "center",
    borderColor: "#cfae8e",
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 50,
  },
  secondaryButtonText: {
    color: "#7a3f2c",
    fontSize: 14,
    fontWeight: "700",
  },
  captureButton: {
    alignItems: "center",
    backgroundColor: "#7a3f2c",
    borderRadius: 12,
    flex: 1.4,
    justifyContent: "center",
    minHeight: 50,
  },
  captureButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#7a3f2c",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 18,
    minHeight: 52,
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  errorCard: {
    backgroundColor: "#f8e4e1",
    borderColor: "#e6bab4",
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
    padding: 13,
  },
  errorText: {
    color: "#9f302d",
    fontSize: 13,
    lineHeight: 19,
  },
  requirementHint: {
    color: "#8c8076",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 9,
    textAlign: "center",
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonDisabled: {
    opacity: 0.48,
  },
});
