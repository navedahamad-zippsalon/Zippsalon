import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import OwnerTabBar from "../components/owner/OwnerTabBar";
import OwnerHomeScreen from "../screens/owner/home/OwnerHomeScreen";
import OwnerEarningsScreen from "../screens/owner/earnings/OwnerEarningsScreen";
import ComingSoonScreen from "../screens/owner/ComingSoonScreen";

const Tab = createBottomTabNavigator();

// The list of Owner tabs, in the order they appear in the bottom bar.
// Team, NewBooking and Clients are not built yet, so they show a "coming soon" page.
export default function OwnerTabNavigator() {
  return (
    <Tab.Navigator
      initialRouteName="Home"
      // Use our own dark floating bar instead of the default one.
      tabBar={(props) => <OwnerTabBar {...props} />}
      // Each screen draws its own header, so hide the default one.
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home" component={OwnerHomeScreen} />
      <Tab.Screen name="Team" component={ComingSoonScreen} />
      <Tab.Screen name="NewBooking" component={ComingSoonScreen} />
      <Tab.Screen name="Clients" component={ComingSoonScreen} />
      <Tab.Screen name="Earnings" component={OwnerEarningsScreen} />
    </Tab.Navigator>
  );
}
