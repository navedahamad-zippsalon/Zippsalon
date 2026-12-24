import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/hooks/useAuth';
import LoginScreen from './src/screens/auth/LoginScreen';
import StaffTabNavigator from './src/navigation/StaffTabNavigator';
import OwnerTabNavigator from './src/navigation/OwnerTabNavigator';

function AppContent() {
  const { user, activeRole } = useAuth();

  if (user !== null && activeRole === 'STAFF') {
    return <StaffTabNavigator />;
  }

  // The login screen calls the owner "OWNER" (the backend role is VENDOR).
  if (user !== null && activeRole === 'OWNER') {
    return <OwnerTabNavigator />;
  }

  return <LoginScreen />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer>
          <StatusBar style="dark" />
          <AppContent />
        </NavigationContainer>
      </AuthProvider>
    </SafeAreaProvider>
  );
}