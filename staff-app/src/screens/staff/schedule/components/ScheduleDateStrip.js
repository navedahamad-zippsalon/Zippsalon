import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { addDays, dateLabel, weekDates } from "../utils/dateHelpers";
import { scheduleColors as colors } from "../scheduleTheme";

export default function ScheduleDateStrip({ selectedDate, today, onSelect, disabled }) {
  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <Text style={styles.month}>{dateLabel(selectedDate, { month: "long", year: "numeric" })}</Text>
        <Pressable accessibilityRole="button" onPress={() => onSelect(today)} disabled={disabled} style={styles.control}><Text style={styles.link}>Today</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => onSelect(addDays(selectedDate, -7))} disabled={disabled} style={styles.control}><Text style={styles.arrow}>‹</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next week" onPress={() => onSelect(addDays(selectedDate, 7))} disabled={disabled} style={styles.control}><Text style={styles.arrow}>›</Text></Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
        {weekDates(selectedDate).map((date) => (
          <Pressable key={date} accessibilityRole="button" accessibilityLabel={dateLabel(date, { weekday: "long", day: "numeric", month: "long" })} accessibilityState={{ selected: date === selectedDate }} disabled={disabled} onPress={() => onSelect(date)} style={[styles.day, date === today && styles.today, date === selectedDate && styles.selected]}>
            <Text style={[styles.weekday, date === selectedDate && styles.selectedText]}>{dateLabel(date, { weekday: "short" })}</Text>
            <Text style={[styles.number, date === selectedDate && styles.selectedText]}>{dateLabel(date, { day: "numeric" })}</Text>
            <View style={[styles.dot, date === today && styles.todayDot, date === selectedDate && date === today && styles.whiteDot]} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 20 }, heading: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  month: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text }, control: { minWidth: 38, minHeight: 44, alignItems: "center", justifyContent: "center" },
  link: { fontSize: 12, color: colors.primary, fontWeight: "700" }, arrow: { color: colors.text, fontSize: 28 },
  dates: { gap: 8, paddingVertical: 4 }, day: { width: 48, paddingVertical: 12, borderRadius: 16, alignItems: "center", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 6 },
  today: { borderColor: colors.primary }, selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  weekday: { fontSize: 10, color: colors.muted }, number: { fontSize: 19, fontWeight: "700", color: colors.text }, selectedText: { color: colors.surface },
  dot: { width: 4, height: 4, borderRadius: 2 }, todayDot: { backgroundColor: colors.primary }, whiteDot: { backgroundColor: colors.surface },
});
