import { Pressable, StyleSheet, Text, View } from "react-native";
import AppIcon from "../../../../components/AppIcon";
import HomeStatusBadge from "./HomeStatusBadge";
import { homeColors as colors } from "../homeTheme";
export default function StaffAvailabilityCard({
  isClockedIn,
  isActive,
  isInService,
  availabilityStatus,
  disabled,
  loading,
  onAvailabilityChange
}) {
  let status = availabilityStatus === "ACTIVE" ? "Active" : availabilityStatus === "INACTIVE" ? "Inactive" : availabilityStatus === "BUSY" ? "In service" : "Offline";
  let tone = availabilityStatus === "ACTIVE" ? "green" : "muted";
  let note = "Clock in below to manage your availability.";
  if (isClockedIn) {
    status = isActive ? "Active" : "Inactive";
    tone = isActive ? "green" : "muted";
    note = isActive ? "You are available for new bookings." : "New bookings are paused. Existing appointments stay on your schedule.";
  }
  if (isInService || availabilityStatus === "BUSY") {
    status = "In service";
    tone = "amber";
  }
  return <View style={styles.card}>
      <View style={styles.heading}>
        <Text style={styles.title}>My availability</Text>
        <HomeStatusBadge label={status} tone={tone} />
      </View>
      <Text style={styles.subtitle}>Make room for a great day</Text>
      <View style={styles.options}>
        <AvailabilityOption label="Active" description="Take bookings" icon="Active" selected={availabilityStatus === "ACTIVE"} disabled={disabled || !isClockedIn || availabilityStatus === "BUSY"} onPress={() => onAvailabilityChange(true)} />
        <AvailabilityOption label="Inactive" description="Pause bookings" icon="Pause" selected={availabilityStatus === "INACTIVE"} disabled={disabled || !isClockedIn || availabilityStatus === "BUSY"} onPress={() => onAvailabilityChange(false)} />
      </View>
      <Text style={styles.note}>{loading ? "Updating availability…" : note}</Text>
    </View>;
}
function AvailabilityOption({
  label,
  description,
  icon,
  selected,
  disabled,
  onPress
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{
    selected,
    disabled
  }} disabled={disabled} onPress={onPress} style={({
    pressed
  }) => [styles.option, selected && styles.selectedOption, disabled && styles.disabled, pressed && styles.pressed]}>
      <AppIcon name={icon} size={23} color={selected ? colors.primary : colors.muted} />
      <Text style={[styles.optionTitle, selected && styles.selectedText]}>{label}</Text>
      <Text style={styles.optionDescription}>{description}</Text>
    </Pressable>;
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap"
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text
  },
  subtitle: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 5
  },
  options: {
    flexDirection: "row",
    gap: 12,
    marginTop: 18
  },
  option: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 18,
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background
  },
  selectedOption: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  selectedText: {
    color: colors.primary
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
    marginTop: 8
  },
  optionDescription: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 5,
    textAlign: "center"
  },
  note: {
    fontSize: 12,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 16
  },
  disabled: {
    opacity: 0.45
  },
  pressed: {
    opacity: 0.7
  }
});
