import { Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./Icon";
import { colors } from "../theme/colors";

export function StarRating({
  rating,
  reviewCount,
  size = 13,
  color = colors.gold,
  textStyle,
  style,
}) {
  const numeric = Number(rating);
  const hasRating = rating !== null && rating !== undefined && numeric > 0;
  const label = hasRating ? numeric.toFixed(1) : "New";
  const countText = hasRating && reviewCount > 0 ? ` (${reviewCount})` : "";

  return (
    <View style={[styles.row, style]}>
      <Icon name="star" size={size} color={color} />
      <Text style={textStyle}>
        {label}
        {countText}
      </Text>
    </View>
  );
}

export function StarRow({
  value = 0,
  max = 5,
  size = 16,
  onChange,
  gap = 4,
  style,
}) {
  const count = Math.max(0, Math.min(max, Math.round(Number(value) || 0)));

  if (onChange) {
    return (
      <View style={[styles.row, { gap }, style]}>
        {Array.from({ length: max }, (_, idx) => {
          const starNum = idx + 1;
          const active = starNum <= count;
          return (
            <Pressable key={starNum} onPress={() => onChange(starNum)} hitSlop={6}>
              <Icon
                name={active ? "star" : "starOutline"}
                size={size}
                color={active ? colors.gold : colors.line}
              />
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View style={[styles.row, { gap }, style]}>
      {Array.from({ length: count }, (_, idx) => (
        <Icon key={idx} name="star" size={size} color={colors.gold} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
});
