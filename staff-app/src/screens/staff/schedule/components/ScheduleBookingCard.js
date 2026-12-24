import { Pressable, StyleSheet, Text, View } from "react-native";
import StatusBadge from "../../../../components/StatusBadge";
import { formatMoney } from "../../../../utils/staffFormat";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleBookingCard({ slot, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${slot.customer}, ${slot.service}, ${slot.label}`} onPress={onPress} style={({ pressed }) => [styles.card, slot.status === "IN_PROGRESS" && styles.current, pressed && styles.pressed]}>
      <Text style={styles.time}>{slot.time} – {slot.endTime} · {slot.duration ?? "—"} min</Text>
      <Text style={styles.name}>{slot.customer}</Text>
      <Text style={styles.service}>{slot.service}</Text>
      <View style={styles.footer}><StatusBadge label={slot.label} tone={slot.tone} /><Text style={styles.amount}>{formatMoney(slot.amount)}</Text></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, padding: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 7 },
  current: { borderColor: "#E6BC70", backgroundColor: colors.amberSoft }, time: { fontSize: 10, lineHeight: 17, color: colors.muted },
  name: { fontSize: 15, fontWeight: "700", color: colors.text }, service: { fontSize: 12, lineHeight: 19, color: colors.muted },
  footer: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 5 }, amount: { fontSize: 13, fontWeight: "700", color: colors.text }, pressed: { opacity: 0.7 },
});
