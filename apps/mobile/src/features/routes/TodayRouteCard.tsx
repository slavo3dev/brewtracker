import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type {
  RouteDataSource,
  TodayRoute,
  TodayRouteStop,
} from "./route.types";

type Props = {
  routes: TodayRoute[];
  source: RouteDataSource;
  syncedAt: string | null;
  loading: boolean;
  refreshing: boolean;
  errorMessage: string | null;
  warningMessage: string | null;
  onRefresh: () => void;
  onStopPress?: (routeId: string, stop: TodayRouteStop) => void;
};

function formatTime(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatSyncedAt(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function getStatusLabel(status: TodayRouteStop["status"]): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "in_progress":
      return "In progress";
    case "completed":
      return "Completed";
    case "skipped":
      return "Skipped";
    default:
      return status;
  }
}

function StopRow({
  stop,
  onPress,
}: {
  stop: TodayRouteStop;
  onPress?: () => void;
}) {
  const scheduledTime = formatTime(stop.scheduledStartAt);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.stopRow,
        pressed && onPress ? styles.stopRowPressed : null,
      ]}
      disabled={!onPress}
      onPress={onPress}
    >
      <View style={styles.sequenceCircle}>
        <Text style={styles.sequenceText}>{stop.sequenceNumber}</Text>
      </View>

      <View style={styles.stopContent}>
        <View style={styles.stopTitleRow}>
          <Text style={styles.stopTitle}>
            {stop.client.name}
          </Text>

          <Text
            style={[
              styles.status,
              stop.status === "completed"
                ? styles.statusCompleted
                : stop.status === "in_progress"
                  ? styles.statusInProgress
                  : stop.status === "skipped"
                    ? styles.statusSkipped
                    : styles.statusPending,
            ]}
          >
            {getStatusLabel(stop.status)}
          </Text>
        </View>

        {stop.client.address ? (
          <Text style={styles.stopAddress}>
            {stop.client.address}
            {stop.client.city ? `, ${stop.client.city}` : ""}
          </Text>
        ) : null}

        <View style={styles.stopMeta}>
          {scheduledTime ? (
            <Text style={styles.stopMetaText}>{scheduledTime}</Text>
          ) : null}

          <Text style={styles.stopMetaText}>
            {stop.machines.length > 1
              ? `${stop.machines.length} machines assigned`
              : stop.machines.length === 1
                ? (stop.machines[0].machine.name ??
                  stop.machines[0].machine.model ??
                  stop.machines[0].machine.serialNumber ??
                  "Assigned machine")
                : "No machine assigned"}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function TodayRouteCard({
  routes,
  source,
  syncedAt,
  loading,
  refreshing,
  errorMessage,
  warningMessage,
  onRefresh,
  onStopPress,
}: Props) {
  const formattedSyncTime = formatSyncedAt(syncedAt);

  const routeCount = routes.length;

  const stopCount = routes.reduce(
    (total, route) => total + route.stops.length,
    0,
  );

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={styles.title}>Today's Routes</Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh today's routes"
            style={[
              styles.refreshButton,
              refreshing && styles.refreshButtonDisabled,
            ]}
            disabled={refreshing}
            onPress={onRefresh}
          >
            {refreshing ? (
              <ActivityIndicator color="#7a3f2c" size="small" />
            ) : (
              <Text style={styles.refreshText}>Refresh</Text>
            )}
          </Pressable>
        </View>

        <Text style={styles.subtitle}>
          {routeCount} {routeCount === 1 ? "route" : "routes"}
          {" · "}
          {stopCount} {stopCount === 1 ? "stop" : "stops"}
        </Text>
      </View>

      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator color="#7a3f2c" />

          <Text style={styles.stateText}>Loading today&apos;s route…</Text>
        </View>
      ) : null}

      {!loading && errorMessage ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{errorMessage}</Text>

          <Pressable onPress={onRefresh}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && !errorMessage && warningMessage ? (
        <View style={styles.warningCard}>
          <Text style={styles.warningText}>{warningMessage}</Text>
        </View>
      ) : null}

      {/* NEW: No routes */}
      {!loading && !errorMessage && routes.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>No routes assigned today</Text>
          <Text style={styles.emptyText}>
            Contact your manager if you expect scheduled stops.
          </Text>
        </View>
      ) : null}

      {/* NEW: Display all routes */}
      {!loading && !errorMessage
        ? routes.map((route, index) => (
            <View key={route.id} style={styles.routeSection}>
              <View style={styles.routeSectionHeader}>
                <Text style={styles.routeSectionTitle}>
                  Route {index + 1}
                  {" · "}
                  {route.stops.length}{" "}
                  {route.stops.length === 1 ? "stop" : "stops"}
                </Text>

                {route.warehouse ? (
                  <Text style={styles.routeWarehouse}>
                    Starts at {route.warehouse.name}
                  </Text>
                ) : null}
              </View>

              {route.stops.length === 0 ? (
                <Text style={styles.emptyText}>
                  No stops assigned to this route.
                </Text>
              ) : (
                <View style={styles.stops}>
                  {route.stops.map((stop) => (
                    <StopRow
                      key={stop.id}
                      stop={stop}
                      onPress={
                        onStopPress
                          ? () => onStopPress(route.id, stop)
                          : undefined
                      }
                    />
                  ))}
                </View>
              )}
            </View>
          ))
        : null}

      {!loading && source ? (
        <View style={styles.syncFooter}>
          <Text style={styles.syncLabel}>
            {source === "cache" ? "Last saved" : "Last synced"}
          </Text>

          <Text style={styles.syncText}>
            {formattedSyncTime ?? "Time unavailable"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fffdfa",
    borderColor: "#e3d4c0",
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 18,
    overflow: "hidden",
  },
  header: {
    borderBottomColor: "#efe6d8",
    borderBottomWidth: 1,
    padding: 16,
    gap: 6,
  },
  headerTopRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
  },
  title: {
    color: "#2e1d12",
    fontSize: 18,
    fontWeight: "700",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
    minWidth: 0,
  },
  subtitle: {
    color: "#725b48",
    fontSize: 13,
    lineHeight: 19,
  },
  refreshButton: {
    alignItems: "center",
    borderColor: "#d8c8b5",
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    minWidth: 72,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: "100%",
  },
  refreshButtonDisabled: {
    opacity: 0.6,
  },
  refreshText: {
    color: "#7a3f2c",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  stateContainer: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    padding: 24,
  },
  stateText: {
    color: "#8a6f53",
    fontSize: 14,
    marginLeft: 10,
    flexShrink: 1,
  },
  errorCard: {
    alignItems: "center",
    backgroundColor: "#f8e4e1",
    margin: 16,
    padding: 14,
    borderRadius: 12,
  },
  errorText: {
    color: "#9f302d",
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  retryText: {
    color: "#7a3f2c",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 10,
  },
  warningCard: {
    backgroundColor: "#f7eadc",
    borderRadius: 10,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 12,
  },
  warningText: {
    color: "#8a5a3c",
    fontSize: 13,
    lineHeight: 18,
  },
  emptyContainer: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  emptyTitle: {
    color: "#4a2c1a",
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },
  emptyText: {
    color: "#8a6f53",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
    textAlign: "center",
  },
  routeSection: {
    borderTopColor: "#efe6d8",
    borderTopWidth: 1,
    paddingTop: 12,
    paddingBottom: 8,
  },
  routeSectionHeader: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 4,
  },
  routeSectionTitle: {
    color: "#2e1d12",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21,
  },
  routeWarehouse: {
    color: "#725b48",
    fontSize: 13,
    lineHeight: 19,
  },
  stops: {
    paddingHorizontal: 16,
  },
  stopRow: {
    alignItems: "flex-start",
    borderBottomColor: "#efe6d8",
    borderBottomWidth: 1,
    flexDirection: "row",
    paddingVertical: 16,
  },
  stopRowPressed: {
    opacity: 0.7,
  },
  sequenceCircle: {
    alignItems: "center",
    backgroundColor: "#f3e2cf",
    borderRadius: 17,
    height: 34,
    justifyContent: "center",
    marginRight: 12,
    width: 34,
    flexShrink: 0,
  },
  sequenceText: {
    color: "#9c5621",
    fontSize: 14,
    fontWeight: "700",
  },
  stopContent: {
    flex: 1,
    minWidth: 0,
  },
  stopTitleRow: {
    alignItems: "flex-start",
    gap: 6,
  },
  stopTitle: {
    color: "#2e1d12",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 21,
  },
  stopAddress: {
    color: "#725b48",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  stopMeta: {
    gap: 4,
    marginTop: 8,
  },
  stopMetaText: {
    color: "#725b48",
    fontSize: 12,
    lineHeight: 18,
  },
  status: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: "700",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusPending: {
    backgroundColor: "#efe6d8",
    color: "#725b48",
  },
  statusInProgress: {
    backgroundColor: "#f3e2cf",
    color: "#9c5621",
  },
  statusCompleted: {
    backgroundColor: "#e3efe0",
    color: "#3a6b3e",
  },
  statusSkipped: {
    backgroundColor: "#f8e4e1",
    color: "#9f302d",
  },
  syncFooter: {
    borderTopColor: "#efe6d8",
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  syncLabel: {
    color: "#725b48",
    fontSize: 12,
    fontWeight: "600",
  },
  syncText: {
    color: "#725b48",
    fontSize: 12,
    lineHeight: 18,
  },
});