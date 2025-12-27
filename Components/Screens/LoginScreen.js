import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  Image,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  StatusBar,
  ScrollView,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useNavigation } from '@react-navigation/native';
import DeviceInfo from 'react-native-device-info';

const LOGIN_API = 'http://122.169.40.118:8002/api/agent/supervisor/login';

const { width, height } = Dimensions.get('window');
const scale = size => (width / 375) * size;
const verticalScale = size => (height / 812) * size;
const moderateScale = (size, factor = 0.5) =>
  size + (scale(size) - size) * factor;

const LoginScreen = () => {
  const navigation = useNavigation();

  const [supervisorCode, setSupervisorCode] = useState('');
  const [loading, setLoading] = useState(false);

  
  const handleLogin = async () => {
    if (!supervisorCode.trim()) {
      Alert.alert('Error', 'Please enter Supervisor Code');
      return;
    }

    try {
      setLoading(true);

      const deviceId = await DeviceInfo.getUniqueId();
      console.log('📱 DEVICE ID:', deviceId);

      const payload = { supervisorCode: String(supervisorCode) };
      console.log('📤 LOGIN REQUEST:', payload);

      const res = await axios.post(LOGIN_API, payload, {
        headers: { 'Content-Type': 'application/json' },
      });

      console.log('📥 RAW API RESPONSE:', res.data);

      if (!res.data?.success) {
        Alert.alert(
          'Login Failed',
          res.data?.message || 'Invalid Supervisor Code'
        );
        return;
      }

      const { token, data } = res.data;

      /* =========================
         💾 SAVE TO ASYNC STORAGE
      ========================== */
      await AsyncStorage.multiSet([
        ['JWT_TOKEN', token], // 🔑 JWT STORED HERE (KEY FIX)
        ['SUPERVISOR_CODE', String(data.SupervisorCode || supervisorCode)],
        ['SALES_ROUTE_CODE', String(data.SalesRouteCode || '')],
        ['HAS_PIN', String(data.hasPin || false)],
        ['USER_NAME', String(data.SupervisorName || '')],
        ['DEVICE_ID', deviceId],
        ['IS_LOGGED_IN', 'true'],
      ]);

      /* =========================
         🔍 VERIFY STORAGE (DEBUG)
      ========================== */
      const storedJwt = await AsyncStorage.getItem('JWT_TOKEN');
      console.log('✅ STORED JWT:', storedJwt);

      /* =========================
         ➡️ NAVIGATION
      ========================== */
      navigation.reset({
        index: 0,
        routes: [{ name: 'CreatePin' }],
      });

    } catch (error) {
      console.log(
        '❌ LOGIN ERROR:',
        error?.response?.data || error.message
      );
      Alert.alert(
        'Server Error',
        error?.response?.data?.message || 'Unable to login'
      );
    } finally {
      setLoading(false);
    }
  };

  /* =========================
     🖥 UI (UNCHANGED)
  ========================== */
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar backgroundColor="#fff" barStyle="dark-content" />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContainer}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Image
            source={require('../Images/headerimage.jpg')}
            style={styles.headerImage}
            resizeMode="cover"
          />

          <View style={styles.innerContainer}>
            <Image
              source={require('../Images/logoto.png')}
              style={styles.logo}
              resizeMode="contain"
            />

            <Text style={styles.label}>Supervisor Code</Text>

            <TextInput
              placeholder="Enter supervisor code"
              value={supervisorCode}
              onChangeText={setSupervisorCode}
              style={styles.input}
              keyboardType="numeric"
              placeholderTextColor="#999"
            />

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              style={styles.submitBtn}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitText}>Submit</Text>
              )}
            </TouchableOpacity>
          </View>

          <Image
            source={require('../Images/footerimage.png')}
            style={styles.footerImage}
            resizeMode="cover"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default LoginScreen;

/* =========================
   🎨 STYLES (UNCHANGED)
========================= */
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff' },
  scrollContainer: { flexGrow: 1, justifyContent: 'space-between' },
  headerImage: { width: '100%', height: verticalScale(180) },
  innerContainer: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: width * 0.08,
    marginTop: verticalScale(20),
  },
  logo: {
    width: width * 0.35,
    height: width * 0.35,
    marginBottom: verticalScale(20),
  },
  label: {
    alignSelf: 'flex-start',
    fontSize: moderateScale(17),
    fontWeight: '600',
    color: '#000',
    marginBottom: verticalScale(8),
  },
  input: {
    width: '100%',
    height: verticalScale(50),
    borderWidth: 1.5,
    borderColor: '#056BF1',
    borderRadius: 8,
    paddingHorizontal: scale(15),
    fontSize: moderateScale(18),
    color: '#000',
    backgroundColor: '#F8F9FF',
    marginBottom: verticalScale(20),
  },
  submitBtn: {
    width: '100%',
    backgroundColor: '#056BF1',
    height: verticalScale(48),
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },
  submitText: {
    color: '#fff',
    fontSize: moderateScale(18),
    fontWeight: '700',
  },
  footerImage: {
    width: '100%',
    height: verticalScale(150),
    marginTop: verticalScale(30),
  },
});
