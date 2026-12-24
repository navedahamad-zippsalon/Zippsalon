import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../../hooks/useAuth";
import { ownerColors, TAB_BAR_SPACE } from "../../../theme/ownerTheme";
import ScreenHeader from "../../../components/owner/ScreenHeader";
import Avatar from "../../../components/owner/Avatar";
import LoadingView from "../../../components/owner/LoadingView";
import ErrorView from "../../../components/owner/ErrorView";
import { useDashboard } from "../shared/useDashboard";
import { getFirstName, getGreeting, getTodayLabel } from "../shared/ownerFormat";
import TodayMoneyCard from "./components/TodayMoneyCard";
import TodayStats from "./components/TodayStats";
import UpcomingAppointments from "./components/UpcomingAppointments";

// The first screen the owner sees after logging in: a quick picture of today.
export default function OwnerHomeScreen({ navigation }) {
  const { user, signOut } = useAuth();

  // Load today's dashboard numbers from the backend.
  const { dashboard, isLoading, errorMessage, reload } = useDashboard("today");

  // Use the name from the dashboard, or from the login, or just "there".
  const fullName = dashboard?.ownerName || user?.firstName || "";
  const firstName = getFirstName(fullName) || "there";

  // Tapping the round profile picture asks if the owner wants to sign out.
  function handleProfilePress() {
    Alert.alert("Sign out", "Do you want to sign out of ZippSalon?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: signOut },
    ]);
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        // Pull down to refresh. We show the spinner only when we already have data.
        refreshControl={
          <RefreshControl refreshing={isLoading && dashboard !== null} onRefresh={reload} tintColor={ownerColors.primary} />
        }
      >
        <ScreenHeader
          smallText={`${getGreeting()},`}
          title={firstName}
          subtitle={getTodayLabel()}
          rightContent={
            <Pressable onPress={handleProfilePress} accessibilityRole="button" accessibilityLabel="Profile and sign out">
              <Avatar name={fullName} size={44} backgroundColor={ownerColors.ink} />
            </Pressable>
          }
        />

        {/* First load: nothing to show yet, so show a spinner. */}
        {isLoading && dashboard === null && <LoadingView message="Loading today's numbers…" />}

        {/* Something went wrong: explain it and offer "Try again". */}
        {errorMessage !== "" && <ErrorView message={errorMessage} onRetry={reload} />}

        {/* The data has arrived: show the cards. */}
        {dashboard !== null && (
          <>
            <TodayMoneyCard
              today={dashboard.today}
              thisMonthCollected={dashboard.thisMonthCollected}
              onSeeEarnings={() => navigation.navigate("Earnings")}
            />
            <TodayStats today={dashboard.today} staff={dashboard.staff} />
            <UpcomingAppointments appointments={dashboard.upcomingToday} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: ownerColors.background,
  },
  content: {
    padding: 20,
    paddingBottom: TAB_BAR_SPACE, // room for the floating tab bar
  },
});
