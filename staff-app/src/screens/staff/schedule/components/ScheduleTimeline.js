import { StyleSheet, Text, View } from "react-native";
import { canChangeStaffSlot } from "../../../../utils/staffSchedule";
import ScheduleBookingCard from "./ScheduleBookingCard";
import ScheduleSlotRow from "./ScheduleSlotRow";
import { scheduleTimelineRows } from "../utils/timelineHelpers";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleTimeline({ schedule, filter, now, disabled, busyId, onOpen, onToggle }) {
  const rows = scheduleTimelineRows(schedule, filter, now);
  return (
    <View>
      <View style={styles.heading}><Text style={styles.title}>Your timeline</Text><Text style={styles.zone}>{schedule.timezone}</Text></View>
      {rows.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>{filter === "all" ? "No schedule entries" : "No matching appointments"}</Text><Text style={styles.description}>{filter !== "all" ? "Choose another filter to view the rest of your day." : !schedule.shift?.working ? "There is no working shift assigned for this date." : ["OFFLINE", "INACTIVE"].includes(schedule.availability.status) ? "Open slots are hidden while you are offline or inactive. Manage your availability from Home." : "There are no appointments or bookable slots to display for this date."}</Text></View>}
      {rows.map((row) => {
        if (row.kind === "now") return <View key={row.id} style={styles.now}><View style={styles.nowDot} /><View style={styles.nowLine} /><Text style={styles.nowText}>Now · {row.time}</Text></View>;
        return (
          <View key={row.id} style={styles.row}>
            <View style={styles.timeColumn}><Text style={styles.time}>{row.kind === "break" ? row.time : row.slot.time}</Text><View style={styles.rail} /></View>
            <View style={styles.content}>
              {row.kind === "break" ? <View style={styles.breakCard}><Text style={styles.breakTitle}>Scheduled break</Text><Text style={styles.description}>{row.time} – {row.endTime}</Text></View>
                : row.slot.bookingId ? <ScheduleBookingCard slot={row.slot} onPress={() => onOpen(row.slot.slotId)} />
                  : <ScheduleSlotRow slot={row.slot} disabled={disabled || !canChangeStaffSlot(row.slot, schedule, now)} busy={busyId === row.slot.slotId} onToggle={() => onToggle(row.slot.slotId)} />}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 18 },
  title: { fontSize: 18, fontWeight: "700", color: colors.text }, zone: { fontSize: 10, color: colors.muted },
  row: { flexDirection: "row", gap: 10 }, timeColumn: { width: 58, alignItems: "center" }, time: { fontSize: 10, lineHeight: 17, color: colors.muted, marginTop: 5 },
  rail: { width: 1, flex: 1, minHeight: 18, backgroundColor: colors.border, marginTop: 8 }, content: { flex: 1, paddingBottom: 14 },
  empty: { backgroundColor: colors.surface, padding: 24, borderRadius: 20, gap: 10 }, emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.text }, description: { fontSize: 12, color: colors.muted, lineHeight: 20 },
  breakCard: { backgroundColor: colors.primarySoft, borderRadius: 16, padding: 16, gap: 5 }, breakTitle: { fontSize: 13, fontWeight: "700", color: colors.primary },
  now: { flexDirection: "row", alignItems: "center", gap: 7, marginVertical: 12 }, nowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary }, nowLine: { flex: 1, height: 1, backgroundColor: colors.primary }, nowText: { fontSize: 10, color: colors.primary, fontWeight: "700" },
});
