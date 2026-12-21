import { View, Pressable, Text, StyleSheet } from "react-native";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";

// items: [{ key, label }]   value: current key   onChange(key)
export function TabRow({ items, value, onChange }) {
  return (
    <View style={styles.row}>
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable key={i.key} style={[styles.item, on && styles.on]} onPress={() => onChange(i.key)}>
            <Text style={[styles.text, on && { color: colors.primary }]}>{i.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: colors.line, marginTop: 18 },
  item: { flex: 1, alignItems: "center", paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: "transparent" },
  on: { borderBottomColor: colors.primary },
  text: { ...fonts.bodyBold, fontSize: 13, color: colors.muted },
});
