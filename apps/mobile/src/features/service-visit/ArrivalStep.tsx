import {
  distanceMeters,
  formatDistanceMeters,
  formatFeet,
  type GeoPoint,
} from "@brewtracker/types";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useCurrentLocation } from "../maps/useCurrentLocation";
import { useServiceVisit } from "./ServiceVisitProvider";

export default function ArrivalStep() {
  const {
    unifiedVisit,
    refreshUnifiedArrivalTarget,
    completeUnifiedArrival,
    retryUnifiedArrivalSync,
  } = useServiceVisit();

  const visit = unifiedVisit;

  const {
    position,
    status: locationStatus,
    errorMessage: locationError,
    retry,
  } = useCurrentLocation();

  const [submitting, setSubmitting] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showOverride, setShowOverride] = useState(false);

  const [overrideReason, setOverrideReason] = useState("");

  const [targetStatus, setTargetStatus] = useState<
    "loading" | "network" | "cache" | "error"
  >("loading");

  const [targetError, setTargetError] = useState<string | null>(
    null,
  );

  const [refreshAttempt, setRefreshAttempt] = useState(0);

  const visitId = visit?.id ?? null;

  const hasVerifiedArrival =
    visit?.arrivalVerification != null;

  const targetReady =
    targetStatus === "network" ||
    targetStatus === "cache";

  useEffect(() => {
    if (!visitId || hasVerifiedArrival) {
      return;
    }

    let cancelled = false;

    setTargetStatus("loading");
    setTargetError(null);

    async function refreshTarget(): Promise<void> {
      if (!visitId) {
        return;
      }

      try {
        const source = await refreshUnifiedArrivalTarget(visitId);

        if (!cancelled) {
          setTargetStatus(source);
        }
      } catch (error) {
        if (!cancelled) {
          setTargetStatus("error");

          setTargetError(
            error instanceof Error
              ? error.message
              : "Unable to refresh the client location.",
          );
        }
      }
    }

    void refreshTarget();

    return () => {
      cancelled = true;
    };
  }, [
    visitId,
    hasVerifiedArrival,
    refreshAttempt,
    refreshUnifiedArrivalTarget,
  ]);

  const targetPosition = useMemo<GeoPoint | null>(() => {
    if (
      !targetReady ||
      visit?.target.latitude == null ||
      visit.target.longitude == null
    ) {
      return null;
    }

    return {
      latitude: visit.target.latitude,
      longitude: visit.target.longitude,
    };
  }, [
    targetReady,
    visit?.target.latitude,
    visit?.target.longitude,
  ]);

  const currentDistance = useMemo(() => {
    if (!position || !targetPosition) {
      return null;
    }

    return distanceMeters(position, targetPosition);
  }, [position, targetPosition]);

  if (!visit) {
    return null;
  }

  const arrivalPendingSync =
    unifiedVisit.currentStep === "arrival" &&
    unifiedVisit.arrivalVerification !== null;

  const radius = visit.target.geofenceRadiusMeters;

  const isInsideGeofence =
    targetReady &&
    locationStatus === "ready" &&
    currentDistance !== null &&
    Number.isFinite(currentDistance) &&
    Number.isFinite(radius) &&
    radius > 0 &&
    currentDistance <= radius;

  const canConfirmNormally =
    targetReady &&
    locationStatus === "ready" &&
    position !== null &&
    targetPosition !== null &&
    isInsideGeofence &&
    !submitting;

  const normalizedOverrideReason = overrideReason.trim();

  const canSubmitOverride =
    targetReady &&
    showOverride &&
    normalizedOverrideReason.length >= 10 &&
    !submitting;

  function getLocationMessage(): string {
    if (!visit) {
      return "No active service visit.";
    }

    if (targetStatus === "loading") {
      return "Loading the current client location...";
    }

    if (targetStatus === "error") {
      return targetError ?? "Unable to verify the client location.";
    }

    if (!targetPosition) {
      return "This client has no valid geofence coordinates.";
    }

    switch (locationStatus) {
      case "loading":
        return "Getting your current location…";

      case "permission_denied":
        return "Location permission is denied. Enable it in device settings or use a manual override.";

      case "error":
        return (
          locationError ?? "Your current location could not be determined."
        );

      case "ready":
        if (currentDistance == null) {
          return "Your distance from the client could not be calculated.";
        }

        if (isInsideGeofence) {
          return `You are ${formatDistanceMeters(
            currentDistance,
          )} from ${visit.target.clientName}, inside the ${formatFeet(
            radius,
          )} service area.`;
        }

        return `You are ${formatDistanceMeters(
          currentDistance,
        )} from ${visit.target.clientName}. Move inside the ${formatFeet(
          radius,
        )} service area.`;
    }
  }

  async function handleConfirmArrival(): Promise<void> {
    if (
      !visitId ||
      !canConfirmNormally ||
      !position ||
      !targetPosition ||
      currentDistance == null
    ) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await completeUnifiedArrival({
        visitId,
        method: "geofence",
        driverPosition: position,
        targetPosition,
        distanceMeters: currentDistance,
        geofenceRadiusMeters: radius,
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to confirm your arrival.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleManualOverride(): Promise<void> {
    if (!visitId || !canSubmitOverride) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await completeUnifiedArrival({
        visitId,
        method: "manual_override",
        driverPosition: position,
        targetPosition,
        distanceMeters: currentDistance,
        geofenceRadiusMeters: radius,
        overrideReason: normalizedOverrideReason,
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to submit the manual override.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryArrivalSync(): Promise<void> {
    if (!arrivalPendingSync || submitting) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await retryUnifiedArrivalSync();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to synchronize arrival. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View>
      {arrivalPendingSync ? (
        <View style={styles.locationCard}>
          <Text style={styles.title}>Arrival verified</Text>

          <Text style={styles.messageText}>
            Your arrival has been saved on this device, but it has not been
            confirmed by the server yet.
          </Text>

          {errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            style={[styles.primaryButton, submitting && styles.buttonDisabled]}
            onPress={() => {
              void handleRetryArrivalSync();
            }}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryButtonText}>Retry Arrival Sync</Text>
            )}
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.locationCard}>
            <View style={styles.locationHeader}>
              <View>
                <Text style={styles.title}>Verify arrival</Text>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  isInsideGeofence && styles.statusBadgeSuccess,
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    isInsideGeofence && styles.statusBadgeTextSuccess,
                  ]}
                >
                  {isInsideGeofence ? "In range" : "Not verified"}
                </Text>
              </View>
            </View>

            <Text style={styles.clientName}>{visit.target.clientName}</Text>

            {targetStatus === "cache" ? (
              <View style={styles.messageCard}>
                <Text style={styles.messageText}>
                  Unable to refresh the client location.
                  Using the last saved location for this service visit.
                </Text>
              </View>
            ) : null}

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Allowed radius</Text>

              <Text style={styles.detailValue}>
                {targetReady ? formatFeet(radius) : "Unavailable"}
              </Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Current distance</Text>

              <Text style={styles.detailValue}>
                {currentDistance == null
                  ? "Unavailable"
                  : formatDistanceMeters(currentDistance)}
              </Text>
            </View>

            <View
              style={[
                styles.messageCard,
                isInsideGeofence && styles.messageCardSuccess,
              ]}
            >
              {locationStatus === "loading" ? (
                <ActivityIndicator
                  color="#9c5621"
                  style={styles.messageSpinner}
                />
              ) : null}

              <Text
                style={[
                  styles.messageText,
                  isInsideGeofence && styles.messageTextSuccess,
                ]}
              >
                {getLocationMessage()}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={
                submitting ||
                targetStatus === "loading" ||
                locationStatus === "loading"
              }
              style={({ pressed }) => [
                styles.retryButton,
                (
                  submitting ||
                  targetStatus === "loading" ||
                  locationStatus === "loading"
                ) && styles.buttonDisabled,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => {
                setTargetStatus("loading");
                setTargetError(null);
                setRefreshAttempt((current) => current + 1);
                void retry();
              }}
            >
              <Text style={styles.retryButtonText}>
                Refresh Location
              </Text>
            </Pressable>
          </View>

          {errorMessage ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.primaryButton,
              !canConfirmNormally && styles.buttonDisabled,
              pressed && canConfirmNormally && styles.buttonPressed,
            ]}
            disabled={!canConfirmNormally}
            onPress={() => {
              void handleConfirmArrival();
            }}
          >
            {submitting && !showOverride ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryButtonText}>Confirm Arrival</Text>
            )}
          </Pressable>

          {!showOverride ? (
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.overrideLink,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => {
                setErrorMessage(null);
                setShowOverride(true);
              }}
            >
              <Text style={styles.overrideLinkText}>
                GPS issue? Request manual override
              </Text>
            </Pressable>
          ) : (
            <View style={styles.overrideCard}>
              <Text style={styles.overrideTitle}>Manual arrival override</Text>

              <Text style={styles.overrideDescription}>
                Explain why GPS verification cannot be completed. This reason
                will be saved with the service visit for manager review.
              </Text>

              <TextInput
                editable={!submitting}
                multiline
                numberOfLines={4}
                maxLength={300}
                placeholder="Example: GPS signal is inaccurate inside the underground parking area."
                placeholderTextColor="#a89c8f"
                style={styles.overrideInput}
                textAlignVertical="top"
                value={overrideReason}
                onChangeText={setOverrideReason}
              />

              <Text style={styles.characterHint}>
                At least 10 characters · {overrideReason.length}/300
              </Text>

              <View style={styles.overrideActions}>
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.cancelOverrideButton,
                    pressed && styles.buttonPressed,
                  ]}
                  disabled={submitting}
                  onPress={() => {
                    setShowOverride(false);
                    setOverrideReason("");
                    setErrorMessage(null);
                  }}
                >
                  <Text style={styles.cancelOverrideText}>Cancel</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.submitOverrideButton,
                    !canSubmitOverride && styles.buttonDisabled,
                    pressed && canSubmitOverride && styles.buttonPressed,
                  ]}
                  disabled={!canSubmitOverride}
                  onPress={() => {
                    void handleManualOverride();
                  }}
                >
                  {submitting ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitOverrideText}>
                      Submit Override
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  locationCard: {
    backgroundColor: "#fffdfa",
    borderColor: "#e2d4c0",
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  locationHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    justifyContent: "space-between",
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
    marginTop: 4,
  },
  statusBadge: {
    backgroundColor: "#efe6d8",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusBadgeSuccess: {
    backgroundColor: "#e3efe0",
  },
  statusBadgeText: {
    color: "#8c8076",
    fontSize: 11,
    fontWeight: "700",
  },
  statusBadgeTextSuccess: {
    color: "#3a6b3e",
  },
  clientName: {
    color: "#54392a",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 15,
    marginTop: 16,
  },
  detailRow: {
    alignItems: "center",
    borderTopColor: "#efe6d8",
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  detailLabel: {
    color: "#8c8076",
    fontSize: 13,
  },
  detailValue: {
    color: "#3d2b1f",
    fontSize: 13,
    fontWeight: "600",
  },
  messageCard: {
    alignItems: "flex-start",
    backgroundColor: "#f7eadc",
    borderColor: "#e4cdb4",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    marginTop: 8,
    padding: 13,
  },
  messageCardSuccess: {
    backgroundColor: "#e8f2e5",
    borderColor: "#c8ddc3",
  },
  messageSpinner: {
    marginRight: 9,
    marginTop: 1,
  },
  messageText: {
    color: "#8a5a3c",
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  messageTextSuccess: {
    color: "#3a6b3e",
  },
  retryButton: {
    alignItems: "center",
    borderColor: "#cfae8e",
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 12,
    paddingVertical: 11,
  },
  retryButtonText: {
    color: "#7a3f2c",
    fontSize: 13,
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
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonPressed: {
    opacity: 0.82,
  },
  overrideLink: {
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 17,
  },
  overrideLinkText: {
    color: "#7a3f2c",
    fontSize: 13,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  overrideCard: {
    backgroundColor: "#fffdfa",
    borderColor: "#e2d4c0",
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 18,
    padding: 16,
  },
  overrideTitle: {
    color: "#3d2b1f",
    fontSize: 16,
    fontWeight: "700",
  },
  overrideDescription: {
    color: "#8c8076",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  overrideInput: {
    backgroundColor: "#faf6f0",
    borderColor: "#e2d4c0",
    borderRadius: 10,
    borderWidth: 1,
    color: "#3d2b1f",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 14,
    minHeight: 100,
    padding: 12,
  },
  characterHint: {
    color: "#a89c8f",
    fontSize: 11,
    marginTop: 6,
    textAlign: "right",
  },
  overrideActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  cancelOverrideButton: {
    alignItems: "center",
    borderColor: "#d7c7b5",
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 46,
  },
  cancelOverrideText: {
    color: "#7a3f2c",
    fontSize: 13,
    fontWeight: "700",
  },
  submitOverrideButton: {
    alignItems: "center",
    backgroundColor: "#9c5621",
    borderRadius: 10,
    flex: 1.4,
    justifyContent: "center",
    minHeight: 46,
  },
  submitOverrideText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
  },
});
