import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StaffHomeProvider, useStaffHome } from "./context/StaffHomeContext";
import StaffHomeHeader from "./components/StaffHomeHeader";
import StaffAvailabilityCard from "./components/StaffAvailabilityCard";
import StaffAttendanceCard from "./components/StaffAttendanceCard";
import StaffAppointmentCard from "./components/StaffAppointmentCard";
import StaffStatsGrid from "./components/StaffStatsGrid";
import StaffScheduleList from "./components/StaffScheduleList";
import StaffNotificationsModal from "./components/StaffNotificationsModal";
import HomeFeedback from "./components/HomeFeedback";
import { homeColors as colors } from "./homeTheme";
import { formatMoney } from "./utils/format";
import { getHomeDateKey } from "./utils/homeAdapters";

export default function StaffHomeScreen({ navigation }) {
  return (
    <StaffHomeProvider>
      <StaffHomeContent navigation={navigation} />
    </StaffHomeProvider>
  );
}

function StaffHomeContent({ navigation }) {
  const home = useStaffHome();
  const { refreshHome } = home;
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const attendance = home.dashboard?.attendance;
  const isClockedIn = Boolean(attendance?.clockedInAt && !attendance.clockedOutAt);
  const today = new Date();

  useFocusEffect(useCallback(() => {
    let currentDay = getHomeDateKey();
    refreshHome();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        currentDay = getHomeDateKey();
        refreshHome();
      }
    });
    const timer = setInterval(() => {
      const nextDay = getHomeDateKey();
      if (nextDay !== currentDay) {
        currentDay = nextDay;
        refreshHome();
      }
    }, 60000);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [refreshHome]));

  function handleClockPress() {
    if (!isClockedIn) {
      home.checkIn();
      return;
    }
    if (!attendance.canCheckOut) {
      Alert.alert("Appointments remain", "Resolve remaining appointments before clocking out.");
      return;
    }
    Alert.alert("Clock out?", "Your availability will switch to Offline.", [
      { text: "Stay clocked in", style: "cancel" },
      { text: "Clock out", onPress: home.checkOut },
    ]);
  }

  function handleAvailabilityChange(nextIsActive) {
    if (isClockedIn) home.changeAvailability(nextIsActive ? "ACTIVE" : "INACTIVE");
  }

  function handleAppointmentPress(appointment) {
    Alert.alert(appointment.customer,
      [appointment.service, appointment.time, "Service total: " + formatMoney(appointment.amount), "Status: " + appointment.label].join("\n"));
  }

  function handleRatingPress() {
    const profile = home.profile;
    if (!profile || profile.reviewCount === null) return;
    const message = profile.reviewCount === 0 ? "No client reviews yet."
      : profile.rating === null ? "Your rating is currently unavailable."
      : profile.rating.toFixed(1) + " out of 5, based on " + profile.reviewCount + " client reviews.";
    Alert.alert("Your rating", message);
  }

  function handleCompleteService() {
    const appointment = home.featuredAppointment;
    if (!appointment) return;
    Alert.alert("Complete service?", "This will mark the appointment as completed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Complete", onPress: () => home.completeService(appointment.id) },
    ]);
  }

  if (home.initialLoading) {
    return (
      <SafeAreaView style={styles.loading} edges={["top", "left", "right"]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading your day…</Text>
      </SafeAreaView>
    );
  }

  const sectionNames = { profile: "Staff profile", dashboard: "Today's summary", appointments: "Today's appointments", earnings: "Earnings", notifications: "Notifications" };
  const appointmentActionsDisabled = Boolean(!home.dashboard || home.busyAction || home.refreshing || home.errors.appointments || home.errors.dashboard || home.loadedDate !== getHomeDateKey() || (!isClockedIn && home.featuredAppointment?.status !== "IN_PROGRESS"));

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={home.refreshing} onRefresh={refreshHome} tintColor={colors.primary} />}
      >
        {home.profile && (
          <StaffHomeHeader
            staff={home.profile} today={today} hasUnread={home.hasUnreadNotifications}
            onNotificationsPress={() => setNotificationsVisible(true)}
            onProfilePress={() => navigation.navigate("Profile")}
          />
        )}
        {Object.entries(home.errors).filter(([, message]) => Boolean(message)).map(([section, message]) => (
          <HomeFeedback key={section} title={sectionNames[section]} message={message} onRetry={refreshHome} disabled={home.refreshing} />
        ))}
        {home.actionMessage && <HomeFeedback title="Appointment or notification update" message={home.actionMessage} onRetry={refreshHome} disabled={home.refreshing} />}
        {home.dashboard && <StaffAvailabilityCard
          isClockedIn={isClockedIn} isActive={home.dashboard.availabilityStatus === "ACTIVE"}
          availabilityStatus={home.dashboard.availabilityStatus}
          loading={home.busyAction === "availability"}
          disabled={Boolean(home.busyAction || home.refreshing || home.errors.dashboard)}
          isInService={Boolean(home.currentAppointment)}
          onAvailabilityChange={handleAvailabilityChange}
        />}
        {attendance && <StaffAttendanceCard
          attendance={attendance} isClockedIn={isClockedIn}
          branch={home.dashboard.branchName} onClockPress={handleClockPress}
          loading={home.busyAction === "attendance"}
          disabledReason={!isClockedIn && !attendance.clockedOutAt && !home.dashboard.shift?.working ? "No working shift is assigned for today. Contact your salon manager." : null}
          disabled={Boolean(home.busyAction || home.refreshing || home.errors.dashboard || attendance.clockedOutAt || (!isClockedIn && !home.dashboard.shift?.working) || (isClockedIn && !attendance.canCheckOut))}
        />}
        {home.appointments !== null && (
          <StaffAppointmentCard
            appointment={home.featuredAppointment}
            loading={Boolean(home.updatingBookingId)}
            disabled={appointmentActionsDisabled}
            onStart={() => home.startService(home.featuredAppointment.id)}
            onComplete={handleCompleteService}
          />
        )}
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Your day in numbers</Text>
          <Text style={styles.sectionSubtitle}>A little progress, one client at a time</Text>
        </View>
        <StaffStatsGrid
          servicesToday={home.servicesToday}
          earnedToday={home.earnings?.earnedToday}
          upcomingCount={home.upcomingCount}
          rating={home.profile?.rating}
          reviewCount={home.profile?.reviewCount}
          onEarningsPress={() => navigation.navigate("Earnings")}
          onSchedulePress={() => navigation.navigate("Schedule", { date: getHomeDateKey(), requestId: Date.now() })}
          onRatingPress={handleRatingPress}
        />
        {home.appointments !== null && (
          <StaffScheduleList appointments={home.appointments} onViewAll={() => navigation.navigate("Schedule", { date: getHomeDateKey(), requestId: Date.now() })} onAppointmentPress={handleAppointmentPress} />
        )}
        <Text style={styles.footer}>Every great appointment starts with you.</Text>
      </ScrollView>
      <StaffNotificationsModal
        visible={notificationsVisible}
        notifications={home.notifications}
        error={home.errors.notifications}
        actionMessage={home.actionMessage}
        refreshing={home.refreshing}
        markingRead={home.markingNotificationsRead}
        onRetry={refreshHome}
        onMarkRead={home.markNotificationsRead}
        onClose={() => setNotificationsVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", gap: 16 },
  loadingText: { color: colors.muted, fontSize: 14 },
  content: { padding: 20, paddingBottom: 32 },
  sectionHeading: { marginBottom: 16 },
  sectionTitle: { fontSize: 19, fontWeight: "700", color: colors.text },
  sectionSubtitle: { fontSize: 12, color: colors.muted, marginTop: 5 },
  footer: { fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 24, lineHeight: 18 },
});
