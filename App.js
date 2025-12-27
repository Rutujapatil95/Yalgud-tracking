import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { enableScreens } from 'react-native-screens';
import { View, ActivityIndicator } from 'react-native';

import LoginScreen from './Components/Screens/LoginScreen';
import PinScreen from './Components/Screens/PinScreen';
import DashboardScreen from './Components/Screens/DashboardScreen';
import CreatePinScreen from './Components/Screens/CreatePinScreen';

enableScreens(true);

const Stack = createNativeStackNavigator();

export default function App() {
  const [initialRoute, setInitialRoute] = useState(null);

  useEffect(() => {
    const init = async () => {
      const token = await AsyncStorage.getItem('JWT_TOKEN');
      const hasPin = await AsyncStorage.getItem('HAS_PIN');

      console.log('🔑 APP START:', { token, hasPin });

      if (!token) {
        // 🔓 First time / logged out
        setInitialRoute('Login');
      } else if (hasPin === 'true') {
        // 🔐 PIN already created → ALWAYS ask PIN
        setInitialRoute('Pin');
      } else {
        // 🆕 Logged in but PIN not created
        setInitialRoute('CreatePin');
      }
    };

    init();
  }, []);

  // ⏳ Prevent flicker
  if (!initialRoute) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="CreatePin" component={CreatePinScreen} />
        <Stack.Screen name="Pin" component={PinScreen} />
        <Stack.Screen name="Dashboard" component={DashboardScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
