import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Image,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Dimensions,
  Alert,
  ScrollView,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useNavigation } from '@react-navigation/native';

import { BASE_URL } from '@env';
const { width, height } = Dimensions.get('window');
const scale = size => (width / 375) * size;
const verticalScale = size => (height / 812) * size;
const moderateScale = (size, factor = 0.5) =>
  size + (scale(size) - size) * factor;

const CreatePinScreen = () => {
  const navigation = useNavigation();

  const [supervisorCode, setSupervisorCode] = useState(null);
  const [deviceId, setDeviceId] = useState(null);
  const [jwtToken, setJwtToken] = useState(null);

  const [pin, setPin] = useState(['', '', '', '']);
  const [confirmPin, setConfirmPin] = useState(['', '', '', '']);

  const pinRefs = useRef([]);
  const confirmPinRefs = useRef([]);

  /* =========================
     📥 LOAD ASYNC STORAGE
  ========================== */
  useEffect(() => {
    const loadData = async () => {
      const supCode = await AsyncStorage.getItem('SUPERVISOR_CODE');
      const devId = await AsyncStorage.getItem('DEVICE_ID');
      const token = await AsyncStorage.getItem('JWT_TOKEN');

      console.log('📥 Loaded:', {
        SUPERVISOR_CODE: supCode,
        DEVICE_ID: devId,
        JWT: token,
      });

      setSupervisorCode(supCode);
      setDeviceId(devId);
      setJwtToken(token);
    };

    loadData();
  }, []);

  /* =========================
     🔐 CREATE PIN API
  ========================== */
  const handleSubmit = async () => {
    if (!supervisorCode || !deviceId) {
      Alert.alert('Error', 'Supervisor or Device data missing');
      return;
    }

    if (!jwtToken) {
      Alert.alert('Auth Error', 'JWT missing. Please login again.');
      return;
    }

    if (pin.includes('') || confirmPin.includes('')) {
      Alert.alert('Error', 'Enter all 4 digits');
      return;
    }

    if (pin.join('') !== confirmPin.join('')) {
      Alert.alert('Error', 'PINs do not match');
      return;
    }

    const payload = {
      SupervisorCode: Number(supervisorCode),  

      DeviceId: deviceId,
      pin: pin.join(''),
    };

    console.log('📤 CREATE PIN REQUEST:', payload);
    console.log('🔐 AUTH HEADER:', `Bearer ${jwtToken}`);

    try {
      const response = await axios.post(
        `${BASE_URL}/api/user/supervisor/create`,
        payload,
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwtToken}`,
          },
        }
      );

      console.log('📥 CREATE PIN RESPONSE:', response.data);

      if (!response.data?.success) {
        Alert.alert(
          'Error',
          response.data?.message || 'Failed to create PIN'
        );
        return;
      }

      /* Optional: backend may send refreshed token */
      if (response.data.token) {
        await AsyncStorage.setItem('JWT_TOKEN', response.data.token);
        console.log('🔁 JWT UPDATED');
      }

      await AsyncStorage.multiSet([
        ['HAS_PIN', 'true'],
        ['IS_LOGGED_IN', 'true'],
      ]);

      Alert.alert('Success', 'PIN Created Successfully', [
        {
          text: 'OK',
          onPress: () =>
            navigation.reset({
              index: 0,
              routes: [{ name: 'Dashboard' }],
            }),
        },
      ]);
    } catch (err) {
      console.log(
        '❌ CREATE PIN ERROR:',
        err?.response?.data || err.message
      );
      Alert.alert(
        'Server Error',
        err?.response?.data?.message || 'Unable to create PIN'
      );
    }
  };

  /* =========================
     🔢 PIN INPUT UI
  ========================== */
  const renderPinInputs = (values, setValues, refs) => (
    <View style={styles.pinRow}>
      {values.map((digit, index) => (
        <TextInput
          key={index}
          ref={r => (refs.current[index] = r)}
          style={styles.pinInput}
          maxLength={1}
          keyboardType="number-pad"
          value={digit ? '●' : ''}
          onChangeText={text => {
            if (!/^\d?$/.test(text)) return;

            const updated = [...values];
            updated[index] = text;
            setValues(updated);

            if (text && index < values.length - 1) {
              refs.current[index + 1]?.focus();
            }
          }}
        />
      ))}
    </View>
  );

  /* =========================
     🖥 UI
  ========================== */
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar backgroundColor="#fff" barStyle="dark-content" />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scrollContainer}>
          <Image
            source={require('../Images/headerimage.jpg')}
            style={styles.headerImage}
            resizeMode="cover"
          />

          <Image
            source={require('../Images/logoto.png')}
            style={styles.logo}
            resizeMode="contain"
          />

          <Text style={styles.title}>Create Your PIN</Text>

          <View style={styles.pinContainer}>
            <Text style={styles.label}>Enter PIN</Text>
            {renderPinInputs(pin, setPin, pinRefs)}

            <Text style={styles.label}>Confirm PIN</Text>
            {renderPinInputs(confirmPin, setConfirmPin, confirmPinRefs)}
          </View>

          <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
            <Text style={styles.submitText}>Submit</Text>
          </TouchableOpacity>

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

export default CreatePinScreen;

/* =========================
   🎨 STYLES
========================= */
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scrollContainer: { alignItems: 'center', paddingBottom: verticalScale(40) },
  headerImage: { width: '100%', height: verticalScale(140) },
  logo: {
    width: scale(160),
    height: verticalScale(110),
    marginBottom: verticalScale(20),
  },
  title: { fontSize: moderateScale(24), fontWeight: 'bold', marginBottom: 20 },
  pinContainer: { width: '100%', paddingHorizontal: width * 0.15 },
  label: { fontSize: moderateScale(16), fontWeight: '600', marginVertical: 10 },
  pinRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  pinInput: {
    width: scale(50),
    height: scale(50),
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    backgroundColor: '#fff',
    textAlign: 'center',
    fontSize: moderateScale(22),
    elevation: 3,
  },
  submitButton: {
    backgroundColor: '#6A5ACD',
    paddingVertical: verticalScale(12),
    borderRadius: 10,
    marginTop: 25,
    paddingHorizontal: scale(100),
  },
  submitText: {
    color: '#fff',
    fontSize: moderateScale(18),
    fontWeight: 'bold',
  },
  footerImage: { width: '100%', height: verticalScale(140), marginTop: 30 },
});
