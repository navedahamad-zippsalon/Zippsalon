import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ownerColors, TAB_BAR_SPACE } from "../../../theme/ownerTheme";
import ScreenHeader from "../../../components/owner/ScreenHeader";
import PeriodSelector from "../../../components/owner/PeriodSelector";
import LoadingView from "../../../components/owner/LoadingView";
import ErrorView from "../../../components/owner/ErrorView";
import { useDashboard } from "../shared/useDashboard";
import RevenueHeroCard from "./components/RevenueHeroCard";
import EarningsStats from "./components/EarningsStats";
import ProfitCard from "./components/ProfitCard";
import TopServicesCard from "./components/TopServicesCard";
import StaffPerformanceCard from "./components/StaffPerformanceCard";

// The three periods the owner can pick at the top of the screen.
// "value" is what we send to the backend, "label" is what the owner sees.
const PERIOD_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
];

// The Earnings tab: how much money came in, and where it came from.
export default function OwnerEarningsScreen() {
  // Which period is selected. It starts on "This week".
  const [period, setPeriod] = useState("week");

  // Load the dashboard for that period. When "period" changes, it loads again.
  const { dashboard, isLoading, errorMessage, reload } = useDashboard(period);

  // Find the label of the selected period, e.g. "This week".
  const selectedOption = PERIOD_OPTIONS.find((option) => option.value === period);
  const periodLabel = selectedOption.label;

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isLoading && dashboard !== null} onRefresh={reload} tintColor={ownerColors.primary} />
        }
      >
        <ScreenHeader title="Earnings" subtitle="Money collected from completed payments" />

        <PeriodSelector options={PERIOD_OPTIONS} selectedValue={period} onChange={setPeriod} />

        {isLoading && dashboard === null && <LoadingView message="Loading earnings…" />}

        {errorMessage !== "" && <ErrorView message={errorMessage} onRetry={reload} />}

        {dashboard !== null && (
          <>
            <RevenueHeroCard
              period={period}
              periodLabel={periodLabel}
              periodData={dashboard.period}
              revenueByDay={dashboard.revenueByDay}
            />
            <EarningsStats periodData={dashboard.period} />
            <ProfitCard periodData={dashboard.period} />
            <TopServicesCard services={dashboard.topServices} />
            <StaffPerformanceCard staff={dashboard.topStaff} />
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
    paddingBottom: TAB_BAR_SPACE,
  },
});
