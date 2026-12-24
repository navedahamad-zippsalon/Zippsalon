import { Pressable, StyleSheet, Text, View } from "react-native";
import { earningsPeriods } from "../utils/earningsHelpers";
import { staffColors as colors } from "../../../../theme/staffTheme";

export default function EarningsPeriodSelector({ period, onSelect, periods }) {
  return <View style={styles.row} accessibilityRole="tablist">
    {earningsPeriods.filter((item) => periods[item.key]).map((item) => <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: period === item.key }} onPress={() => onSelect(item.key)} style={[styles.tab, period === item.key && styles.active]}>
      <Text style={[styles.label, period === item.key && styles.selected]}>{item.label}</Text>
    </Pressable>)}
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", backgroundColor: "#4830C8", padding: 4, borderRadius: 13, marginBottom: 24 },
  tab: { flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 4, borderRadius: 10 },
  active: { backgroundColor: colors.surface }, label: { color: "#E1DAFF", fontSize: 12, fontWeight: "600", textAlign: "center" }, selected: { color: colors.primary },
});
