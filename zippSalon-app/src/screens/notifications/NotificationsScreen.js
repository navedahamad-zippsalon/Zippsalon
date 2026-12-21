import { useCallback, useEffect, useRef } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Screen } from "../../components/Screen";
import { TopBar } from "../../components/TopBar";
import { Icon } from "../../components/Icon";
import { EmptyState, ErrorState, Skeleton } from "../../components/States";
import { notificationsApi } from "../../api/notifications";
import { routeFromPush } from "../../navigation/ref";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

function NotificationSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      {[0, 1, 2, 3].map((idx) => (
        <View key={idx} style={styles.row}>
          <Skeleton width={40} height={40} borderRadius={20} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="88%" height={14} borderRadius={radius.sm} />
            <Skeleton width="35%" height={11} borderRadius={radius.sm} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function NotificationsScreen() {
  const queryClient = useQueryClient();
  const hasMarkedRef = useRef(false);

  const {
    data: items = [],
    isLoading,
    isError,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["customer", "notifications"],
    queryFn: notificationsApi.list,
  });

  const { mutate: markAllRead } = useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSuccess: () => {
      queryClient.setQueryData(["customer", "notifications"], (prev) =>
        Array.isArray(prev) ? prev.map((n) => ({ ...n, unread: false })) : prev
      );
      queryClient.invalidateQueries({ queryKey: ["customer", "home"] });
    },
  });

  const hasUnread = items.some((n) => n.unread);

  useFocusEffect(
    useCallback(() => {
      hasMarkedRef.current = false;
    }, [])
  );

  useEffect(() => {
    if (hasUnread && !hasMarkedRef.current) {
      hasMarkedRef.current = true;
      markAllRead();
    }
  }, [hasUnread, markAllRead]);

  const handlePress = (item) => {
    if (item.unread) {
      notificationsApi.markRead(item.id).catch(() => {});
    }
    if (item.data) {
      routeFromPush(item.data);
    }
  };

  return (
    <Screen refreshing={isRefetching} onRefresh={refetch}>
      <TopBar title="Notifications" />

      {isLoading ? (
        <NotificationSkeleton />
      ) : isError ? (
        <ErrorState
          title="Couldn't load notifications"
          message="Please check your connection and try again."
          onRetry={refetch}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Icon name="notification" size={28} color={colors.primary} />}
          title="You are all caught up"
          message="Booking updates, wallet credits, and salon offers will show up here."
        />
      ) : (
        items.map((n) => (
          <Pressable
            key={n.id}
            onPress={() => handlePress(n)}
            disabled={!n.data}
            style={({ pressed }) => [
              styles.row,
              n.unread && styles.rowUnread,
              pressed && n.data && styles.rowPressed,
            ]}
          >
            <View style={styles.ic}>
              <Icon name={n.icon} size={18} color={colors.primary} />
            </View>
            <View style={styles.body}>
              <Text style={styles.text}>{n.text}</Text>
              {n.time ? <Text style={styles.time}>{n.time}</Text> : null}
            </View>
            {n.unread ? <View style={styles.dot} /> : null}
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeletonWrap: {
    paddingTop: 4,
  },
  row: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  rowUnread: {
    backgroundColor: colors.primaryTint,
  },
  rowPressed: {
    backgroundColor: colors.surface2,
  },
  ic: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  icText: {
    fontSize: 18,
  },
  body: {
    flex: 1,
  },
  text: {
    ...fonts.bodyBold,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
  },
  time: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 3,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.rose,
  },
});
