import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppButton from "../../../../components/AppButton";
import { formatMoney } from "../../../../utils/staffFormat";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { earningsDate, statusLabel } from "../utils/earningsHelpers";

export default function EarningsTransactionModal({ transaction, onClose }) {
  return <Modal visible={Boolean(transaction)} animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>COMMISSION DETAILS</Text>
        {transaction && <>
          {transaction.customer && <Text style={styles.title}>{transaction.customer}</Text>}
          {transaction.service && <Text style={styles.service}>{transaction.service}</Text>}
          {transaction.commission !== null && <Text style={styles.amount}>{formatMoney(transaction.commission)}</Text>}
          <View style={styles.card}>
            <Detail label="Transaction date" value={earningsDate(transaction.date)} />
            <Detail label="Recorded revenue" value={transaction.amount !== null ? formatMoney(transaction.amount) : null} />
            <Detail label="Commission rate" value={transaction.rate} />
            <Detail label="Approval status" value={statusLabel(transaction.approvalStatus)} />
            <Detail label="Payout status" value={statusLabel(transaction.payoutStatus)} />
            <Detail label="Payment method" value={statusLabel(transaction.paymentMethod)} />
          </View>
        </>}
      </ScrollView>
      <View style={styles.footer}><AppButton label="Back to earnings" onPress={onClose} secondary /></View>
    </SafeAreaView>
  </Modal>;
}
function Detail({ label, value }) {
  if (value === null || value === undefined || value === "") return null;
  return <View style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background }, content: { padding: 24, gap: 16 }, eyebrow: { fontSize: 10, letterSpacing: 1.5, color: colors.muted, fontWeight: "700" },
  title: { fontSize: 27, fontWeight: "800", color: colors.text }, service: { fontSize: 15, color: colors.muted, lineHeight: 23 }, amount: { fontSize: 34, fontWeight: "800", color: colors.green },
  card: { padding: 20, backgroundColor: colors.surface, borderRadius: 20, gap: 20 }, row: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  label: { color: colors.muted, fontSize: 12 }, value: { color: colors.text, fontSize: 13, fontWeight: "600", flexShrink: 1 }, footer: { padding: 24 },
});
