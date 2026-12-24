import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A very simple bar chart made only from Views (boxes). No chart library needed.
//
// bars -> list of { key, label, amount }
// The last bar is "today", so we colour it bright lime.
export default function BarChart({ bars }) {
  // Find the biggest amount, so the tallest bar fills the whole height.
  // We use at least 1 so we never divide by zero.
  const amounts = bars.map((bar) => bar.amount);
  const biggestAmount = Math.max(...amounts, 1);

  // A month has ~30 bars, too many labels to fit. Then we show every 5th label only.
  const labelStep = bars.length > 10 ? 5 : 1;

  return (
    <View style={styles.chart}>
      {bars.map((bar, index) => {
        const isLastBar = index === bars.length - 1;
        const showLabel = index % labelStep === 0 || isLastBar;

        // How tall this bar is, as a percentage of the tallest bar.
        // We keep a tiny 3% minimum so days with ₹0 still show a small line.
        const heightPercent = Math.max((bar.amount / biggestAmount) * 100, 3);

        return (
          <View key={bar.key} style={styles.column}>
            <View style={styles.barArea}>
              <View style={[styles.bar, { height: `${heightPercent}%` }, isLastBar && styles.todayBar]} />
            </View>

            <Text style={styles.label}>{showLabel ? bar.label : ""}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chart: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginTop: 16,
  },
  column: {
    flex: 1, // all bars share the width equally
    alignItems: "center",
  },
  barArea: {
    height: 90,
    width: "100%",
    justifyContent: "flex-end", // bars grow upwards from the bottom
    paddingHorizontal: 2,
  },
  bar: {
    width: "100%",
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
  },
  todayBar: {
    backgroundColor: ownerColors.lime,
  },
  label: {
    fontSize: 10,
    color: ownerColors.heroMuted,
    marginTop: 6,
  },
});
