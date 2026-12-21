import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";

export function Avatar({ uri, name = "", size = 56, style }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);
  const initial = (name?.trim()?.[0] || "U").toUpperCase();
  const radiusStyle = { width: size, height: size, borderRadius: size / 2 };

  if (uri && !failed) {
    return (
      <View style={[styles.wrap, radiusStyle, style]}>
        <Image
          source={{ uri }}
          style={radiusStyle}
          contentFit="cover"
          onError={() => setFailed(true)}
        />
      </View>
    );
  }

  return (
    <LinearGradient
      colors={["#D14B72", "#5B2A56"]}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={[styles.fallback, radiusStyle, style]}
    >
      <Text style={[styles.initial, { fontSize: Math.round(size * 0.39) }]}>
        {initial}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: "hidden",
    backgroundColor: colors.primaryTint,
  },
  fallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  initial: {
    ...fonts.heading,
    color: colors.white,
  },
});
