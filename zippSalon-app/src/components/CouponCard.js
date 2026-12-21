import { View, Text, Pressable, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadow, gradients } from "../theme/colors";
import { fonts } from "../theme/fonts";
import { formatDate, money } from "../utils/format";

// Why a coupon cannot be used right now (from the backend's ineligibilityReason)
const REASONS = {
  COUPON_MINIMUM_NOT_MET: "Minimum spend not reached",
  COUPON_USAGE_LIMIT: "Coupon fully claimed",
  COUPON_CUSTOMER_LIMIT: "You've already used this coupon",
  COUPON_SALON_LIMIT: "Limit reached for this salon",
  COUPON_BOOKING_TYPE_INELIGIBLE: "Not valid for this booking type",
  COUPON_PAYMENT_METHOD_REQUIRED: "Choose a payment method to use this",
  COUPON_PAYMENT_METHOD_INELIGIBLE: "Not valid for this payment method",
  COUPON_CUSTOMER_INELIGIBLE: "Not available for your account",
};

const isPercentage = (coupon) => String(coupon.discountType).toUpperCase() === "PERCENTAGE";

// Big number on the left stub: "20%" or "₹150"
const discountAmount = (coupon) =>
  isPercentage(coupon) ? `${Number(coupon.discountValue)}%` : money(coupon.discountValue);

// Small facts shown under the description
function getDetails(coupon) {
  const minimum = Number(coupon.minimumOrderAmount ?? 0);
  const maximum = Number(coupon.maximumDiscount ?? 0);
  const expiry = formatDate(coupon.endAt);

  const details = [];
  if (minimum > 0) details.push({ icon: "wallet-outline", text: `Min spend ${money(minimum)}` });
  if (maximum > 0 && isPercentage(coupon)) details.push({ icon: "arrow-up-outline", text: `Up to ${money(maximum)}` });
  if (expiry) details.push({ icon: "time-outline", text: `Valid till ${expiry}` });
  return details;
}

export function CouponCard({ coupon, onCopy }) {
  const eligible = coupon.eligible !== false;
  const details = getDetails(coupon);
  const reason = REASONS[coupon.ineligibilityReason];

  return (
    <View style={[styles.ticket, !eligible && styles.ticketDisabled]}>
      {/* Left stub with the discount */}
      <LinearGradient
        colors={eligible ? gradients.brand : [colors.muted, colors.muted]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.stub}
      >
        <Text style={styles.stubAmount}>{discountAmount(coupon)}</Text>
        <Text style={styles.stubOff}>OFF</Text>
      </LinearGradient>

      {/* Notches that make it look like a torn ticket */}
      <View style={[styles.notch, styles.notchTop]} />
      <View style={[styles.notch, styles.notchBottom]} />

      {/* Right side with the details */}
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {coupon.title || "Special Salon Discount"}
        </Text>
        {coupon.description ? (
          <Text style={styles.description} numberOfLines={2}>
            {coupon.description}
          </Text>
        ) : null}

        {details.map((item) => (
          <View key={item.text} style={styles.detailRow}>
            <Ionicons name={item.icon} size={12} color={colors.muted} />
            <Text style={styles.detailText}>{item.text}</Text>
          </View>
        ))}

        {!eligible && reason ? (
          <View style={styles.reasonRow}>
            <Ionicons name="alert-circle" size={13} color={colors.rose} />
            <Text style={styles.reasonText}>{reason}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => onCopy(coupon.code)}
          style={({ pressed }) => [styles.codeBar, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.codeText}>{coupon.code}</Text>
          <View style={styles.copyPill}>
            <Ionicons name="copy-outline" size={13} color={colors.primary} />
            <Text style={styles.copyText}>COPY</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const NOTCH_SIZE = 16;
const STUB_WIDTH = 96;

const styles = StyleSheet.create({
  ticket: {
    flexDirection: "row",
    backgroundColor: colors.card,
    borderRadius: radius.md,
    ...shadow.card,
  },
  ticketDisabled: {
    opacity: 0.6,
  },
  stub: {
    width: STUB_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: radius.md,
    borderBottomLeftRadius: radius.md,
    paddingHorizontal: 6,
  },
  stubAmount: {
    ...fonts.headingBold,
    fontSize: 24,
    color: colors.white,
  },
  stubOff: {
    ...fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 2,
    color: colors.onDark,
    marginTop: 2,
  },
  notch: {
    position: "absolute",
    left: STUB_WIDTH - NOTCH_SIZE / 2,
    width: NOTCH_SIZE,
    height: NOTCH_SIZE,
    borderRadius: NOTCH_SIZE / 2,
    backgroundColor: colors.bg,
  },
  notchTop: {
    top: -NOTCH_SIZE / 2,
  },
  notchBottom: {
    bottom: -NOTCH_SIZE / 2,
  },
  info: {
    flex: 1,
    padding: 14,
  },
  title: {
    ...fonts.bodyBold,
    fontSize: 14.5,
    color: colors.ink,
  },
  description: {
    ...fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.inkSoft,
    marginTop: 3,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 5,
  },
  detailText: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
  },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 8,
  },
  reasonText: {
    ...fonts.bodyBold,
    fontSize: 11.5,
    color: colors.rose,
  },
  codeBar: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.primary,
    backgroundColor: colors.primaryTint,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  codeText: {
    ...fonts.monoBold,
    fontSize: 13,
    letterSpacing: 0.8,
    color: colors.primaryDark,
  },
  copyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  copyText: {
    ...fonts.bodyBold,
    fontSize: 11,
    letterSpacing: 0.5,
    color: colors.primary,
  },
});
