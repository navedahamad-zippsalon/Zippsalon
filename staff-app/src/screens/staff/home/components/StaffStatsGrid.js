import { Pressable, StyleSheet, Text, View } from "react-native";
import AppIcon from "../../../../components/AppIcon";
import { homeColors as colors } from "../homeTheme";
import { formatMoney } from "../utils/format";
export default function StaffStatsGrid({
  servicesToday,
  earnedToday,
  upcomingCount,
  rating,
  reviewCount,
  onEarningsPress,
  onSchedulePress,
  onRatingPress
}) {
  return <View style={styles.grid}>
      <StatCard icon="Check" value={servicesToday == null ? "—" : String(servicesToday)} label="Completed today" color={colors.green} background={colors.greenSoft} />
      <StatCard icon="Earnings" value={formatMoney(earnedToday)} label="Earned today" color={colors.primary} background={colors.primarySoft} onPress={onEarningsPress} />
      <StatCard icon="Schedule" value={upcomingCount == null ? "—" : String(upcomingCount)} label="Upcoming" color={colors.blue} background={colors.blueSoft} onPress={onSchedulePress} />
      <StatCard icon="Star" value={reviewCount === 0 ? "New" : rating == null ? "—" : rating.toFixed(1)} label="Your rating" color={colors.amber} background={colors.amberSoft} onPress={onRatingPress} />
    </View>;
}
function StatCard({
  icon,
  value,
  label,
  color,
  background,
  onPress
}) {
  const content = <>
      <View style={[styles.icon, {
      backgroundColor: background
    }]}><AppIcon name={icon} color={color} size={20} /></View>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}{onPress ? "  ›" : ""}</Text>
    </>;
  if (onPress) {
    return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} onPress={onPress} style={({
      pressed
    }) => [styles.card, pressed && styles.pressed]}>{content}</Pressable>;
  }
  return <View style={styles.card}>{content}</View>;
}
const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 28
  },
  card: {
    flexBasis: "45%",
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 17
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14
  },
  value: {
    fontSize: 25,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.6
  },
  label: {
    fontSize: 12,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 5
  },
  pressed: {
    opacity: 0.7
  }
});
