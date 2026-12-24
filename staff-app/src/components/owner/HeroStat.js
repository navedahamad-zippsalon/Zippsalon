import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// One small number with a label underneath, used inside the dark HeroCard.
// Example:  ₹1,200
//           Cash
export default function HeroStat({ value, label }) {
  return (
    <View style={styles.box}>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1, // each HeroStat takes an equal share of the row
  },
  value: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  label: {
    color: ownerColors.heroMuted,
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },
});
