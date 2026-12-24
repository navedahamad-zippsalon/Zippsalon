import { Pressable, StyleSheet, Text, View } from "react-native";
import HomeStatusBadge from "./HomeStatusBadge";
import { homeColors as colors } from "../homeTheme";
import { formatMoney } from "../utils/format";
export default function StaffScheduleList({
  appointments,
  onViewAll,
  onAppointmentPress
}) {
  return <View>
      <View style={styles.heading}>
        <View style={styles.headingText}>
          <Text style={styles.title}>Today's schedule</Text>
          <Text style={styles.subtitle}>{appointments.length} appointments planned</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onViewAll} hitSlop={8} style={styles.viewAll}>
          <Text style={styles.link}>View all ›</Text>
        </Pressable>
      </View>
      <View style={styles.list}>
        {appointments.length === 0 && <Text style={styles.empty}>No appointments booked for today.</Text>}
        {appointments.map((appointment, index) => <AppointmentRow key={appointment.id} appointment={appointment} isLast={index === appointments.length - 1} onPress={() => onAppointmentPress(appointment)} />)}
      </View>
    </View>;
}
function AppointmentRow({
  appointment,
  isLast,
  onPress
}) {
  const { label, tone } = appointment;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${appointment.time}, ${appointment.customer}, ${appointment.service}, ${label}`} onPress={onPress} style={({
    pressed
  }) => [styles.row, !isLast && styles.divider, pressed && styles.pressed]}>
      <View style={styles.timeColumn}>
        <Text style={styles.time}>{appointment.time}</Text>
        {appointment.duration !== null && <Text style={styles.duration}>{appointment.duration} min</Text>}
      </View>
      <View style={styles.details}>
        <Text style={styles.customer}>{appointment.customer}</Text>
        <Text style={styles.service}>{appointment.service}</Text>
        <View style={styles.rowFooter}>
          <HomeStatusBadge label={label} tone={tone} />
          <Text style={styles.amount}>{formatMoney(appointment.amount)}</Text>
        </View>
      </View>
    </Pressable>;
}
const styles = StyleSheet.create({
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16
  },
  headingText: {
    flex: 1
  },
  title: {
    fontSize: 19,
    fontWeight: "700",
    color: colors.text
  },
  subtitle: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 5
  },
  viewAll: {
    minHeight: 44,
    justifyContent: "center"
  },
  link: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.primary
  },
  list: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colors.border
  },
  row: {
    flexDirection: "row",
    gap: 14,
    paddingVertical: 20
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  timeColumn: {
    width: 68,
    paddingTop: 2
  },
  time: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text
  },
  duration: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 6
  },
  details: {
    flex: 1
  },
  customer: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.text
  },
  service: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 5
  },
  rowFooter: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 12
  },
  amount: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.text
  },
  empty: {
    paddingVertical: 24,
    color: colors.muted,
    fontSize: 13,
    textAlign: "center"
  },
  pressed: {
    opacity: 0.65
  }
});
