import { StyleSheet, Text, View } from "react-native";
import { formatMoney } from "../../../../utils/staffFormat";
import { staffColors as colors } from "../../../../theme/staffTheme";
import { earningsPeriods } from "../utils/earningsHelpers";
import EarningsPeriodSelector from "./EarningsPeriodSelector";

export default function EarningsSummaryCard({ earnings, period, onSelect }) {
  const selectedKey = earnings.periods[period] ? period : Object.keys(earnings.periods)[0];
  const totals = earnings.periods[selectedKey];
  if (!totals) return null;
  return <View style={styles.card}>
    <EarningsPeriodSelector period={selectedKey} onSelect={onSelect} periods={earnings.periods} />
    <Text style={styles.label}>Recorded commission</Text>
    {totals.commission !== null && <Text style={styles.amount}>{formatMoney(totals.commission)}</Text>}
    <Text style={styles.period}>{earningsPeriods.find((item) => item.key === selectedKey)?.description}</Text>
    <View style={styles.stats}>
      {totals.revenue !== null && <View style={styles.stat}><Text style={styles.value}>{formatMoney(totals.revenue)}</Text><Text style={styles.caption}>Recorded revenue</Text></View>}
      {totals.records !== null && <View style={styles.stat}><Text style={styles.value}>{totals.records}</Text><Text style={styles.caption}>Commission records</Text></View>}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  card: { padding: 20, borderRadius: 24, backgroundColor: colors.primary, marginBottom: 22 }, label: { color: "#E1DAFF", fontSize: 13 },
  amount: { color: colors.surface, fontSize: 36, fontWeight: "800", marginTop: 9 }, period: { color: "#E1DAFF", fontSize: 12, marginTop: 8 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 18, borderTopWidth: 1, borderTopColor: "#8068FA", marginTop: 23, paddingTop: 20 },
  stat: { flexGrow: 1, flexBasis: 120, gap: 7 }, value: { color: colors.surface, fontSize: 19, fontWeight: "700" }, caption: { color: "#E1DAFF", fontSize: 11 },
});
