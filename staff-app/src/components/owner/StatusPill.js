import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// For every booking status the backend sends, which words and colours to show.
const STATUS_STYLES = {
  pending: { label: "Pending", color: ownerColors.warn, background: ownerColors.warnSoft },
  confirmed: { label: "Confirmed", color: ownerColors.info, background: ownerColors.infoSoft },
  checked_in: { label: "In service", color: ownerColors.primary, background: ownerColors.primarySoft },
  in_progress: { label: "In service", color: ownerColors.primary, background: ownerColors.primarySoft },
  done: { label: "Completed", color: ownerColors.success, background: ownerColors.successSoft },
  cancelled: { label: "Cancelled", color: ownerColors.danger, background: ownerColors.dangerSoft },
};

// A small coloured label that shows a booking's status.
export default function StatusPill({ status }) {
  // If the backend sends a status we don't know, show it in grey.
  const statusStyle = STATUS_STYLES[status] ?? {
    label: status,
    color: ownerColors.muted,
    background: ownerColors.background,
  };

  return (
    <View style={[styles.pill, { backgroundColor: statusStyle.background }]}>
      <Text style={[styles.text, { color: statusStyle.color }]}>{statusStyle.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 4,
  },
  text: {
    fontSize: 10,
    fontWeight: "700",
  },
});
