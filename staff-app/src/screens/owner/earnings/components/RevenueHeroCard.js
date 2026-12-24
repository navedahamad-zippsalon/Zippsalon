import { StyleSheet, Text, View } from "react-native";
import HeroCard from "../../../../components/owner/HeroCard";
import HeroStat from "../../../../components/owner/HeroStat";
import BarChart from "../../../../components/owner/BarChart";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatMoney, formatShortMoney } from "../../shared/ownerFormat";
import { buildChartBars } from "../utils/chartHelpers";

// A small green or red badge: "▲ 12%" or "▼ 5%".
// The backend compares with the same dates last month.
function ChangeBadge({ changePercent }) {
  // No comparison available (for example, no sales last month): show nothing.
  if (changePercent === null) {
    return null;
  }

  const wentUp = changePercent >= 0;
  const arrow = wentUp ? "▲" : "▼";

  return (
    <View style={styles.badgeBox}>
      <View style={[styles.badge, wentUp ? styles.badgeUp : styles.badgeDown]}>
        <Text style={[styles.badgeText, wentUp ? styles.badgeTextUp : styles.badgeTextDown]}>
          {arrow} {Math.abs(changePercent)}%
        </Text>
      </View>
      <Text style={styles.badgeNote}>vs last month</Text>
    </View>
  );
}

// The big dark card on Earnings: total collected, a chart, and two small numbers.
export default function RevenueHeroCard({ period, periodLabel, periodData, revenueByDay }) {
  const bars = buildChartBars(revenueByDay, period);

  return (
    <HeroCard
      label={`Collected · ${periodLabel}`}
      amount={formatMoney(periodData.collected)}
      rightContent={<ChangeBadge changePercent={periodData.changePercent} />}
    >
      {/* Only draw the chart when there is more than one day to compare. */}
      {bars.length > 1 && <BarChart bars={bars} />}

      <View style={styles.statsRow}>
        <HeroStat value={formatShortMoney(periodData.stillToCollect)} label="Still to collect" />
        <HeroStat value={formatShortMoney(periodData.refunded)} label="Refunded" />
      </View>
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  statsRow: {
    flexDirection: "row",
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.09)",
  },
  badgeBox: {
    alignItems: "flex-end",
    marginBottom: 6,
  },
  badge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeUp: {
    backgroundColor: "rgba(19, 160, 90, 0.2)",
  },
  badgeDown: {
    backgroundColor: "rgba(229, 72, 77, 0.2)",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "800",
  },
  badgeTextUp: {
    color: "#4ADE80",
  },
  badgeTextDown: {
    color: "#FF8A8E",
  },
  badgeNote: {
    color: ownerColors.heroMuted,
    fontSize: 10,
    marginTop: 4,
  },
});
