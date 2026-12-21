import { ScrollView, Pressable, View, Text, StyleSheet, Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useToast } from "../../components/Toast";
import { Icon } from "../../components/Icon";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

function formatDiscount(offer) {
  if (!offer) return "OFFER";
  if (offer.discountType === "PERCENTAGE") return `${offer.discountValue}% OFF`;
  return `₹${offer.discountValue} OFF`;
}

export function OffersRow({ offers = [], onInvite }) {
  const toast = useToast();

  const handleCopy = async (code) => {
    if (!code) return;
    await Clipboard.setStringAsync(code);
    if (Platform.OS !== "web") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    toast(`Copied code ${code}`, "success");
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
    >
      {offers.slice(0, 6).map((offer) => (
        <Pressable
          key={offer.id || offer.code}
          onPress={() => handleCopy(offer.code)}
          style={({ pressed }) => [
            styles.card,
            pressed && { opacity: 0.9, transform: [{ scale: 0.975 }] },
          ]}
        >
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{formatDiscount(offer)}</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {offer.title || "Special Salon Offer"}
          </Text>
          <View style={styles.codeRow}>
            <Text style={styles.code}>{offer.code}</Text>
            <Text style={styles.copy}>Tap to copy</Text>
          </View>
        </Pressable>
      ))}

      <Pressable
        onPress={onInvite}
        style={({ pressed }) => [
          styles.card,
          styles.referralCard,
          pressed && { opacity: 0.9, transform: [{ scale: 0.975 }] },
        ]}
      >
        <View style={[styles.badge, styles.referralBadge]}>
          <Icon name="referral" size={11} color="#B5384F" />
          <Text style={[styles.badgeText, { color: "#B5384F" }]}>REFER & EARN</Text>
        </View>
        <Text style={styles.title} numberOfLines={1}>
          Invite friends, earn rewards
        </Text>
        <Text style={styles.copy}>Share your referral code →</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, gap: 12, marginTop: 14 },
  card: {
    width: 210,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 6,
    ...shadow.card,
  },
  referralCard: {
    backgroundColor: "#FFF9FA",
    borderColor: colors.roseTint,
  },
  badge: {
    alignSelf: "flex-start",
    backgroundColor: colors.goldTint,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
  },
  referralBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.roseTint,
  },
  badgeText: { ...fonts.monoBold, fontSize: 10, color: "#8C5808" },
  title: { ...fonts.bodyBold, fontSize: 13, color: colors.ink },
  codeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  code: { ...fonts.monoBold, fontSize: 12, color: colors.primary },
  copy: { ...fonts.body, fontSize: 11, color: colors.muted },
});
