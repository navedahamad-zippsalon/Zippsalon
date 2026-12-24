import { StyleSheet, Text, View } from "react-native";
import { formatMoney } from "../../../../utils/staffFormat";
import { staffColors as colors } from "../../../../theme/staffTheme";

export default function EarningsPayoutCard({ commissions }) {
  if (commissions.paid === null && commissions.pending === null) return null;
  return <View style={styles.card}>
    <Text style={styles.title}>Commission payouts</Text>
    {commissions.month && <Text style={styles.subtitle}>{commissions.month}</Text>}
    {commissions.paid !== null && <View style={styles.row}><Text style={styles.label}>Marked paid</Text><Text style={[styles.value, styles.paid]}>{formatMoney(commissions.paid)}</Text></View>}
    {commissions.pending !== null && <View style={styles.row}><Text style={styles.label}>Pending / processing</Text><Text style={styles.value}>{formatMoney(commissions.pending)}</Text></View>}
    <Text style={styles.note}>Payout status of commission recorded this month.</Text>
  </View>;
}
const styles = StyleSheet.create({
  card: { borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, padding: 20, marginBottom: 24 },
  title: { fontSize: 17, fontWeight: "700", color: colors.text }, subtitle: { color: colors.muted, fontSize: 12, marginTop: 6, marginBottom: 6 },
  row: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10, paddingTop: 17 }, label: { color: colors.muted, fontSize: 13 },
  value: { fontSize: 16, fontWeight: "700", color: colors.text }, paid: { color: colors.green }, note: { marginTop: 18, fontSize: 11, lineHeight: 18, color: colors.muted },
});
