import { StyleSheet, Text, View } from "react-native";
import { ownerColors } from "../../theme/ownerTheme";

// Turns "Rahul Sharma" into "RS".
function getInitials(name) {
  if (!name || name.trim() === "") {
    return "?";
  }

  const words = name.trim().split(" ");
  const firstLetter = words[0][0];
  const secondLetter = words.length > 1 ? words[words.length - 1][0] : "";

  return (firstLetter + secondLetter).toUpperCase();
}

// A round circle with a person's initials inside.
export default function Avatar({ name, size = 40, backgroundColor = ownerColors.primary }) {
  const circleStyle = {
    width: size,
    height: size,
    borderRadius: size / 2, // half the size makes a perfect circle
    backgroundColor: backgroundColor,
  };

  return (
    <View style={[styles.circle, circleStyle]}>
      <Text style={[styles.initials, { fontSize: size * 0.38 }]}>{getInitials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: "center",
    justifyContent: "center",
  },
  initials: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
});
