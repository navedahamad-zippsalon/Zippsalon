import { StyleSheet, Text, View } from "react-native";
import StatusBadge from "../../../../components/StatusBadge";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleHeader({ schedule }) {
  const shift = schedule?.shift;
  return (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>PLAN YOUR DAY</Text>
      <Text style={styles.title}>My schedule</Text>
      {schedule?.staffName && <Text style={styles.name}>{schedule.staffName}</Text>}
      <View style={styles.shiftRow}>
        <Text style={styles.detail}>{shift?.working ? `Shift ${shift.startTime} – ${shift.endTime}` : schedule ? "No working shift on this date" : "Your appointments and availability"}</Text>
        {schedule && <StatusBadge label={schedule.availability.status || "Unavailable"} tone={schedule.availability.status === "ACTIVE" ? "green" : "muted"} />}
      </View>
      {shift?.breakStartTime && <Text style={styles.detail}>Break {shift.breakStartTime} – {shift.breakEndTime}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { marginBottom: 22, gap: 8 },
  eyebrow: { color: colors.muted, fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  title: { fontSize: 32, fontWeight: "800", color: colors.text, letterSpacing: -0.8 },
  name: { color: colors.muted, fontSize: 14 },
  shiftRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  detail: { color: colors.muted, fontSize: 12, lineHeight: 20 },
});
