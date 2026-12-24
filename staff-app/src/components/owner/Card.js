import { StyleSheet, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A white box with rounded corners.
// Whatever we put between <Card> and </Card> shows inside the box.
export default function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ownerColors.surface,
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
  },
});
