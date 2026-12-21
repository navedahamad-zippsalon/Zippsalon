import { ScrollView, Pressable, View, Text, StyleSheet } from "react-native";
import { Icon } from "../../components/Icon";
import { Skeleton } from "../../components/States";
import { colors } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

const CATEGORY_VISUALS = [
  { match: /hair|cut|style|color|keratin|balayage/i, icon: "catHair", color: "#B5384F", bg: colors.roseTint },
  { match: /nail|manicure|pedicure/i, icon: "catNails", color: "#9A6712", bg: colors.goldTint },
  { match: /spa|massage|relax|therapy/i, icon: "catSpa", color: colors.primary, bg: colors.primaryTint },
  { match: /skin|facial|glow|cleanup|peel/i, icon: "catSkin", color: "#256B45", bg: colors.successTint },
  { match: /bridal|wedding|mehendi|mehndi/i, icon: "catBridal", color: "#B5384F", bg: colors.roseTint },
  { match: /makeup|lash|brow|eye/i, icon: "catMakeup", color: "#9A6712", bg: colors.goldTint },
  { match: /men|beard|shave|groom/i, icon: "catMen", color: colors.primary, bg: colors.primaryTint },
  { match: /wax|thread|laser/i, icon: "catWax", color: "#256B45", bg: colors.successTint },
];

const FALLBACK_STYLES = [
  { bg: colors.primaryTint, color: colors.primary },
  { bg: colors.roseTint, color: "#B5384F" },
  { bg: colors.goldTint, color: "#9A6712" },
  { bg: colors.successTint, color: "#256B45" },
];

function getCategoryVisual(name = "", index = 0) {
  const found = CATEGORY_VISUALS.find((rule) => rule.match.test(name));
  if (found) return found;
  const fallback = FALLBACK_STYLES[index % FALLBACK_STYLES.length];
  return { icon: "catDefault", color: fallback.color, bg: fallback.bg };
}

export function CategoryRow({ categories = [], loading = false, onPick }) {
  if (loading && categories.length === 0) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.list}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i} style={styles.item}>
            <Skeleton style={styles.circle} />
            <Skeleton style={styles.skeletonLabel} />
          </View>
        ))}
      </ScrollView>
    );
  }

  if (!categories.length) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
    >
      {categories.map((cat, idx) => {
        const visual = getCategoryVisual(cat.name, idx);
        return (
          <Pressable
            key={cat.id || cat.name}
            onPress={() => onPick?.(cat)}
            style={({ pressed }) => [
              styles.item,
              pressed && { opacity: 0.75, transform: [{ scale: 0.93 }] },
            ]}
          >
            <View style={[styles.circle, { backgroundColor: visual.bg }]}>
              <Icon name={visual.icon} size={24} color={visual.color} />
            </View>
            <Text style={styles.label} numberOfLines={1}>
              {cat.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, gap: 14 },
  item: { alignItems: "center", gap: 6, width: 66 },
  circle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(36, 18, 32, 0.05)",
  },
  label: { ...fonts.bodyBold, fontSize: 11.5, color: colors.inkSoft, textAlign: "center" },
  skeletonLabel: { width: 44, height: 10, borderRadius: 5 },
});
