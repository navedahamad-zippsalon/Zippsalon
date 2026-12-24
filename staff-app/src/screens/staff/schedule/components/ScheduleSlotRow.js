import { ActivityIndicator, StyleSheet, Switch, Text, View } from "react-native";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleSlotRow({ slot, disabled, busy, onToggle }) {
  const blocked = slot.slotStatus === "BLOCKED";
  return (
    <View style={[styles.card, blocked && styles.blocked]}>
      <View style={styles.details}><Text style={styles.title}>{blocked ? "Blocked by you" : slot.slotStatus === "OPEN" ? "Open slot" : "Unavailable"}</Text><Text style={styles.subtitle}>{slot.time} – {slot.endTime}</Text></View>
      {busy ? <ActivityIndicator color={colors.primary} /> : <Switch accessibilityLabel={`${blocked ? "Reopen" : "Block"} slot at ${slot.time}`} value={slot.isEnabled} disabled={disabled} onValueChange={onToggle} trackColor={{ false: "#D7CDAD", true: "#C9BEFA" }} thumbColor={slot.isEnabled ? colors.primary : colors.surface} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.greenSoft, borderWidth: 1, borderColor: "#D5EBDD" },
  blocked: { backgroundColor: colors.amberSoft, borderColor: "#EDDFBE" }, details: { flex: 1 }, title: { fontSize: 13, color: colors.text, fontWeight: "600" }, subtitle: { fontSize: 10, color: colors.muted, marginTop: 5 },
});
