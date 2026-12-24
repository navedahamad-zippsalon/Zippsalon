import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import AppIcon from "../components/AppIcon";
import StaffHomeScreen from "../screens/staff/home/StaffHomeScreen";
import StaffScheduleScreen from "../screens/staff/schedule/StaffScheduleScreen";
import StaffEarningsScreen from "../screens/staff/earnings/StaffEarningsScreen";
import StaffPortfolioScreen from "../screens/staff/portfolio/StaffPortfolioScreen";
import StaffProfileScreen from "../screens/staff/profile/StaffProfileScreen";

const Tab = createBottomTabNavigator();

// Register staff screens and configure their shared bottom bar.
export default function StaffTabNavigator() {
  return (
    <Tab.Navigator
      initialRouteName="Home"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarShowIcon: true,
        tabBarActiveTintColor: "#5B3DF5",
        tabBarInactiveTintColor: "#747483",
        tabBarIcon: ({ color, size }) => <AppIcon name={route.name} color={color} size={size} />,
        tabBarStyle: {
          backgroundColor: "#FFFFFF",
          borderTopColor: "#E8E8F0",
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
      })}
    >
      <Tab.Screen name="Home" component={StaffHomeScreen} />
      <Tab.Screen name="Schedule" component={StaffScheduleScreen} />
      <Tab.Screen name="Earnings" component={StaffEarningsScreen} />
      <Tab.Screen name="Portfolio" component={StaffPortfolioScreen} />
      <Tab.Screen name="Profile" component={StaffProfileScreen} />
    </Tab.Navigator>
  );
}
