import { useEffect, useRef } from "react";
import { View, Animated, Text, StyleSheet } from "react-native";
import { colors, radius } from "../theme/colors";
import { fonts } from "../theme/fonts";

export function LiveBadge({ label }) {
  const o = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([Animated.timing(o, { toValue: 0.25, duration: 800, useNativeDriver: true }), Animated.timing(o, { toValue: 1, duration: 800, useNativeDriver: true })]),
    );
    anim.start();
    return () => anim.stop();
  }, [o]);

  return (
    <View style={styles.box}>
      <Animated.View style={[styles.dot, { opacity: o }]} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.successTint, paddingVertical: 4, paddingHorizontal: 9, borderRadius: radius.pill, alignSelf: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.liveDot },
  text: { ...fonts.bodyBold, fontSize: 11, color: colors.successText },
});
