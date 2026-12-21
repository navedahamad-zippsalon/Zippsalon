import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StarRow } from "../StarRating";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

// The big average rating with a 5-to-1 star breakdown.
// `ratings` is a plain list of numbers, e.g. [5, 4, 5, 3].
export function RatingSummary({ ratings }) {
  if (!ratings.length) return null;

  const total = ratings.length;
  const average = ratings.reduce((sum, r) => sum + r, 0) / total;
  const countFor = (star) => ratings.filter((r) => Math.round(r) === star).length;

  return (
    <LinearGradient colors={[colors.bgShell, colors.primaryDark]} style={styles.card}>
      <View style={styles.left}>
        <Text style={styles.average}>{average.toFixed(1)}</Text>
        <StarRow value={average} size={14} gap={3} />
        <Text style={styles.count}>{total} {total === 1 ? "review" : "reviews"}</Text>
      </View>

      <View style={styles.bars}>
        {[5, 4, 3, 2, 1].map((star) => (
          <View key={star} style={styles.barRow}>
            <Text style={styles.barLabel}>{star}</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(countFor(star) / total) * 100}%` }]} />
            </View>
          </View>
        ))}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 22,
    borderRadius: radius.xl,
    padding: 22,
    marginTop: 14,
  },
  left: { alignItems: "center", gap: 6 },
  average: { ...fonts.headingBold, fontSize: 46, color: colors.white },
  count: { ...fonts.body, fontSize: 11.5, color: colors.onDark },
  bars: { flex: 1, gap: 7 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  barLabel: { ...fonts.bodyBold, fontSize: 11, color: colors.onDark, width: 10 },
  track: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.whiteSoft },
  fill: { height: 5, borderRadius: 3, backgroundColor: colors.gold },
});
