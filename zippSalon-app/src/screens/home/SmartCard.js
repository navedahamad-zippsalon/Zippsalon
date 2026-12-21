import { Pressable, View, Text, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Thumb } from "../../components/Thumb";
import { colors, radius, shadow } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

// Booking card pinned at the bottom of the Home tab (does not scroll).
export function SmartCard({ upcoming, lastPast, onReminder, onRebook, onFirst }) {
  let eyebrow = "WELCOME";
  let title = "Book your first appointment";
  let sub = "Find a top-rated salon near you";
  let icon = "sparkles";
  let imageUri = null;
  let onPress = onFirst;

  if (upcoming) {
    const dateLabel = upcoming.dateLabel || [upcoming.date, upcoming.time].filter(Boolean).join(" · ") || "Upcoming";
    const salonName = upcoming.salonName || upcoming.salon || "Salon";
    const serviceName = upcoming.serviceName || upcoming.services || "Appointment";

    eyebrow = String(upcoming.status || upcoming.bookingStatus || "Upcoming").toUpperCase();
    title = salonName;
    sub = `${dateLabel} · ${serviceName}`;
    icon = "calendar";
    imageUri = upcoming.salonImage || null;
    onPress = onReminder;
  } else if (lastPast) {
    const salonName = lastPast.salonName || lastPast.salon || "Salon";
    const serviceName = lastPast.serviceName || lastPast.services || "visit";

    eyebrow = "BOOK AGAIN";
    title = `Loved your last ${serviceName}?`;
    sub = `Rebook at ${salonName} in 2 taps`;
    icon = "repeat";
    onPress = onRebook;
  }

  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.wrap, pressed && { opacity: 0.9 }]}>
      <LinearGradient
        colors={[colors.primary, colors.bgShell]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        {imageUri ? (
          <Thumb uri={imageUri} style={styles.thumb} />
        ) : (
          <View style={styles.iconCircle}>
            <Ionicons name={icon} size={20} color={colors.gold} />
          </View>
        )}

        <View style={styles.text}>
          <Text style={styles.eyebrow} numberOfLines={1}>
            {eyebrow}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {sub}
          </Text>
        </View>

        <View style={styles.arrow}>
          <Ionicons name="arrow-forward" size={16} color={colors.bgShell} />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 10,
    borderRadius: radius.lg,
    ...shadow.pop,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "rgba(215, 154, 59, 0.45)",
  },
  thumb: { width: 46, height: 46, borderRadius: 14 },
  iconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.whiteSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1 },
  eyebrow: { ...fonts.bodyBold, fontSize: 10, letterSpacing: 1.4, color: colors.gold },
  title: { ...fonts.headingBold, fontSize: 15.5, color: colors.white, marginTop: 1 },
  sub: { ...fonts.body, fontSize: 12, color: colors.onDark, marginTop: 1 },
  arrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
});
