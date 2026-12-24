import { StyleSheet, Text, View } from "react-native";
import { formatMoney } from "../../../../utils/staffFormat";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleSummaryCard({ summary }) {
  return (
    <View style={styles.card}>
      <Metric label="Bookings" value={summary.bookings == null ? "—" : String(summary.bookings)} />
      <Metric label="Booking value" value={formatMoney(summary.value)} />
      <Metric label="Recorded commission" value={formatMoney(summary.recordedCommission)} />
    </View>
  );
}

function Metric({ label, value }) {
  return <View style={styles.metric}><Text style={styles.value}>{value}</Text><Text style={styles.label}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", gap: 8, backgroundColor: colors.surface, borderRadius: 20, paddingVertical: 22, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 20 },
  metric: { flex: 1, alignItems: "center", gap: 7 }, value: { fontSize: 18, fontWeight: "800", color: colors.text }, label: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: "center" },
});
