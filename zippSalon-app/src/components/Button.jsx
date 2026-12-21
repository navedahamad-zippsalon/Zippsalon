import {
  Pressable,
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colors, radius } from "../theme";
import { fonts } from "../theme/fonts";

const variants = {
  primary: { box: { backgroundColor: colors.primary }, text: "#fff" },
  gold: { box: { backgroundColor: colors.gold }, text: "#3A2205" },
  ghost: {
    box: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line },
    text: colors.ink,
  },
  outline: {
    box: { borderWidth: 1.5, borderColor: colors.primary, backgroundColor: "transparent" },
    text: colors.primary,
  },
};

export function Button({
  title,
  children,
  onPress,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  block = false,
  icon,
  style,
  textStyle,
  ...rest
}) {
  const v = variants[variant] || variants.primary;
  const content = title ?? children;
  const isInactive = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isInactive, busy: loading }}
      onPress={onPress}
      disabled={isInactive}
      style={({ pressed }) => [
        styles.base,
        size === "sm" && styles.sm,
        v.box,
        block && { alignSelf: "stretch" },
        isInactive && styles.disabled,
        pressed && !isInactive && styles.pressed,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.text} />
      ) : (
        <>
          {icon ? <View style={styles.iconContainer}>{icon}</View> : null}
          {content ? (
            <Text
              style={[
                styles.label,
                size === "sm" && styles.labelSm,
                { color: v.text },
                textStyle,
              ]}
            >
              {content}
            </Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    minHeight: 48,
  },
  sm: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    minHeight: 36,
  },
  label: {
    ...fonts.heavy,
    fontSize: 14.5,
  },
  labelSm: {
    fontSize: 12.5,
  },
  iconContainer: {
    marginRight: 8,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  disabled: {
    opacity: 0.45,
  },
});
