import { Pressable, StyleSheet, Text, View } from "react-native";
import StatusBadge from "../../../../components/StatusBadge";
import { formatMoney } from "../../../../utils/staffFormat";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { earningsDate, payoutTone, statusLabel } from "../utils/earningsHelpers";

export default function EarningsTransactionCard({ transaction, onOpen }) {
  const date = earningsDate(transaction.date);
  return <Pressable accessibilityRole="button" accessibilityLabel={`View commission details${transaction.customer ? ` for ${transaction.customer}` : ""}`} onPress={() => onOpen(transaction.id)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.top}>
      <View style={styles.details}>
        {transaction.customer && <Text style={styles.name}>{transaction.customer}</Text>}
        {transaction.service && <Text style={styles.service}>{transaction.service}</Text>}
        {date && <Text style={styles.date}>{date}</Text>}
      </View>
      {transaction.commission !== null && <Text style={styles.amount}>{formatMoney(transaction.commission)}</Text>}
    </View>
    {transaction.payoutStatus && <StatusBadge label={statusLabel(transaction.payoutStatus)} tone={payoutTone(transaction.payoutStatus)} />}
  </Pressable>;
}
const styles = StyleSheet.create({
  card: { padding: 18, backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, gap: 12, marginBottom: 10 }, pressed: { opacity: 0.7 },
  top: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "space-between" }, details: { flex: 1, minWidth: 140, gap: 5 }, name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  service: { color: colors.muted, fontSize: 12, lineHeight: 18 }, date: { color: colors.muted, fontSize: 11 }, amount: { color: colors.green, fontSize: 17, fontWeight: "700" },
});
