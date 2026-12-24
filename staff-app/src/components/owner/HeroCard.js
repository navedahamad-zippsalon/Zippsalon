import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// The big dark card at the top of a screen.
// It shows one important amount (for example "Collected today ₹4,500")
// and anything else we put inside it (charts, small stats, buttons).
export default function HeroCard({ label, amount, rightContent, children }) {
  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.amount}>{amount}</Text>
        </View>

        {rightContent}
      </View>

      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ownerColors.ink,
    borderRadius: 28,
    padding: 18,
    marginBottom: 14,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  label: {
    color: ownerColors.heroMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  amount: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "800",
    marginTop: 2,
  },
});
