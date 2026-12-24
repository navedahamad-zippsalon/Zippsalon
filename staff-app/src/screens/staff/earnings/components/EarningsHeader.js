import { StyleSheet, Text, View } from "react-native";
import { staffColors as colors } from "../../../../theme/staffTheme";

export default function EarningsHeader({ rate }) {
  return <View style={styles.header}>
    <Text style={styles.eyebrow}>YOUR WORK, YOUR EARNINGS</Text>
    <Text style={styles.title}>Earnings</Text>
    {rate != null && <Text style={styles.subtitle}>Default commission rate · {rate}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  header: { marginBottom: 24, gap: 7 }, eyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 1.5, color: colors.muted },
  title: { fontSize: 30, fontWeight: "800", color: colors.text }, subtitle: { fontSize: 13, color: colors.muted },
});
