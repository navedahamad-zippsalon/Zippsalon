import { StyleSheet, Text, TextInput, View } from "react-native";
import { RatingInput } from "./RatingInput";
import { MOODS } from "./reviewHelpers";
import { colors, radius } from "../../theme/colors";
import { fonts } from "../../theme/fonts";

// One frosted card inside the review sheet: a service name, five stars and a short note.
// `value` is { stars, text }. `onChange` gets the updated value.
export function ServiceRatingCard({ name, value, onChange }) {
  return (
    <View style={styles.card}>
      <Text style={styles.name}>{name}</Text>

      <View style={styles.stars}>
        <RatingInput
          size={28}
          value={value.stars}
          onChange={(stars) => onChange({ ...value, stars })}
        />
      </View>
      <Text style={styles.mood}>{value.stars ? MOODS[value.stars] : "Tap to rate"}</Text>

      <TextInput
        value={value.text}
        onChangeText={(text) => onChange({ ...value, text })}
        placeholder="A few words about this service (optional)"
        placeholderTextColor={colors.onDark}
        maxLength={1000}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    padding: 18,
    borderRadius: radius.lg,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  name: { ...fonts.serif, fontSize: 18, color: colors.white, textAlign: "center" },
  stars: { marginTop: 14 },
  mood: {
    ...fonts.bodyBold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: colors.gold,
    textAlign: "center",
    marginTop: 10,
    textTransform: "uppercase",
  },
  input: {
    marginTop: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.goldLine,
    ...fonts.body,
    fontSize: 13.5,
    color: colors.white,
  },
});
