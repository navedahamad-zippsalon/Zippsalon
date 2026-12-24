import { Pressable, StyleSheet, Text, View } from "react-native";
import AppIcon from "../../../../components/AppIcon";
import HeroCard from "../../../../components/owner/HeroCard";
import HeroStat from "../../../../components/owner/HeroStat";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatMoney, formatShortMoney } from "../../shared/ownerFormat";

// The big dark card on Home: how much money was collected today.
export default function TodayMoneyCard({ today, thisMonthCollected, onSeeEarnings }) {
  return (
    <HeroCard label="Collected today" amount={formatMoney(today.collected)}>
      {/* Three small numbers in one row. */}
      <View style={styles.statsRow}>
        <HeroStat value={formatShortMoney(today.cash)} label="Cash" />
        <HeroStat value={formatShortMoney(today.upi)} label="UPI" />
        <HeroStat value={formatShortMoney(thisMonthCollected)} label="This month" />
      </View>

      {/* A link that opens the Earnings tab. */}
      <Pressable style={styles.link} onPress={onSeeEarnings} accessibilityRole="button">
        <Text style={styles.linkText}>See full earnings</Text>
        <AppIcon name="ArrowRight" size={16} color={ownerColors.lime} />
      </Pressable>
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
  link: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
  },
  linkText: {
    color: ownerColors.lime,
    fontWeight: "700",
    fontSize: 13,
    marginRight: 6,
  },
});
