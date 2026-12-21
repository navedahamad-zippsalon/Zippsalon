import React from "react";
import { StyleSheet, View, Text, Pressable, Platform } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { colors } from "../theme/colors";
import { fonts } from "../theme/fonts";
import { AIStyleScreen } from "../screens/ai/AIStyleScreen";
import { HomeScreen } from "../screens/home/HomeScreen";
import { DiscoverScreen } from "../screens/discover/DiscoverScreen";
import { BookingsScreen } from "../screens/bookings/BookingsScreen";
import { ProfileScreen } from "../screens/profile/ProfileScreen";

const Tab = createBottomTabNavigator();

const icon =
  (name, outline) =>
  ({ focused, color }) => (
    <Ionicons
      name={focused ? name : outline}
      size={24}
      color={color}
      style={{ marginBottom: 3 }}
    />
  );

// Custom Center AI Style Button matching the screenshot
function AiTabButton({ onPress, accessibilityState }) {
  const focused = accessibilityState?.selected;

  const handlePress = () => {
    if (Platform.OS === "ios") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onPress?.();
  };

  return (
    <Pressable onPress={handlePress} hitSlop={{ top: 24, bottom: 4, left: 12, right: 12 }} android_ripple={{ color: "transparent" }} style={styles.aiTabContainer}>
      {({ pressed }) => (
        <>
          {/* Elevated Gradient Circle with Click & Active Glow */}
          <View style={[styles.aiCircleWrapper, focused && styles.aiCircleWrapperActive, pressed && styles.aiCircleWrapperPressed]}>
            <LinearGradient
              colors={focused ? ["#E4667B", "#5B2A56"] : ["#CE5776", "#501B46"]}
              start={{ x: 0.35, y: 0 }}
              end={{ x: 0.65, y: 1 }}
              style={[styles.aiCircle, focused && styles.aiCircleActive, pressed && styles.aiCirclePressed]}
            >
              <Ionicons name="sparkles" size={24} color="#FFFFFF" />
            </LinearGradient>
          </View>

          {/* Tab Label */}
          <Text style={[styles.tabLabel, { color: focused ? colors.primary : colors.muted }, focused && styles.tabLabelFocused]}>AI Style</Text>
        </>
      )}
    </Pressable>
  );
}

const TAB_CONTENT_HEIGHT = 62;

export function TabNavigator() {
  const insets = useSafeAreaInsets();
  const isIosFaceId = insets.bottom > 0;
  const bottomPadding = isIosFaceId ? insets.bottom : 0;
  const barHeight = TAB_CONTENT_HEIGHT + bottomPadding;

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: styles.tabLabel,
        tabBarItemStyle: {
          justifyContent: "flex-end",
          paddingBottom: 5,
        },
        tabBarStyle: [
          styles.tabBar,
          {
            height: barHeight,
            paddingBottom: bottomPadding,
          },
        ],
        // Removes the big gray box / border shadow ripple when tapping
        tabBarButton: (props) => (
          <Pressable
            {...props}
            onPress={(e) => {
              if (Platform.OS === "ios") {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }
              props.onPress?.(e);
            }}
            android_ripple={{ color: "transparent" }}
            style={({ pressed }) => [props.style, pressed && { opacity: 0.75 }]}
          />
        ),
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: "Home",
          tabBarIcon: icon("home", "home-outline"),
        }}
      />
      <Tab.Screen
        name="Discover"
        component={DiscoverScreen}
        options={{
          tabBarLabel: "Discover",
          tabBarIcon: icon("compass", "compass-outline"),
        }}
      />
      <Tab.Screen
        name="AI"
        component={AIStyleScreen}
        options={{
          tabBarButton: (props) => <AiTabButton {...props} />,
        }}
      />
      <Tab.Screen
        name="Bookings"
        component={BookingsScreen}
        options={{
          tabBarLabel: "Bookings",
          tabBarIcon: icon("calendar", "calendar-outline"),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: "Profile",
          tabBarIcon: icon("person", "person-outline"),
        }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: "#FFFFFF",
    borderTopColor: colors.line,
    borderTopWidth: 1,
    paddingTop: 4,
    elevation: 8,
    shadowColor: "#241220",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    overflow: "visible", // Allows the AI button to extend above the top border
  },
  tabLabel: {
    ...fonts.bodyBold,
    fontSize: 11,
    lineHeight: 16,
    height: 16,
    overflow: "visible",
    textAlign: "center",
    ...Platform.select({
      android: {
        includeFontPadding: false,
      },
    }),
  },
  tabLabelFocused: {
    color: colors.primary,
  },
  // AI Button container
  aiTabContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 5,
    overflow: "visible",
  },
  aiCircleWrapper: {
    position: "absolute",
    bottom: 26, // Guarantees a clean 5px gap above the label on all screen heights
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
  },
  aiCircleWrapperActive: {
    transform: [{ scale: 1.05 }],
  },
  aiCircleWrapperPressed: {
    transform: [{ scale: 0.94 }],
  },
  // Normal state
  aiCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#CE5776",
    shadowOpacity: 0.35,
    shadowRadius: 10, // Normal glow spread
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  // 🌟 When AI Tab is Selected (Bigger, brighter ambient glow on the actual element)
  aiCircleActive: {
    shadowColor: "#E4667B",
    shadowOpacity: 0.75, // Stronger glow
    shadowRadius: 18, // Glow spreads further (18px)
    elevation: 12,
  },
  // 👆 When Tapped/Clicked
  aiCirclePressed: {
    shadowOpacity: 0.95, // Instant bright flash
    shadowRadius: 22, // Spreads out wide on click
    elevation: 14,
  },
});
