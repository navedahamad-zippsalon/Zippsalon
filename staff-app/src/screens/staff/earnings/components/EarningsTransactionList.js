import { StyleSheet, Text, View } from "react-native";
import { staffColors as colors } from "../../../../theme/staffTheme";
import EarningsTransactionCard from "./EarningsTransactionCard";

export default function EarningsTransactionList({ transactions, onOpen }) {
  return <View>
    <Text style={styles.title}>Recent earnings</Text>
    <Text style={styles.note}>Latest commission records across all dates, up to 50 entries. Period totals include all records in their range.</Text>
    {transactions.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>No commission recorded yet</Text><Text style={styles.note}>Your recorded service commissions will appear here.</Text></View>
      : transactions.map((transaction) => <EarningsTransactionCard key={transaction.id} transaction={transaction} onOpen={onOpen} />)}
  </View>;
}
const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: "700", color: colors.text }, note: { color: colors.muted, fontSize: 12, lineHeight: 19, marginTop: 8, marginBottom: 16 },
  empty: { backgroundColor: colors.surface, padding: 24, borderRadius: 20 }, emptyTitle: { fontSize: 15, color: colors.text, fontWeight: "600" },
});
