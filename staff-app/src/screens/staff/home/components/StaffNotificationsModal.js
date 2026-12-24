import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import HomeButton from "./HomeButton";
import HomeFeedback from "./HomeFeedback";
import { homeColors as colors } from "../homeTheme";
export default function StaffNotificationsModal({
  visible,
  notifications,
  error,
  actionMessage,
  refreshing,
  markingRead,
  onRetry,
  onMarkRead,
  onClose
}) {
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.heading}>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.subtitle}>Your latest salon updates</Text>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {error && <HomeFeedback title="Notifications unavailable" message={error} onRetry={onRetry} disabled={refreshing} />}
          {actionMessage && <Text style={styles.message} accessibilityLiveRegion="polite">{actionMessage}</Text>}
          {notifications?.some((item) => !item.isRead) && <HomeButton label="Mark all as read" onPress={onMarkRead} loading={markingRead} disabled={refreshing} secondary />}
          {notifications?.length === 0 && !error && <Text style={styles.subtitle}>You're all caught up.</Text>}
          {(notifications || []).map(notification => <View key={notification.id} style={[styles.notification, !notification.isRead && styles.unread]}>
              <Text style={styles.notificationTitle}>{notification.title}</Text>
              <Text style={styles.message}>{notification.message}</Text>
              <Text style={styles.time}>{notification.time}</Text>
            </View>)}
        </ScrollView>
        <View style={styles.footer}><HomeButton label="Back to Home" onPress={onClose} /></View>
      </SafeAreaView>
    </Modal>;
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background
  },
  heading: {
    padding: 24
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: colors.text
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 8
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
    gap: 14
  },
  notification: {
    padding: 20,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border
  },
  unread: { borderColor: colors.primary },
  notificationTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text
  },
  message: {
    fontSize: 13,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 8
  },
  time: {
    fontSize: 11,
    color: colors.primary,
    marginTop: 12
  },
  footer: {
    padding: 24
  }
});
