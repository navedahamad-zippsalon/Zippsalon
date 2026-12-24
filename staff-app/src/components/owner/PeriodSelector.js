import { Pressable, StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// A row of buttons where only one can be selected, like:
//   [ Today ] [ This week ] [ This month ]
//
// options       -> list of { value, label }
// selectedValue -> the value that is currently selected
// onChange      -> function we call with the new value when a button is pressed
export default function PeriodSelector({ options, selectedValue, onChange }) {
  return (
    <View style={styles.row}>
      {options.map((option) => {
        const isSelected = option.value === selectedValue;

        return (
          <Pressable
            key={option.value}
            style={[styles.button, isSelected && styles.selectedButton]}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
          >
            <Text style={[styles.text, isSelected && styles.selectedText]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    backgroundColor: "#E9E9F0",
    borderRadius: 15,
    padding: 4,
    marginBottom: 14,
  },
  button: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: "center",
  },
  selectedButton: {
    backgroundColor: ownerColors.surface,
  },
  text: {
    fontSize: 13,
    fontWeight: "700",
    color: ownerColors.muted,
  },
  selectedText: {
    color: ownerColors.ink,
  },
});
