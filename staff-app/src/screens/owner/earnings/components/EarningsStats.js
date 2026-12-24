import { StyleSheet, View } from "react-native";
import StatTile from "../../../../components/owner/StatTile";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatCount } from "../../shared/ownerFormat";

// Four small tiles about bookings in the selected period.
export default function EarningsStats({ periodData }) {
  return (
    <View style={styles.grid}>
      <StatTile
        icon="Schedule"
        value={formatCount(periodData.totalBookings)}
        label="Total bookings"
        iconColor={ownerColors.info}
        iconBackground={ownerColors.infoSoft}
      />
      <StatTile
        icon="Check"
        value={formatCount(periodData.completed)}
        label="Completed"
        iconColor={ownerColors.success}
        iconBackground={ownerColors.successSoft}
      />
      <StatTile
        icon="Clients"
        value={formatCount(periodData.customers)}
        label="Customers"
        iconColor={ownerColors.primary}
        iconBackground={ownerColors.primarySoft}
      />
      <StatTile
        icon="Close"
        value={formatCount(periodData.cancelled)}
        label="Cancelled"
        iconColor={ownerColors.danger}
        iconBackground={ownerColors.dangerSoft}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 2,
  },
});
