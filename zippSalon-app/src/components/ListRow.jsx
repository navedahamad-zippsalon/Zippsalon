import React from "react";
import { View, Pressable, Text, StyleSheet } from "react-native";
import { colors, radius } from "../theme";
import { fonts } from "../theme/fonts";
import { Icon } from "./Icon";

export function ListRow({
  icon,
  title,
  subtitle,
  right,
  value,
  onPress,
  last = false,
  showChevron = true,
  disabled = false,
  style,
}) {
  const isPressable = typeof onPress === "function" && !disabled;

  return (
    <Pressable
      onPress={onPress}
      disabled={!isPressable}
      style={({ pressed }) => [
        styles.row,
        last && styles.lastRow,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.left}>
        {icon ? (
          <View style={styles.iconBox}>
            {typeof icon === "string" ? (
              <Icon name={icon} size={22} color={colors.primary} />
            ) : (
              icon
            )}
          </View>
        ) : null}

        <View style={styles.textContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      {right ? (
        right
      ) : value || showChevron ? (
        <Text style={styles.value}>
          {value ? `${value}${showChevron ? " ›" : ""}` : "›"}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    paddingRight: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryTint,
    alignItems: "center",
    justifyContent: "center",
  },
  textContainer: {
    flex: 1,
  },
  title: {
    ...fonts.bodyBold,
    fontSize: 14,
    color: colors.ink,
  },
  subtitle: {
    ...fonts.body,
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
    lineHeight: 16,
  },
  value: {
    ...fonts.mono,
    fontSize: 12,
    color: colors.muted,
  },
  pressed: {
    backgroundColor: colors.surface2,
  },
  disabled: {
    opacity: 0.5,
  },
});
