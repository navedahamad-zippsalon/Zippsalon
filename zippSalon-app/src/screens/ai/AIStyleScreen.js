import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import { Screen } from "../../components/Screen";
import { AppText } from "../../components/AppText";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { colors, radius, shadow, spacing } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const PREVIEW_FEATURES = [
  {
    icon: "scan-outline",
    tint: colors.primaryTint,
    iconColor: colors.primary,
    title: "Face Shape Detection",
    description: "Reads your proportions in seconds from a single front-facing selfie.",
  },
  {
    icon: "sparkles-outline",
    tint: colors.goldTint,
    iconColor: "#9A6712",
    title: "3 Tailored Style Matches",
    description: "Curated haircuts and looks matched to flatter your features.",
  },
  {
    icon: "calendar-outline",
    tint: colors.roseTint,
    iconColor: "#B5384F",
    title: "One-Tap Salon Booking",
    description: "Jump straight to nearby salons that specialize in your matched look.",
  },
];

export function AIStyleScreen() {
  const nav = useNavigation();
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.07,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Screen contentContainerStyle={styles.container}>
      <LinearGradient
        colors={[colors.primaryTint, colors.roseTint]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroCard}
      >
        <View style={styles.heroTopRow}>
          <AppText variant="eyebrow">AI Style Finder</AppText>
          <Badge tone="gold" label="COMING SOON" />
        </View>

        <Animated.View style={[styles.iconOuterRing, { transform: [{ scale: pulse }] }]}>
          <LinearGradient
            colors={["#CE5776", "#501B46"]}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={styles.iconCircle}
          >
            <Ionicons name="sparkles" size={32} color={colors.white} />
          </LinearGradient>
        </Animated.View>

        <AppText variant="h1" align="center" style={styles.heroTitle}>
          Your personal style match is almost here
        </AppText>
        <AppText align="center" style={styles.heroSubtitle}>
          Soon you will be able to snap one selfie, discover your face shape, and get 3 personalized looks ready to book.
        </AppText>
      </LinearGradient>

      <Card style={styles.featuresCard}>
        <AppText variant="h3" style={styles.featuresHeading}>
          What is coming
        </AppText>

        <View style={styles.featuresList}>
          {PREVIEW_FEATURES.map((item) => (
            <View key={item.title} style={styles.featureRow}>
              <View style={[styles.featureIconBox, { backgroundColor: item.tint }]}>
                <Ionicons name={item.icon} size={20} color={item.iconColor} />
              </View>
              <View style={styles.featureTextWrap}>
                <AppText variant="bodyBold">{item.title}</AppText>
                <AppText style={styles.featureDesc}>{item.description}</AppText>
              </View>
            </View>
          ))}
        </View>
      </Card>

      <View style={styles.privacyBox}>
        <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} style={styles.privacyIcon} />
        <AppText variant="small" style={styles.privacyText}>
          Built with privacy first. When launched, photos will be analyzed for your session only and never saved or shared with salons.
        </AppText>
      </View>

      <View style={styles.actions}>
        <Button
          title="Explore Salons Meanwhile"
          block
          onPress={() => nav.navigate("Discover")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
  },
  heroCard: {
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow.card,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconOuterRing: {
    alignSelf: "center",
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(255, 255, 255, 0.72)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(91, 42, 86, 0.14)",
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    lineHeight: 32,
  },
  heroSubtitle: {
    color: colors.inkSoft,
    marginTop: spacing.sm,
    lineHeight: 21,
  },
  featuresCard: {
    marginTop: spacing.lg,
    padding: spacing.lg,
  },
  featuresHeading: {
    marginBottom: spacing.md,
  },
  featuresList: {
    gap: spacing.md,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  featureIconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  featureTextWrap: {
    flex: 1,
  },
  featureDesc: {
    color: colors.inkSoft,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },
  privacyBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  privacyIcon: {
    marginTop: 1,
  },
  privacyText: {
    flex: 1,
    ...fonts.body,
    color: colors.inkSoft,
    lineHeight: 18,
  },
  actions: {
    marginTop: spacing.xl,
  },
});
