import { Pressable, Text, View, StyleSheet } from "react-native";
import { colors, radius } from "../theme";
import { fonts } from "../theme/fonts";

export function Chip({
  label,
  children,
  on = false,
  icon,
  rightIcon,
  disabled = false,
  onPress,
  style,
  textStyle,
}) {
  const content = label ?? children;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.chip,
        on && styles.on,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      {icon ? <View style={styles.iconContainer}>{icon}</View> : null}
      <Text style={[styles.text, on && styles.textOn, textStyle]}>
        {content}
      </Text>
      {rightIcon ? <View style={styles.rightIconContainer}>{rightIcon}</View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  on: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  text: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.inkSoft,
  },
  textOn: {
    color: "#FFFFFF",
  },
  iconContainer: {
    marginRight: 6,
  },
  rightIconContainer: {
    marginLeft: 6,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.45,
  },
});
