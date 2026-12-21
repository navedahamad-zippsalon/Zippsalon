import { View, Pressable, Text, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Card } from "./Card";
import { Thumb } from "./Thumb";
import { Badge } from "./Badge";
import { Icon } from "./Icon";
import { LiveBadge } from "./LiveBadge";
import { StarRating } from "./StarRating";
import { colors, radius } from "../theme/colors";
import { fonts } from "../theme/fonts";

export function SalonCard({ salon, variant = "compact", cardWidth, onPress }) {
  if (!salon) return null;

  const name = salon.name || salon.salonName || "Salon";
  const imageUri = salon.coverImage || salon.logo || salon.image || salon.images?.[0]?.url;
  const hasRating = salon.rating !== null && salon.rating !== undefined && Number(salon.rating) > 0;
  const reviewCount = salon.reviewCount ?? salon.reviews ?? 0;
  const distanceKm = salon.distanceKm ?? salon.distance;
  const distanceText =
    salon.distanceText ||
    (distanceKm != null ? `${Number(distanceKm).toFixed(1)} km` : null);
  const priceText = salon.avgPrice ? `Avg ₹${Math.round(salon.avgPrice)}` : null;
  const cityText = salon.address?.city || salon.city || "Local salon";
  const isOpen = salon.isOpen ?? salon.isActive ?? salon.open ?? true;
  const premiumLabel = salon.subscriptionType;

  if (variant === "featured") {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          cardWidth ? { width: cardWidth } : { marginHorizontal: 20, marginBottom: 14 },
          pressed && { opacity: 0.94, transform: [{ scale: 0.985 }] },
        ]}
      >
        <Card style={styles.featuredCard}>
          <View style={styles.heroBox}>
            <Thumb uri={imageUri} seed={salon.id || name} style={styles.heroImg} />
            <LinearGradient
              colors={["rgba(36, 18, 32, 0.05)", "rgba(36, 18, 32, 0.72)"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.topRow}>
              <View style={styles.crownPill}>
                <Icon name="crown" size={14} color="#8C5808" />
                <Text style={styles.crownText}>{premiumLabel || "Top Rated"}</Text>
              </View>
              <View style={[styles.statusPill, !isOpen && styles.statusPillClosed]}>
                <View style={[styles.statusDot, !isOpen && styles.statusDotClosed]} />
                <Text style={styles.statusText}>{isOpen ? "Open now" : "Closed"}</Text>
              </View>
            </View>
            <View style={styles.bottomRow}>
              <View style={styles.ratingPill}>
                <StarRating
                  rating={salon.rating}
                  reviewCount={reviewCount}
                  size={12}
                  textStyle={styles.ratingText}
                />
              </View>
              {distanceText ? (
                <View style={styles.distPill}>
                  <Icon name="pin" size={13} color={colors.ink} />
                  <Text style={styles.distText}>{distanceText}</Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.featuredBody}>
            <Text style={styles.featuredName} numberOfLines={1}>
              {name}
            </Text>
            <View style={styles.featuredFooter}>
              <Text style={styles.featuredMeta} numberOfLines={1}>
                {[cityText, priceText].filter(Boolean).join(" · ")}
              </Text>
              <Text style={styles.bookCue}>Book →</Text>
            </View>
          </View>
        </Card>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { marginHorizontal: 20, marginBottom: 12 },
        pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
      ]}
    >
      <Card style={styles.card}>
        <Thumb uri={imageUri} seed={salon.id || name} style={styles.thumb} />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {premiumLabel ? <Badge tone="gold" size="sm" label={premiumLabel} icon={<Icon name="crown" size={12} color="#9A6712" />} /> : null}
          </View>
          <View style={styles.metaRow}>
            <StarRating
              rating={salon.rating}
              reviewCount={reviewCount}
              size={12}
              textStyle={styles.meta}
            />
            {(distanceText || priceText) ? (
              <Text style={styles.meta} numberOfLines={1}>
                {distanceText ? ` · ${distanceText}` : ""}
                {priceText ? ` · ${priceText}` : ""}
              </Text>
            ) : null}
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {cityText} ·{" "}
            <Text style={{ color: isOpen ? colors.success : colors.muted, ...fonts.bodyBold }}>
              {isOpen ? "Open now" : "Closed"}
            </Text>
          </Text>
          {salon.offer || salon.slotsToday ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
              {salon.offer ? <Badge tone="gold" label={salon.offer} icon={<Icon name="tag" size={13} color="#9A6712" />} /> : null}
              {salon.slotsToday ? <LiveBadge label={`${salon.slotsToday} slots left today`} /> : null}
            </View>
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", gap: 12, padding: 12 },
  thumb: { width: 84, height: 84, borderRadius: 14 },
  name: { flex: 1, ...fonts.heavy, fontSize: 14.5, color: colors.ink },
  metaRow: { flexDirection: "row", alignItems: "center" },
  meta: { ...fonts.body, fontSize: 12, color: colors.inkSoft },

  featuredCard: { padding: 0, overflow: "hidden", borderRadius: radius.lg },
  heroBox: { height: 156, position: "relative", justifyContent: "space-between", padding: 12 },
  heroImg: { ...StyleSheet.absoluteFillObject },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  crownPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.goldTint,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
  },
  crownText: { ...fonts.bodyBold, fontSize: 11, color: "#8C5808" },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
  },
  statusPillClosed: { backgroundColor: "rgba(36, 18, 32, 0.72)" },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.liveDot },
  statusDotClosed: { backgroundColor: colors.muted },
  statusText: { ...fonts.bodyBold, fontSize: 10.5, color: colors.ink },
  bottomRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ratingPill: {
    backgroundColor: "rgba(36, 18, 32, 0.78)",
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
  },
  ratingText: { ...fonts.bodyBold, fontSize: 11.5, color: colors.white },
  distPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
  },
  distText: { ...fonts.bodyBold, fontSize: 11, color: colors.ink },
  featuredBody: { paddingHorizontal: 14, paddingVertical: 12, gap: 4 },
  featuredName: { ...fonts.headingBold, fontSize: 16.5, color: colors.ink },
  featuredFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  featuredMeta: { flex: 1, ...fonts.body, fontSize: 12, color: colors.inkSoft },
  bookCue: { ...fonts.heavy, fontSize: 12.5, color: colors.primary },
});
