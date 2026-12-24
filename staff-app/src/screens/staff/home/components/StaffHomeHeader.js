import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import AppIcon from "../../../../components/AppIcon";
import { homeColors as colors } from "../homeTheme";
import { getGreeting, getInitials } from "../utils/format";
export default function StaffHomeHeader({
  staff,
  today,
  hasUnread,
  onNotificationsPress,
  onProfilePress
}) {
  const [failedAvatar, setFailedAvatar] = useState(null);
  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.eyebrow}>YOUR DAY AT ZIPPSALON</Text>
        <View style={styles.actions}>
          <Pressable
            style={styles.notificationButton}
            onPress={onNotificationsPress}
            accessibilityRole="button"
            accessibilityLabel={hasUnread ? "Notifications, unread updates" : "Notifications"}
          >
            <AppIcon name="Notifications" size={22} color={colors.text} />
            {hasUnread && <View style={styles.unreadDot} />}
          </Pressable>
          <Pressable
            style={styles.avatar}
            onPress={onProfilePress}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
          >
            {staff.avatar && failedAvatar !== staff.avatar ? (
              <Image source={{ uri: staff.avatar }} style={styles.avatar} onError={() => setFailedAvatar(staff.avatar)} />
            ) : <Text style={styles.initials}>{getInitials(staff.name)}</Text>}
          </Pressable>
        </View>
      </View>
      <Text style={styles.greeting}>{getGreeting(today)},</Text>
      <Text style={styles.name}>{staff.name.split(" ")[0]} <Text style={styles.sparkle}>✦</Text></Text>
      <Text style={styles.subtitle}>{[staff.designation, staff.salon].filter(Boolean).join(" · ")}</Text>
      <Text style={styles.date}>{today.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Asia/Kolkata"
      })}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    marginBottom: 24
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 16
  },
  eyebrow: {
    flex: 1,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
    color: colors.muted
  },
  unreadDot: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.surface
  },
  sparkle: {
    color: colors.primary,
    fontSize: 27
  },
  date: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 12
  },
  greeting: {
    fontSize: 14,
    color: colors.muted,
    marginBottom: 4
  },
  name: {
    fontSize: 34,
    fontWeight: "800",
    color: colors.text
  },
  subtitle: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 6,
    lineHeight: 20
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  initials: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.primary
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  notificationButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center"
  }
});
