import { useCallback, useState } from "react";
import { ActivityIndicator, AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import RequestFeedback from "../../../components/RequestFeedback";
import { staffColors as colors } from "../../../theme/staffTheme";
import { StaffEarningsProvider, useStaffEarnings } from "./context/StaffEarningsContext";
import EarningsHeader from "./components/EarningsHeader";
import EarningsSummaryCard from "./components/EarningsSummaryCard";
import EarningsPayoutCard from "./components/EarningsPayoutCard";
import EarningsTransactionList from "./components/EarningsTransactionList";
import EarningsTransactionModal from "./components/EarningsTransactionModal";

export default function StaffEarningsScreen() {
  return <StaffEarningsProvider><StaffEarningsContent /></StaffEarningsProvider>;
}

function StaffEarningsContent() {
  const { earnings, commissions, errors, loading, period, setPeriod, refresh } = useStaffEarnings();
  const [selectedId, setSelectedId] = useState(null);
  const selected = earnings?.transactions.find((item) => item.id === selectedId);
  useFocusEffect(useCallback(() => {
    refresh();
    const subscription = AppState.addEventListener("change", (status) => { if (status === "active") refresh(); });
    return () => subscription.remove();
  }, [refresh]));

  const hasData = Boolean(earnings || commissions);
  return <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={loading && hasData} onRefresh={refresh} tintColor={colors.primary} />}>
      <EarningsHeader rate={earnings?.rate} />
      {loading && !hasData && <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.note}>Loading your earnings…</Text></View>}
      {errors.earnings && <RequestFeedback title="Earnings unavailable" message={errors.earnings} onRetry={refresh} disabled={loading} />}
      {earnings && <EarningsSummaryCard earnings={earnings} period={period} onSelect={setPeriod} />}
      {errors.commissions && <RequestFeedback title="Payout information unavailable" message={errors.commissions} onRetry={refresh} disabled={loading} />}
      {commissions && <EarningsPayoutCard commissions={commissions} />}
      {earnings && <EarningsTransactionList transactions={earnings.transactions} onOpen={setSelectedId} />}
    </ScrollView>
    <EarningsTransactionModal transaction={selected} onClose={() => setSelectedId(null)} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background }, content: { padding: 20, paddingBottom: 32 },
  loading: { paddingVertical: 60, gap: 18, alignItems: "center" }, note: { color: colors.muted, fontSize: 13 },
});
