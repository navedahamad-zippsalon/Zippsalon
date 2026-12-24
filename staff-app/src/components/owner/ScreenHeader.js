import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// The text at the top of every Owner screen.
//
// smallText    -> small grey line above the title (optional)
// title        -> the big bold title
// subtitle     -> small grey line below the title (optional)
// rightContent -> anything to show on the right side, like a profile button (optional)
export default function ScreenHeader({ smallText, title, subtitle, rightContent }) {
  return (
    <View style={styles.row}>
      <View style={styles.textBox}>
        {smallText ? <Text style={styles.small}>{smallText}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.small}>{subtitle}</Text> : null}
      </View>

      {rightContent}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  textBox: {
    flex: 1, // take all space except what the right content needs
    marginRight: 12,
  },
  small: {
    fontSize: 13,
    fontWeight: "600",
    color: ownerColors.muted,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: ownerColors.ink,
    marginVertical: 2,
  },
});
