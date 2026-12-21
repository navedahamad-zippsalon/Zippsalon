import { Pressable, View, Text, StyleSheet } from "react-native";
import { Card } from "../../components/Card";
import { Badge } from "../../components/Badge";
import { Icon } from "../../components/Icon";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";
import { money } from "../../utils/format";

function statusBadge(b) {
  if (b.status === "confirmed") {
    return <Badge tone="success" label="Confirmed" icon={<Icon name="confirmed" size={13} color="#256B45" weight="fill" />} />;
  }
  if (b.status === "pending") {
    return <Badge tone="gold" label="Pending" icon={<Icon name="clock" size={13} color="#9A6712" />} />;
  }
  if (b.status === "cancelled") {
    return <Badge tone="rose" label="Cancelled" />;
  }
  return (
    <Badge
      tone="gold"
      label={b.rating ? `You rated ${Number(b.rating).toFixed(1)}` : "Rate your visit"}
      icon={b.rating ? <Icon name="favorite" size={13} color="#9A6712" weight="fill" /> : null}
    />
  );
}

export function BookingCard({ b, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.pressable}>
      <Card style={styles.card}>
        <Text style={styles.date}>{b.dateLabel}</Text>
        <Text style={styles.svc} numberOfLines={2}>
          {b.services}
        </Text>
        <View style={styles.metaRow}>
          <Icon name="pin" size={14} color={colors.inkSoft} />
          <Text style={styles.meta} numberOfLines={1}>{b.salon}</Text>
          <Icon name="scissors" size={14} color={colors.inkSoft} />
          <Text style={styles.meta} numberOfLines={1}>{b.stylist}</Text>
        </View>
        <View style={styles.foot}>
          <Text style={styles.price}>
            {money(b.price)}
            {b.paid ? " · Paid" : ""}
          </Text>
          {statusBadge(b)}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    marginHorizontal: 20,
    marginBottom: 14,
  },
  card: {
    padding: 16,
  },
  date: {
    ...fonts.mono,
    fontSize: 12,
    color: colors.muted,
    marginBottom: 6,
  },
  svc: {
    ...fonts.heavy,
    fontSize: 14.5,
    color: colors.ink,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 3,
  },
  meta: {
    ...fonts.body,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  foot: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 10,
  },
  price: {
    ...fonts.monoBold,
    fontSize: 13,
    color: colors.ink,
  },
});
