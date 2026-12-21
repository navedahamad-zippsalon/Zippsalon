import { View, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { AppText } from "./AppText";
import { colors, radius, shadow, hitSlop } from "../theme";

export function TopBar({
  title,
  subtitle,
  onBack,
  right,
  showBack = true,
  style,
}) {
  let nav = null;
  try {
    nav = useNavigation();
  } catch (e) {
    nav = null;
  }

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (nav && typeof nav.goBack === "function" && nav.canGoBack?.()) {
      nav.goBack();
    }
  };

  return (
    <View style={[styles.row, style]}>
      <View style={styles.leftContainer}>
        {showBack ? (
          <Pressable
            style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
            onPress={handleBack}
            hitSlop={hitSlop.md}
          >
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.titleContainer}>
        <AppText variant="h3" numberOfLines={1} style={styles.title}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="small" numberOfLines={1} style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      <View style={styles.rightContainer}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  leftContainer: {
    width: 38,
    alignItems: "flex-start",
  },
  titleContainer: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  rightContainer: {
    width: 38,
    alignItems: "flex-end",
  },
  title: {
    textAlign: "center",
  },
  subtitle: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
    textAlign: "center",
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    ...shadow.card,
  },
  backPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
});
