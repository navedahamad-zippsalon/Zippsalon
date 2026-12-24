import { StyleSheet, View } from "react-native";
import StatTile from "../../../../components/owner/StatTile";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatCount } from "../../shared/ownerFormat";

// Four small tiles (2 per row) about today's bookings and staff.
export default function TodayStats({ today, staff }) {
  // Show "3/5" for staff present. If we don't know one of the numbers, show "—".
  let staffPresentText = "—";
  if (staff.presentToday !== null && staff.total !== null) {
    staffPresentText = `${staff.presentToday}/${staff.total}`;
  }

  return (
    <View style={styles.grid}>
      <StatTile
        icon="Schedule"
        value={formatCount(today.bookings)}
        label="Bookings today"
        iconColor={ownerColors.info}
        iconBackground={ownerColors.infoSoft}
      />
      <StatTile
        icon="Check"
        value={formatCount(today.completed)}
        label="Completed"
        iconColor={ownerColors.success}
        iconBackground={ownerColors.successSoft}
      />
      <StatTile
        icon="Clock"
        value={formatCount(today.pending)}
        label="Waiting to confirm"
        iconColor={ownerColors.warn}
        iconBackground={ownerColors.warnSoft}
      />
      <StatTile
        icon="Team"
        value={staffPresentText}
        label="Staff present"
        iconColor={ownerColors.primary}
        iconBackground={ownerColors.primarySoft}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap", // move to the next line when a row is full
    justifyContent: "space-between",
    marginBottom: 2,
  },
});
