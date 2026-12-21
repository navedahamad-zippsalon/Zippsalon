import { View, Text, StyleSheet } from "react-native";
import { colors, radius } from "../theme";
import { fonts } from "../theme/fonts";

const tones = {
  success: { bg: colors.successTint, fg: "#256B45" },
  gold: { bg: colors.goldTint, fg: "#9A6712" },
  rose: { bg: colors.roseTint, fg: "#B5384F" },
  primary: { bg: colors.primaryTint, fg: colors.primary },
};

export function Badge({
  label,
  children,
  tone = "primary",
  size = "md",
  icon,
  style,
  textStyle,
}) {
  const t = tones[tone] || tones.primary;
  const content = label ?? children;

  return (
    <View
      style={[
        styles.box,
        size === "sm" && styles.boxSm,
        { backgroundColor: t.bg },
        style,
      ]}
    >
      {icon ? <View style={styles.iconContainer}>{icon}</View> : null}
      <Text
        style={[
          styles.text,
          size === "sm" && styles.textSm,
          { color: t.fg },
          textStyle,
        ]}
      >
        {content}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    alignSelf: "flex-start",
  },
  boxSm: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  iconContainer: {
    marginRight: 4,
  },
  text: {
    ...fonts.bodyBold,
    fontSize: 11,
  },
  textSm: {
    fontSize: 10,
  },
});
