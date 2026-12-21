import React, { useRef, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";

export function OtpInput({ value = "", onChange, onComplete, length = 6, error, disabled = false, autoFocus = true }) {
  const inputRef = useRef(null);
  const [isFocused, setIsFocused] = useState(false);

  // Guard against undefined/null
  const val = value ?? "";

  const handleChange = (text) => {
    const clean = text.replace(/\D/g, "").slice(0, length);
    onChange?.(clean);

    // Auto-trigger completion when all digits are filled
    if (clean.length === length) {
      onComplete?.(clean);
    }
  };

  // Re-enable keyboard reliably on both Android & iOS after dismissal
  const handlePress = () => {
    if (disabled) return;
    if (inputRef.current) {
      inputRef.current.blur();
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  };

  return (
    <View style={styles.container}>
      <Pressable onPress={handlePress} style={styles.row}>
        {Array.from({ length }, (_, i) => {
          const char = val[i] ?? "";
          // Only highlight the current empty box when the input is actually focused
          const isActive = isFocused && !disabled && i === val.length && i < length;
          const isFilled = !!char;

          return (
            <View key={i} style={[styles.box, isFilled && styles.boxFilled, isActive && styles.boxActive, !!error && styles.boxError, disabled && styles.boxDisabled]}>
              <Text style={[styles.digit, isActive && !isFilled && styles.cursorPlaceholder, !!error && { color: colors.rose }]}>{char || (isActive ? "|" : "")}</Text>
            </View>
          );
        })}
      </Pressable>

      {/* Hidden input kept transparent with pointerEvents="none" so taps always trigger handlePress */}
      <TextInput
        ref={inputRef}
        value={val}
        autoFocus={autoFocus}
        editable={!disabled}
        maxLength={length}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        onChangeText={handleChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={styles.hiddenInput}
        pointerEvents="none"
      />

      {/* Error message */}
      {error && typeof error === "string" ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 12,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  box: {
    flex: 1,
    height: 58,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  boxFilled: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primaryTint,
  },
  boxActive: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    borderWidth: 2,
  },
  boxError: {
    borderColor: colors.rose,
    backgroundColor: colors.roseTint || "#FCEAEE",
  },
  boxDisabled: {
    backgroundColor: colors.surface2,
    opacity: 0.6,
  },
  digit: {
    ...fonts.monoBold,
    fontSize: 22,
    color: colors.ink,
  },
  cursorPlaceholder: {
    color: colors.primary,
    ...fonts.body,
    fontSize: 20,
    opacity: 0.8,
  },
  hiddenInput: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
  },
  errorText: {
    ...fonts.body,
    fontSize: 12,
    color: colors.rose,
    marginTop: 8,
    textAlign: "center",
  },
});
