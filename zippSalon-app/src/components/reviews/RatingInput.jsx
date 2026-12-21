import { useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Icon } from "../Icon";
import { colors } from "../../theme/colors";

// One star that pops a little when it is tapped.
function Star({ filled, size, onPress }) {
  const [scale] = useState(() => new Animated.Value(1));

  const pop = () => {
    Haptics.selectionAsync();
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.3, duration: 110, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  return (
    <Pressable onPress={pop} hitSlop={6}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Icon
          name={filled ? "star" : "starOutline"}
          size={size}
          color={filled ? colors.gold : colors.onDark}
        />
      </Animated.View>
    </Pressable>
  );
}

// Five tappable gold stars. `value` is 0 to 5.
export function RatingInput({ value, onChange, size = 40 }) {
  return (
    <View style={styles.row}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} filled={n <= value} size={size} onPress={() => onChange(n)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", gap: 10 },
});
