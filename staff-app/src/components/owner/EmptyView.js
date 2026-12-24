import { StyleSheet, Text } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A short grey message for when a list has nothing in it.
export default function EmptyView({ message }) {
  return <Text style={styles.message}>{message}</Text>;
}

const styles = StyleSheet.create({
  message: {
    textAlign: "center",
    color: ownerColors.muted,
    fontSize: 13,
    paddingVertical: 18,
  },
});
