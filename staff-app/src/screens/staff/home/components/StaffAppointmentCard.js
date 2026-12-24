import { StyleSheet, Text, View } from "react-native";
import AppIcon from "../../../../components/AppIcon";
import HomeButton from "./HomeButton";
import HomeStatusBadge from "./HomeStatusBadge";
import { homeColors as colors } from "../homeTheme";
import { formatMoney, getInitials } from "../utils/format";
export default function StaffAppointmentCard({
  appointment,
  loading,
  disabled,
  permissionDenied,
  onStart,
  onComplete
}) {
  if (!appointment) {
    return <View style={styles.empty}>
        <AppIcon name="Check" color={colors.green} size={28} />
        <Text style={styles.customer}>You're all caught up</Text>
        <Text style={styles.description}>No more appointments today. Take a well-earned breather.</Text>
      </View>;
  }
  const isInProgress = appointment.status === "IN_PROGRESS";
  const isPending = appointment.status === "PENDING";
  return <View style={styles.card}>
      <View style={styles.heading}>
        <HomeStatusBadge label={isInProgress ? "In service now" : isPending ? "Awaiting confirmation" : "Up next"} tone={isInProgress || isPending ? "amber" : "blue"} />
        {appointment.duration !== null && <Text style={styles.duration}>{appointment.duration} min</Text>}
      </View>
      <View style={styles.customerRow}>
        <View style={styles.avatar}><Text style={styles.initials}>{getInitials(appointment.customer)}</Text></View>
        <View style={styles.details}>
          <Text style={styles.customer}>{appointment.customer}</Text>
          <Text style={styles.description}>{appointment.service}</Text>
        </View>
      </View>
      <View style={styles.information}>
        <View style={styles.informationItem}>
          <Text style={styles.label}>APPOINTMENT</Text>
          <Text style={styles.value}>{appointment.time}</Text>
        </View>
        <View style={styles.informationItem}>
          <Text style={styles.label}>SERVICE TOTAL</Text>
          <Text style={styles.value}>{formatMoney(appointment.amount)}</Text>
        </View>
      </View>
      {appointment.commission !== null && <View style={styles.commissionRow}>
        <Text style={styles.commissionLabel}>Recorded commission</Text>
        <Text style={styles.commission}>{formatMoney(appointment.commission)}</Text>
      </View>}
      <HomeButton label={isPending ? "Awaiting confirmation" : isInProgress ? "Complete service" : "Start service"} onPress={isInProgress ? onComplete : onStart} disabled={disabled || isPending} loading={loading} />
      {permissionDenied && <Text style={styles.hint}>Your account does not have permission to update bookings.</Text>}
    </View>;
}
const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: "#DDD5FF",
    marginBottom: 24
  },
  heading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10
  },
  duration: {
    fontSize: 12,
    color: colors.muted
  },
  customerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 20
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center"
  },
  initials: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "700"
  },
  details: {
    flex: 1
  },
  customer: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text
  },
  description: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 5
  },
  information: {
    flexDirection: "row",
    gap: 14,
    paddingVertical: 18,
    marginTop: 18,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  informationItem: {
    flex: 1
  },
  label: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: colors.muted
  },
  value: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
    marginTop: 7
  },
  commissionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18
  },
  commissionLabel: {
    fontSize: 13,
    color: colors.muted
  },
  commission: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.green
  },
  hint: {
    fontSize: 11,
    lineHeight: 17,
    color: colors.muted,
    textAlign: "center",
    marginTop: 10
  },
  empty: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    padding: 24,
    marginBottom: 24,
    gap: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border
  }
});
