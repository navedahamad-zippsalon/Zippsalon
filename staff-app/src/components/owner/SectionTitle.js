import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A bold heading for a section, with an optional small note on the right.
// Example:  Coming up today                    10 max
export default function SectionTitle({ title, note }) {
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
    color: ownerColors.ink,
  },
  note: {
    fontSize: 12,
    fontWeight: "600",
    color: ownerColors.muted,
  },
});
