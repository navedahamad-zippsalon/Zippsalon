import { StyleSheet, Text, View } from "react-native";
import Card from "../../../../components/owner/Card";
import SectionTitle from "../../../../components/owner/SectionTitle";
import EmptyView from "../../../../components/owner/EmptyView";
import { ownerColors } from "../../../../theme/ownerTheme";
import { formatMoney } from "../../shared/ownerFormat";

// One service row with a progress bar showing its share of the money.
function ServiceRow({ service }) {
  return (
    <View style={styles.row}>
      <View style={styles.topLine}>
        <View style={styles.nameBox}>
          <Text style={styles.name} numberOfLines={1}>{service.name}</Text>
          <Text style={styles.small}>{service.bookings ?? "—"} bookings · {Math.round(service.percent)}%</Text>
        </View>
        <Text style={styles.amount}>{formatMoney(service.revenue)}</Text>
      </View>

      {/* Grey track with a purple fill. The fill width is the service's share. */}
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${service.percent}%` }]} />
      </View>
    </View>
  );
}

// The services that brought in the most money (we show the top 5).
export default function TopServicesCard({ services }) {
  const topFive = services.slice(0, 5);

  return (
    <Card>
      <SectionTitle title="Top services" note="by money collected" />

      {topFive.length === 0 && <EmptyView message="No paid services in this period yet." />}

      {topFive.map((service) => (
        <ServiceRow key={service.id} service={service} />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 8,
  },
  topLine: {
    flexDirection: "row",
    alignItems: "center",
  },
  nameBox: {
    flex: 1,
    marginRight: 8,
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
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: ownerColors.background,
    marginTop: 8,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: ownerColors.primary,
  },
});
