import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ownerColors } from "../../theme/ownerTheme";

// Friendly names for the tabs that are not built yet.
const SCREEN_TITLES = {
  Team: "Team",
  NewBooking: "New booking",
  Clients: "Clients",
};

// A temporary page for tabs we will build later.
// "route.name" is the tab's name, e.g. "Team".
export default function ComingSoonScreen({ route }) {
  const title = SCREEN_TITLES[route.name] ?? route.name;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.box}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>This screen is coming soon.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: ownerColors.background,
  },
  box: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: ownerColors.ink,
  },
  message: {
    fontSize: 14,
    color: ownerColors.muted,
    marginTop: 8,
  },
});
