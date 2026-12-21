import { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { Platform } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Linking from "expo-linking";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ToastProvider } from "./src/components/Toast";
import { colors } from "./src/theme/colors";
import { LoginScreen } from "./src/screens/auth/LoginScreen";
import { SignUpScreen } from "./src/screens/auth/SignUpScreen";
import { OtpScreen } from "./src/screens/auth/OtpScreen";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ProfileSetupScreen } from "./src/screens/auth/ProfileSetupScreen";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { AuthProvider, useAuth } from "./src/hooks/useAuth";
import { setLogoutHandler } from "./src/api/client";
import {
  navRef,
  routeFromPush,
  flushPendingPushRoute,
  saveReferralLink,
  openPendingReferral,
} from "./src/navigation/ref";

SplashScreen.preventAutoHideAsync();
const queryClient = new QueryClient();
const navTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg || "#241220" },
};

const Stack = createNativeStackNavigator();

function NavigationRoot() {
  const { isAuthenticated, loading, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [linkChecked, setLinkChecked] = useState(false);

  useEffect(() => {
    // Cleanly log out if any request returns 401
    setLogoutHandler(signOut);
  }, [signOut]);

  useEffect(() => {
    if (isAuthenticated && !loading) {
      flushPendingPushRoute();
    }
  }, [isAuthenticated, loading]);

  // After logout, throw away cached data so the next person never sees it.
  useEffect(() => {
    if (!isAuthenticated && !loading) {
      queryClient.clear();
    }
  }, [isAuthenticated, loading, queryClient]);

  // Referral link that opened the app. Read once at startup.
  useEffect(() => {
    Linking.getInitialURL()
      .then(saveReferralLink)
      .finally(() => setLinkChecked(true));
  }, []);

  // Referral link tapped while the app is already open.
  useEffect(() => {
    const sub = Linking.addEventListener("url", (event) => {
      saveReferralLink(event.url);
      if (isAuthenticated) openPendingReferral();
    });
    return () => sub.remove();
  }, [isAuthenticated]);

  // Open the referral screen once the user is logged in and the link was read.
  useEffect(() => {
    if (isAuthenticated && !loading && linkChecked) {
      openPendingReferral();
    }
  }, [isAuthenticated, loading, linkChecked]);

  // Wait for initial session restore before rendering screens
  if (loading) return null;

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bgShell || "#241220" },
        animation: Platform.OS === "web" ? "none" : "fade_from_bottom",
      }}
    >
      {isAuthenticated ? (
        <Stack.Screen name="Main" component={RootNavigator} />
      ) : (
        <>
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="SignUp" component={SignUpScreen} />
          <Stack.Screen name="Otp" component={OtpScreen} />
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function App() {
  // Load the icon fonts before the first screen so icons never flash blank.
  const [iconsLoaded, iconsError] = useFonts({
    ...Ionicons.font,
    ...MaterialCommunityIcons.font,
  });
  const iconsReady = iconsLoaded || iconsError;

  useEffect(() => {
    if (iconsReady) SplashScreen.hideAsync();
  }, [iconsReady]);

  useEffect(() => {
    if (Platform.OS === "web") return;

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      routeFromPush(response?.notification?.request?.content?.data);
    });

    // Handle app opened from a closed state by tapping a push notification
    Notifications.getLastNotificationResponseAsync().then((response) => {
      const data = response?.notification?.request?.content?.data;
      if (data) {
        setTimeout(() => routeFromPush(data), 500);
      }
    });

    return () => sub.remove();
  }, []);

  if (!iconsReady) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ToastProvider>
            <NavigationContainer
              ref={navRef}
              onReady={flushPendingPushRoute}
              theme={navTheme}
            >
              <NavigationRoot />
            </NavigationContainer>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
