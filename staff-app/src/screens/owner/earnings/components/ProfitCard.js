import { StyleSheet, Text, View } from "react-native";
import Card from "../../../../components/owner/Card";
import SectionTitle from "../../../../components/owner/SectionTitle";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatMoney } from "../../shared/ownerFormat";

// One line with a label on the left and an amount on the right.
function MoneyLine({ label, amount, color, isBold }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.label, isBold && styles.bold]}>{label}</Text>
      <Text style={[styles.amount, { color: color }, isBold && styles.bold]}>{formatMoney(amount)}</Text>
    </View>
  );
}

// A simple sum:  Sales − Expenses = Approx. profit
export default function ProfitCard({ periodData }) {
  return (
    <Card>
      <SectionTitle title="Profit snapshot" />

      <MoneyLine label="Sales" amount={periodData.sales} color={ownerColors.ink} />
      <MoneyLine label="Expenses" amount={periodData.expenses} color={ownerColors.danger} />

      <View style={styles.divider} />

      <MoneyLine label="Approx. profit" amount={periodData.approximateProfit} color={ownerColors.success} isBold />

      <Text style={styles.note}>Based on the expenses recorded for this period.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  label: {
    fontSize: 14,
    color: ownerColors.muted,
  },
  amount: {
    fontSize: 14,
    fontWeight: "700",
  },
  bold: {
    fontSize: 16,
    fontWeight: "800",
    color: ownerColors.ink,
  },
  divider: {
    height: 1,
    backgroundColor: ownerColors.line,
    marginVertical: 6,
  },
  note: {
    fontSize: 11,
    color: ownerColors.muted,
    marginTop: 8,
  },
});
