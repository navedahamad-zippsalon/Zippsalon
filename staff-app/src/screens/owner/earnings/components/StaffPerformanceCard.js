import { StyleSheet, Text, View } from "react-native";
import Card from "../../../../components/owner/Card";
import SectionTitle from "../../../../components/owner/SectionTitle";
import Avatar from "../../../../components/owner/Avatar";
import EmptyView from "../../../../components/owner/EmptyView";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatMoney } from "../../shared/ownerFormat";

// A few colours so each staff member's avatar looks different.
const AVATAR_COLORS = [ownerColors.primary, ownerColors.success, ownerColors.info, ownerColors.warn, ownerColors.danger];

// One staff row:  1  (RS)  Rahul Sharma            ₹12,400
//                          8 bookings · ★ 4.6
function StaffRow({ member, position }) {
  let details = `${member.bookings ?? "—"} bookings`;
  if (member.rating !== null && member.rating > 0) {
    details = details + ` · ★ ${member.rating.toFixed(1)}`;
  }

  return (
    <View style={styles.row}>
      <Text style={[styles.rank, position === 1 && styles.firstRank]}>{position}</Text>
      <Avatar name={member.name} size={36} backgroundColor={AVATAR_COLORS[(position - 1) % AVATAR_COLORS.length]} />

      <View style={styles.middle}>
        <Text style={styles.name} numberOfLines={1}>{member.name}</Text>
        <Text style={styles.small}>{details}</Text>
      </View>

      <Text style={styles.amount}>{formatMoney(member.bookedValue)}</Text>
    </View>
  );
}

// Staff ranked by number of bookings in the selected period (we show the top 5).
export default function StaffPerformanceCard({ staff }) {
  const topFive = staff.slice(0, 5);

  return (
    <Card>
      <SectionTitle title="Staff performance" note="by bookings" />

      {topFive.length === 0 && <EmptyView message="No staff bookings in this period yet." />}

      {topFive.map((member, index) => (
        <StaffRow key={member.id} member={member} position={index + 1} />
      ))}

      {topFive.length > 0 && (
        <Text style={styles.note}>Amount is the total value of bookings assigned, including ones not paid yet.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
  },
  rank: {
    width: 22,
    fontSize: 13,
    fontWeight: "800",
    color: ownerColors.muted,
  },
  firstRank: {
    color: ownerColors.primary,
  },
  middle: {
    flex: 1,
    marginHorizontal: 10,
  },
  name: {
    fontSize: 14,
    fontWeight: "700",
    color: ownerColors.ink,
  },
  small: {
    fontSize: 12,
    color: ownerColors.muted,
    marginTop: 2,
  },
  amount: {
    fontSize: 14,
    fontWeight: "800",
    color: ownerColors.ink,
  },
  note: {
    fontSize: 11,
    color: ownerColors.muted,
    marginTop: 8,
  },
});
