import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { staffColors as colors } from "../theme/staffTheme";
export default function HomeButton({ label, onPress, disabled = false, secondary = false, loading = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{
        disabled: disabled || loading,
        busy: loading,
      }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && styles.pressed]}
    >
      {loading ? <ActivityIndicator color={secondary ? colors.primary : colors.surface} /> : <Text style={[styles.label, secondary && styles.secondaryLabel]}>{label}</Text>}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    backgroundColor: colors.primary,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  secondary: {
    backgroundColor: colors.surface,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.75,
  },
  label: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  secondaryLabel: {
    color: colors.primary,
  },
});
