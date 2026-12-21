import React, { useState, forwardRef } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";

export const TextField = forwardRef(function TextField(
  { label, error, helperText, prefix, icon, password, right, clearable, editable = true, containerStyle, style, multiline, numberOfLines, onFocus, onBlur, value, onChangeText, ...rest },
  ref,
) {
  const [focus, setFocus] = useState(false);
  const [hidden, setHidden] = useState(true);

  const isMultiline = !!multiline;

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}

      <View style={[styles.box, isMultiline && styles.boxMultiline, focus && styles.boxFocused, !!error && styles.boxError, !editable && styles.boxDisabled]}>
        {/* Leading Icon */}
        {icon ? <View style={styles.leftIconContainer}>{typeof icon === "string" ? <Ionicons name={icon} size={20} color={focus ? colors.primary : colors.muted} /> : icon}</View> : null}

        {/* Text Prefix like +91 */}
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}

        {/* Core Input */}
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
          multiline={multiline}
          numberOfLines={numberOfLines}
          placeholderTextColor={colors.muted}
          secureTextEntry={password && hidden}
          textAlignVertical={isMultiline ? "top" : "center"}
          onFocus={(e) => {
            setFocus(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            onBlur?.(e);
          }}
          style={[styles.input, (prefix || icon) && { paddingLeft: 6 }, isMultiline && styles.inputMultiline, style]}
          {...rest}
        />

        {/* Clear Button */}
        {clearable && value ? (
          <Pressable onPress={() => onChangeText?.("")} hitSlop={8} style={styles.actionBtn}>
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}

        {/* Password Eye Toggle */}
        {password ? (
          <Pressable onPress={() => setHidden(!hidden)} hitSlop={10} style={styles.actionBtn}>
            <Ionicons name={hidden ? "eye-outline" : "eye-off-outline"} size={20} color={colors.muted} />
          </Pressable>
        ) : (
          right
        )}
      </View>

      {/* Helper text or Error message */}
      {error ? <Text style={styles.error}>{error}</Text> : helperText ? <Text style={styles.helper}>{helperText}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
  },
  label: {
    ...fonts.bodyBold,
    fontSize: 12.5,
    color: colors.inkSoft,
    marginBottom: 6,
  },
  box: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    minHeight: 52,
  },
  boxMultiline: {
    alignItems: "flex-start",
    minHeight: 90,
    paddingTop: 8,
  },
  boxFocused: {
    borderColor: colors.primary,
  },
  boxError: {
    borderColor: colors.rose,
  },
  boxDisabled: {
    backgroundColor: colors.surface2,
    opacity: 0.7,
  },
  leftIconContainer: {
    paddingLeft: 14,
    justifyContent: "center",
  },
  prefix: {
    ...fonts.monoBold,
    fontSize: 14,
    paddingLeft: 14,
    color: colors.ink,
  },
  input: {
    flex: 1,
    ...fonts.bodyBold,
    fontSize: 15,
    paddingVertical: 14,
    paddingHorizontal: 14,
    color: colors.ink,
  },
  inputMultiline: {
    paddingTop: 4,
    paddingBottom: 10,
  },
  actionBtn: {
    paddingRight: 14,
    justifyContent: "center",
  },
  error: {
    ...fonts.body,
    fontSize: 12,
    color: colors.rose,
    marginTop: 5,
  },
  helper: {
    ...fonts.body,
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 4,
  },
});
