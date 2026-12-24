import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, AppState, RefreshControl, ScrollView, Text } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import RequestFeedback from "../../../components/RequestFeedback";
import { staffColors as colors } from "../../../theme/staffTheme";
import { StaffProfileProvider, useStaffProfile } from "./context/StaffProfileContext";
import ProfileHeader from "./components/ProfileHeader";
import ProfileInformationCard from "./components/ProfileInformationCard";
import ProfileStatsCard from "./components/ProfileStatsCard";
import ProfileMenu from "./components/ProfileMenu";
import ProfileEditModal from "./components/ProfileEditModal";
import ProfileReviewsModal from "./components/ProfileReviewsModal";
import ProfileAttendanceModal from "./components/ProfileAttendanceModal";
import ProfileBankDetailsModal from "./components/ProfileBankDetailsModal";
import { profileStyles as styles } from "./components/ProfileUi";

export default function StaffProfileScreen() {
  return <StaffProfileProvider><ProfileContent /></StaffProfileProvider>;
}
function ProfileContent() {
  const state = useStaffProfile();
  const { refresh } = state;
  const [view, setView] = useState(null);
  useFocusEffect(useCallback(() => {
    refresh();
    const subscription = AppState.addEventListener("change", (next) => { if (next === "active") refresh(); });
    return () => subscription.remove();
  }, [refresh]));
  function open(key) {
    state.clearFeedback();
    setView(key);
    if (["reviews", "attendance", "bank"].includes(key)) state.load(key);
  }
  function logout() {
    Alert.alert("Log out?", "You will need to sign in again to use your account.", [{ text: "Cancel", style: "cancel" }, { text: "Log out", onPress: state.logout }]);
  }
  return <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={Boolean(state.loading.profile && state.profile)} enabled={!state.busy} onRefresh={refresh} tintColor={colors.primary} />}>
      <Text style={[styles.heading, { fontSize: 28 }]}>Profile</Text>
      {state.notice && <Text style={styles.text} accessibilityLiveRegion="polite">{state.notice}</Text>}
      {state.actionError && <RequestFeedback title="Account update" message={state.actionError} />}
      {state.errors.profile && <RequestFeedback title="Could not load profile" message={state.errors.profile} onRetry={refresh} disabled={state.loading.profile} />}
      {!state.profile && !state.errors.profile && <ActivityIndicator size="large" color={colors.primary} />}
      {state.profile && <>
        <ProfileHeader key={state.profile.avatar || "initials"} profile={state.profile} onEdit={() => open("edit")} disabled={Boolean(state.busy || state.loading.profile)} />
        <ProfileInformationCard profile={state.profile} />
        <ProfileStatsCard profile={state.profile} />
      </>}
      <ProfileMenu onOpen={open} onLogout={logout} disabled={Boolean(state.busy)} />
    </ScrollView>
    {view === "edit" && state.profile && <ProfileEditModal profile={state.profile} onClose={() => setView(null)} />}
    {view === "reviews" && <ProfileReviewsModal onClose={() => setView(null)} />}
    {view === "attendance" && <ProfileAttendanceModal onClose={() => setView(null)} />}
    {view === "bank" && <ProfileBankDetailsModal onClose={() => setView(null)} />}
  </SafeAreaView>;
}
