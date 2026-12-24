import { StyleSheet, Text, View } from "react-native";
import AppIcon from "../AppIcon";
import { ownerColors } from "../../theme/ownerTheme";

// A small white tile with an icon, a big number and a label.
// We show these two per row, like a grid.
export default function StatTile({ icon, value, label, iconColor, iconBackground }) {
  return (
    <View style={styles.tile}>
      <View style={[styles.iconBox, { backgroundColor: iconBackground }]}>
        <AppIcon name={icon} size={18} color={iconColor} />
      </View>

      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: "48%", // two tiles fit in one row, with a small gap
    backgroundColor: ownerColors.surface,
    borderRadius: 22,
    padding: 14,
    marginBottom: 12,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  value: {
    fontSize: 22,
    fontWeight: "800",
    color: ownerColors.ink,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: ownerColors.muted,
    marginTop: 2,
  },
});
