import { StyleSheet, Text, View } from "react-native";
import { staffColors as colors } from "../theme/staffTheme";
export default function HomeStatusBadge({ label, tone = "purple" }) {
  return (
    <View style={[styles.badge, styles[`${tone}Background`]]}>
      <Text style={[styles.text, styles[`${tone}Text`]]}>{label}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
  },
  purpleBackground: {
    backgroundColor: colors.primarySoft,
  },
  purpleText: {
    color: colors.primary,
  },
  greenBackground: {
    backgroundColor: colors.greenSoft,
  },
  greenText: {
    color: colors.green,
  },
  amberBackground: {
    backgroundColor: colors.amberSoft,
  },
  amberText: {
    color: colors.amber,
  },
  blueBackground: {
    backgroundColor: colors.blueSoft,
  },
  blueText: {
    color: colors.blue,
  },
  mutedBackground: {
    backgroundColor: colors.background,
  },
  mutedText: {
    color: colors.muted,
  },
});
