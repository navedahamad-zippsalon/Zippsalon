import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { colors, gradients, radius, shadow } from "../theme/colors";
import { fonts } from "../theme/fonts";
import { money } from "../utils/format";

// One line of the bill: a label on the left, an amount on the right.
function Line({ label, value, tone }) {
  return (
    <View style={styles.line}>
      <Text style={[styles.label, tone && { color: tone }]}>{label}</Text>
      <Text style={[styles.value, tone && { color: tone }]}>{value}</Text>
    </View>
  );
}

// Luxury bill card. Lines with a zero amount are hidden, so GST only shows when there is some.
//
// Props: subtotal, discount, cgst, sgst, igst, gst (total tax), total,
//        paid (true shows a "Paid" seal), taxNote (small muted text under the total)
export function BillSummary({ subtotal, discount, cgst, sgst, igst, gst, total, paid, taxNote }) {
  const hasSplit = cgst > 0 || sgst > 0 || igst > 0;

  return (
    <View style={styles.card}>
      <Line label="Item total" value={money(subtotal)} />
      {discount > 0 ? <Line label="Discount" value={`- ${money(discount)}`} tone={colors.success} /> : null}

      {hasSplit ? (
        <>
          {cgst > 0 ? <Line label="CGST" value={money(cgst)} /> : null}
          {sgst > 0 ? <Line label="SGST" value={money(sgst)} /> : null}
          {igst > 0 ? <Line label="IGST" value={money(igst)} /> : null}
        </>
      ) : gst > 0 ? (
        <Line label="GST" value={money(gst)} />
      ) : null}

      <Line label="Convenience fee" value="FREE" tone={colors.success} />

      <View style={styles.rule} />

      <LinearGradient colors={gradients.luxe} style={styles.totalBox}>
        <View style={styles.totalLeft}>
          <Text style={styles.totalLabel}>{paid ? "TOTAL PAID" : "TOTAL PAYABLE"}</Text>
          {taxNote ? <Text style={styles.taxNote}>{taxNote}</Text> : null}
        </View>
        <Text style={styles.totalValue} numberOfLines={1} adjustsFontSizeToFit>
          {money(total)}
        </Text>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.goldLine,
    padding: 18,
    ...shadow.card,
  },
  line: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7 },
  label: { ...fonts.body, fontSize: 13.5, color: colors.inkSoft },
  value: { ...fonts.bodyBold, fontSize: 13.5, color: colors.ink },
  rule: { height: 1, backgroundColor: colors.goldLine, marginVertical: 12 },
  totalBox: {
    borderRadius: radius.md,
    paddingVertical: 16,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  totalLeft: { flex: 1, paddingRight: 12 },
  totalLabel: { ...fonts.bodyBold, fontSize: 11, letterSpacing: 2, color: colors.gold },
  taxNote: { ...fonts.body, fontSize: 10.5, color: colors.onDark, marginTop: 3 },
  totalValue: { ...fonts.serif, fontSize: 26, lineHeight: 32, color: colors.white, flexShrink: 0 },
});
