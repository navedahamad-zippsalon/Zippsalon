import { Pressable, StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A yellow box that explains what went wrong, with a "Try again" button.
export default function ErrorView({ message, onRetry }) {
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Could not load this page</Text>
      <Text style={styles.message}>{message}</Text>

      <Pressable style={styles.button} onPress={onRetry} accessibilityRole="button">
        <Text style={styles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: ownerColors.warnSoft,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: ownerColors.ink,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    color: ownerColors.muted,
    marginTop: 6,
  },
  button: {
    alignSelf: "flex-start",
    backgroundColor: ownerColors.ink,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 12,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
