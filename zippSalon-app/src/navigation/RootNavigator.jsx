import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { TabNavigator } from "./TabNavigator";
import { SearchScreen } from "../screens/search/SearchScreen";
import { SalonScreen } from "../screens/salon/SalonScreen";
import { BookingScreen } from "../screens/booking/BookingScreen";
import { BookingDetailScreen } from "../screens/booking/BookingDetailScreen";
import { NotificationsScreen } from "../screens/notifications/NotificationsScreen";
import { OffersScreen } from "../screens/offers/OffersScreen";
import { WalletScreen } from "../screens/wallet/WalletScreen";
import { ReferralScreen } from "../screens/referral/ReferralScreen";
import { SavedAddressesScreen } from "../screens/profile/SavedAddressesScreen";
import { AddressFormScreen } from "../screens/profile/AddressFormScreen";
import { FavoriteSalonsScreen } from "../screens/profile/FavoriteSalonsScreen";
import { MyReviewsScreen } from "../screens/reviews/MyReviewsScreen";
import { EditProfileScreen } from "../screens/profile/EditProfileScreen";

const Stack = createNativeStackNavigator();

export function RootNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false, animation: "slide_from_right" }}
    >
      <Stack.Screen name="Tabs" component={TabNavigator} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="Search" component={SearchScreen} />
      <Stack.Screen name="Salon" component={SalonScreen} />
      <Stack.Screen name="Booking" component={BookingScreen} />
      <Stack.Screen name="BookingDetail" component={BookingDetailScreen} />
      <Stack.Screen name="Offers" component={OffersScreen} />
      <Stack.Screen name="Wallet" component={WalletScreen} />
      <Stack.Screen name="Referral" component={ReferralScreen} />
      <Stack.Screen name="SavedAddresses" component={SavedAddressesScreen} />
      <Stack.Screen name="AddressForm" component={AddressFormScreen} />
      <Stack.Screen name="FavoriteSalons" component={FavoriteSalonsScreen} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} />
      <Stack.Screen name="MyReviews" component={MyReviewsScreen} />
    </Stack.Navigator>
  );
}
