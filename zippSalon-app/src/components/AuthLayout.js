import React from "react";
import { View, Text, ScrollView, Pressable, KeyboardAvoidingView, Platform, StyleSheet, Keyboard } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { colors, gradients } from "../theme/colors";
import { fonts } from "../theme/fonts";

export function AuthLayout({ title, subtitle, step, total = 3, canGoBack = true, onBack, children }) {
  const nav = useNavigation();

  const handleBack = () => {
    Keyboard.dismiss();
    if (onBack) {
      onBack();
    } else if (nav?.canGoBack?.()) {
      nav.goBack();
    }
  };

  const showBackButton = canGoBack && (onBack || nav?.canGoBack?.());

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {/* 1. Light status bar for the dark plum header */}
      <StatusBar style="light" />

      {/* 2. Fallback to gradients.primary so it never crashes */}
      <LinearGradient colors={gradients?.brand || gradients?.primary || [colors.primary, colors.primaryDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.header}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.row}>
            {showBackButton ? (
              <Pressable onPress={handleBack} style={({ pressed }) => [styles.back, pressed && { opacity: 0.7 }]} hitSlop={8}>
                <Ionicons name="chevron-back" size={20} color={colors.white} />
              </Pressable>
            ) : (
              <View style={{ width: 36 }} />
            )}

            {/* Stepper Dots */}
            {step ? (
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                {Array.from({ length: total }, (_, i) => {
                  const isActive = i < step;
                  return (
                    <View
                      key={i}
                      style={[
                        styles.dot,
                        isActive && {
                          backgroundColor: colors.gold,
                          width: 22,
                        },
                      ]}
                    />
                  );
                })}
              </View>
            ) : null}

            <View style={{ width: 36 }} />
          </View>

          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
        </SafeAreaView>
      </LinearGradient>

      {/* Scrollable Form Body */}
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 60 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    marginBottom: 14,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255, 255, 255, 0.18)", // Replaced missing colors.whiteSoft
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255, 255, 255, 0.3)",
  },
  title: {
    ...fonts.heading,
    fontSize: 28,
    color: colors.white,
  },
  sub: {
    ...fonts.body,
    fontSize: 13.5,
    color: "rgba(255, 255, 255, 0.78)", // Replaced missing colors.onDark with high-contrast text
    marginTop: 6,
    lineHeight: 20,
  },
});
