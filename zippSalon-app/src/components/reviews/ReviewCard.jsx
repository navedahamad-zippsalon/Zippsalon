import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "../Icon";
import { Badge } from "../Badge";
import { StarRow } from "../StarRating";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const LONG_TEXT = 140;

// One review. Used on the salon page and on "My reviews".
// Props: name, rating, text, date, staff, title, badge ({ label, tone }), right (extra element),
//        serviceName (shows a gold tag when this review is for one service)
export function ReviewCard({ name, rating, text, date, staff, title, badge, right, serviceName }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text && text.length > LONG_TEXT;
  const shown = isLong && !expanded ? `${text.slice(0, LONG_TEXT).trim()}…` : text;

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.initial}>
          <Text style={styles.initialText}>{(name || "G").charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <View style={styles.verified}>
            <Icon name="checkmark-circle" size={12} color={colors.gold} />
            <Text style={styles.verifiedText}>VERIFIED VISIT</Text>
          </View>
        </View>
        {right}
      </View>

      {serviceName ? (
        <View style={styles.serviceTag}>
          <Icon name="sparkle" size={12} color="#9A6712" />
          <Text style={styles.serviceTagText}>{serviceName}</Text>
        </View>
      ) : null}
      {title ? <Text style={styles.title}>{title}</Text> : null}

      <View style={styles.ratingRow}>
        <StarRow value={rating} size={14} gap={2} />
        {date ? <Text style={styles.date}>{date}</Text> : null}
        {badge ? <Badge label={badge.label} tone={badge.tone} size="sm" /> : null}
      </View>

      {shown ? <Text style={styles.text}>{shown}</Text> : null}
      {isLong ? (
        <Pressable onPress={() => setExpanded(!expanded)}>
          <Text style={styles.more}>{expanded ? "Show less" : "Read more"}</Text>
        </Pressable>
      ) : null}
      {staff ? <Text style={styles.staff}>Styled by {staff}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.goldLine,
    padding: 20,
    marginTop: 14,
    ...shadow.card,
  },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  initial: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryTint,
    borderWidth: 1.5,
    borderColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  initialText: { ...fonts.serif, fontSize: 17, color: colors.primary },
  name: { ...fonts.serif, fontSize: 16, color: colors.ink },
  serviceTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    marginTop: 14,
    paddingVertical: 4,
    paddingHorizontal: 11,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.goldTint,
  },
  serviceTagText: { ...fonts.bodyBold, fontSize: 11, letterSpacing: 0.6, color: "#9A6712" },
  verified: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  verifiedText: { ...fonts.bodyBold, fontSize: 9.5, letterSpacing: 1.2, color: colors.gold },
  title: { ...fonts.bodyBold, fontSize: 13, letterSpacing: 0.4, color: colors.muted, marginTop: 14 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  date: { ...fonts.body, fontSize: 12, color: colors.muted },
  text: { ...fonts.body, fontSize: 14, lineHeight: 22, color: colors.inkSoft, marginTop: 10 },
  more: { ...fonts.bodyBold, fontSize: 12.5, color: colors.primary, marginTop: 6 },
  staff: { ...fonts.body, fontSize: 12, color: colors.muted, marginTop: 10 },
});
