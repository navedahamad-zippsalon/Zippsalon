import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AppIcon from "../AppIcon";
import { ownerColors } from "../../theme/ownerTheme";

// For each tab name, which icon and label to show.
// The "NewBooking" tab has no label because it is the round "+" button in the middle.
const TAB_INFO = {
  Home: { icon: "Home", label: "Home" },
  Team: { icon: "Team", label: "Team" },
  NewBooking: { icon: "Plus", label: "" },
  Clients: { icon: "Clients", label: "Clients" },
  Earnings: { icon: "Earnings", label: "Earnings" },
};

// Our own bottom navigation bar: a dark, rounded bar that floats above the screen.
//
// React Navigation gives us these props automatically:
//   state      -> the list of tabs (state.routes) and which one is open (state.index)
//   navigation -> lets us move to another tab
export default function OwnerTabBar({ state, navigation }) {
  // "insets" tells us how much space the phone needs at the bottom
  // (for example the home-gesture line on newer phones).
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { bottom: insets.bottom + 12 }]}>
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const tab = TAB_INFO[route.name];

        function handlePress() {
          // Tell React Navigation that a tab was pressed (this is the standard pattern).
          const event = navigation.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });

          // Only move if we are not already on this tab.
          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        }

        // The middle "+" tab looks different: a big lime square button.
        if (route.name === "NewBooking") {
          return (
            <Pressable
              key={route.key}
              style={styles.tab}
              onPress={handlePress}
              accessibilityRole="button"
              accessibilityLabel="New booking"
            >
              <View style={styles.plusButton}>
                <AppIcon name={tab.icon} size={24} color={ownerColors.ink} />
              </View>
            </Pressable>
          );
        }

        // A normal tab: icon + label. The open tab gets a lime icon background.
        return (
          <Pressable
            key={route.key}
            style={styles.tab}
            onPress={handlePress}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
          >
            <View style={[styles.iconBox, isFocused && styles.iconBoxFocused]}>
              <AppIcon name={tab.icon} size={21} color={isFocused ? ownerColors.ink : "#8D8DA0"} />
            </View>
            <Text style={[styles.label, isFocused && styles.labelFocused]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute", // float above the screen content
    left: 14,
    right: 14,
    height: 70,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: ownerColors.ink,
    borderRadius: 26,
    paddingHorizontal: 6,
    // shadow (iOS) and elevation (Android) make it look raised
    shadowColor: "#12121C",
    shadowOpacity: 0.25,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  tab: {
    flex: 1, // every tab gets the same width
    alignItems: "center",
    justifyContent: "center",
  },
  iconBox: {
    width: 40,
    height: 30,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBoxFocused: {
    backgroundColor: ownerColors.lime,
  },
  label: {
    fontSize: 10.5,
    fontWeight: "600",
    color: "#8D8DA0",
    marginTop: 3,
  },
  labelFocused: {
    color: "#FFFFFF",
  },
  plusButton: {
    width: 50,
    height: 50,
    borderRadius: 18,
    backgroundColor: ownerColors.lime,
    alignItems: "center",
    justifyContent: "center",
  },
});
