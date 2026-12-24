import { StyleSheet, Text, View } from "react-native";
import Card from "../../../../components/owner/Card";
import SectionTitle from "../../../../components/owner/SectionTitle";
import StatusPill from "../../../../components/owner/StatusPill";
import EmptyView from "../../../../components/owner/EmptyView";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatMoney } from "../../shared/ownerFormat";

// One booking row:  10:30 AM | Priya · Haircut · Rahul | ₹500 [Confirmed]
function AppointmentRow({ appointment, isLast }) {
  // Join the service and staff names with " · ", skipping any that are missing.
  const details = [appointment.serviceName, appointment.staffName].filter(Boolean).join(" · ");

  return (
    <View style={[styles.row, !isLast && styles.rowDivider]}>
      <Text style={styles.time}>{appointment.time}</Text>

      <View style={styles.middle}>
        <Text style={styles.customer} numberOfLines={1}>{appointment.customerName}</Text>
        {details !== "" && <Text style={styles.details} numberOfLines={1}>{details}</Text>}
      </View>

      <View style={styles.right}>
        <Text style={styles.amount}>{formatMoney(appointment.amount)}</Text>
        <StatusPill status={appointment.status} />
      </View>
    </View>
  );
}

// A card listing today's bookings that are not finished yet.
export default function UpcomingAppointments({ appointments }) {
  return (
    <Card>
      <SectionTitle title="Coming up today" note={`${appointments.length} booking${appointments.length === 1 ? "" : "s"}`} />

      {appointments.length === 0 && <EmptyView message="No more appointments today." />}

      {appointments.map((appointment, index) => (
        <AppointmentRow key={appointment.id} appointment={appointment} isLast={index === appointments.length - 1} />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: ownerColors.line,
  },
  time: {
    width: 68,
    fontSize: 13,
    fontWeight: "700",
    color: ownerColors.ink,
  },
  middle: {
    flex: 1,
    marginRight: 8,
  },
  customer: {
    fontSize: 14,
    fontWeight: "700",
    color: ownerColors.ink,
  },
  details: {
    fontSize: 12,
    color: ownerColors.muted,
    marginTop: 2,
  },
  right: {
    alignItems: "flex-end",
  },
  amount: {
    fontSize: 14,
    fontWeight: "700",
    color: ownerColors.ink,
  },
});
