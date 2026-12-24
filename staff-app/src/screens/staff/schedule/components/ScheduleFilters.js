import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { scheduleColors as colors } from "../scheduleTheme";

const filters = [{ key: "all", label: "All" }, { key: "upcoming", label: "Upcoming" }, { key: "in-service", label: "In service" }, { key: "completed", label: "Completed" }];

export default function ScheduleFilters({ filter, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {filters.map((item) => <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: filter === item.key }} onPress={() => onChange(item.key)} style={[styles.chip, filter === item.key && styles.selected]}><Text style={[styles.label, filter === item.key && styles.selectedText]}>{item.label}</Text></Pressable>)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingBottom: 18 }, chip: { minHeight: 44, paddingHorizontal: 16, justifyContent: "center", borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary }, label: { fontSize: 12, fontWeight: "600", color: colors.muted }, selectedText: { color: colors.primary },
});
