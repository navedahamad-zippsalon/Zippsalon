import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A spinning circle with a short message, shown while data is loading.
export default function LoadingView({ message }) {
  return (
    <View style={styles.box}>
      <ActivityIndicator size="large" color={ownerColors.primary} />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: "center",
    paddingVertical: 60,
  },
  message: {
    marginTop: 14,
    fontSize: 13,
    color: ownerColors.muted,
  },
});
