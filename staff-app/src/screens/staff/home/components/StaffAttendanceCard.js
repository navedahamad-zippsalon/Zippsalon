import { StyleSheet, Text, View } from "react-native";
import AppIcon from "../../../../components/AppIcon";
import HomeButton from "./HomeButton";
import { homeColors as colors } from "../homeTheme";
import { formatTime } from "../utils/format";
export default function StaffAttendanceCard({
  attendance,
  isClockedIn,
  branch,
  loading,
  disabled,
  disabledReason,
  onClockPress
}) {
  let title = "Ready to start your day?";
  let detail = "Clock in when you arrive";
  if (isClockedIn) {
    title = "You're clocked in";
    detail = `Since ${formatTime(attendance.clockedInAt)}`;
  } else if (attendance.clockedOutAt) {
    title = "You're clocked out";
    detail = `Finished at ${formatTime(attendance.clockedOutAt)}`;
  }
  return <View style={styles.card}>
      <View style={styles.heading}>
        <View style={styles.icon}><AppIcon name="Clock" size={23} color={colors.primary} /></View>
        <View style={styles.details}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{[detail, branch].filter(Boolean).join(" · ")}</Text>
        </View>
      </View>
      {attendance.workingDuration && isClockedIn && <Text style={styles.subtitle}>{attendance.workingDuration} worked today</Text>}
      {disabledReason && <Text style={styles.subtitle}>{disabledReason}</Text>}
      {isClockedIn && !attendance.canCheckOut && <Text style={styles.subtitle}>Resolve remaining appointments before clocking out.</Text>}
      <HomeButton label={attendance.clockedOutAt ? "Shift complete" : isClockedIn ? "Clock out" : "Clock in"} onPress={onClockPress} secondary={isClockedIn} loading={loading} disabled={disabled} />
    </View>;
}
const styles = StyleSheet.create({
  card: {
    padding: 18,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    marginBottom: 22,
    gap: 16
  },
  heading: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center"
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center"
  },
  details: {
    flex: 1
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text
  },
  subtitle: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 19,
    marginTop: 4
  }
});
