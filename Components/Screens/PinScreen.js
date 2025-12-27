import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  StyleSheet,
  SafeAreaView,
  Animated,
  Dimensions,
  ImageBackground,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

import { BASE_URL } from '@env';
const VERIFY_PIN_API = `${BASE_URL}/api/user/supervisor/verify`;

const DELETE_PIN_API = `${BASE_URL}/api/user/supervisor/delete-pin`;

const { width, height } = Dimensions.get('window');
const rW = p => (width * p) / 100;
const rH = p => (height * p) / 100;
const rF = s => s * (width / 375);
const BOX = rW(16);

export default function PinScreen({ navigation }) {
  const [pin, setPin] = useState(['', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [supervisorCode, setSupervisorCode] = useState(null);
  const [deviceId, setDeviceId] = useState(null);
  const [jwtToken, setJwtToken] = useState(null);

  const inputRefs = useRef([]);

  const animatedScales = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    const loadData = async () => {
      const sup = await AsyncStorage.getItem('SUPERVISOR_CODE');
      const dev = await AsyncStorage.getItem('DEVICE_ID');
      const token = await AsyncStorage.getItem('JWT_TOKEN');
      const hasPin = await AsyncStorage.getItem('HAS_PIN');

      console.log('📥 PIN STORAGE:', { sup, dev, token, hasPin });

      if (hasPin !== 'true') {
        navigation.replace('CreatePin');
        return;
      }

      if (!sup || !dev || !token) {
        Alert.alert('Session expired', 'Please login again');
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });
        return;
      }

      setSupervisorCode(Number(sup));
      setDeviceId(dev);
      setJwtToken(token);
    };

    loadData();
  }, [navigation]);

  const handleChange = (text, index) => {
    if (text && !/^\d$/.test(text)) return;

    const updated = [...pin];
    updated[index] = text;
    setPin(updated);

    Animated.timing(animatedScales[index], {
      toValue: text ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();

    if (text && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = ({ nativeEvent }, index) => {
    if (nativeEvent.key === 'Backspace') {
      if (pin[index]) {
        const updated = [...pin];
        updated[index] = '';
        setPin(updated);
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
        const updated = [...pin];
        updated[index - 1] = '';
        setPin(updated);
      }
    }
  };

  const handleVerifyPin = async () => {
    if (pin.includes('')) {
      Alert.alert('Error', 'Enter all 4 digits');
      return;
    }

    try {
      setLoading(true);

      const payload = {
        SupervisorCode: supervisorCode,
        DeviceId: deviceId,
        pin: pin.join(''),
      };

      console.log('📤 VERIFY PIN:', payload);

      const res = await axios.post(VERIFY_PIN_API, payload, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwtToken}`,
        },
      });

      console.log('📥 VERIFY RESPONSE:', res.data);

      if (!res.data?.success) {
        Alert.alert('Invalid PIN', res.data?.message || 'Wrong PIN');
        return;
      }

      navigation.reset({
        index: 0,
        routes: [{ name: 'Dashboard' }],
      });
    } catch (e) {
      console.log('❌ VERIFY ERROR:', e?.response?.data || e.message);
      Alert.alert('Server Error', 'Unable to verify PIN');
    } finally {
      setLoading(false);
      setPin(['', '', '', '']);
      animatedScales.forEach(v => v.setValue(0));
      inputRefs.current[0]?.focus();
    }
  };

  const handleForgotPin = () => {
    Alert.alert('Forgot PIN?', 'Do you want to create a new one ?.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: deletePin },
    ]);
  };

  const deletePin = async () => {
    try {
      setDeleteLoading(true);

      const payload = {
        SupervisorCode: supervisorCode,
        DeviceId: deviceId,
      };

      console.log('🗑️ DELETE PIN:', payload);

      const res = await axios.post(DELETE_PIN_API, payload, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwtToken}`,
        },
      });

      console.log('📥 DELETE RESPONSE:', res.data);

      if (!res.data?.success) {
        Alert.alert('Error', res.data?.message || 'Delete failed');
        return;
      }

      await AsyncStorage.setItem('HAS_PIN', 'false');

      navigation.reset({
        index: 0,
        routes: [{ name: 'CreatePin' }],
      });
    } catch (e) {
      console.log('❌ DELETE ERROR:', e?.response?.data || e.message);
      Alert.alert('Server Error', 'Unable to delete PIN');
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <ImageBackground
      source={require('../Images/bgimage.jpg')}
      style={styles.bg}
      resizeMode="cover"
    >
      <SafeAreaView style={styles.container}>
        <Text style={styles.title}>Enter PIN</Text>

        <View style={styles.pinRow}>
          {pin.map((d, i) => (
            <View key={i} style={styles.inputWrapper}>
              <Animated.View
                style={[
                  styles.circleBackground,
                  {
                    transform: [{ scale: animatedScales[i] }],
                    opacity: animatedScales[i],
                  },
                ]}
              />
              <TextInput
                ref={r => (inputRefs.current[i] = r)}
                style={styles.pinInput}
                keyboardType="number-pad"
                maxLength={1}
                secureTextEntry
                value={d}
                onChangeText={t => handleChange(t, i)}
                onKeyPress={e => handleKeyPress(e, i)}
                autoFocus={i === 0}
              />
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={styles.loginButton}
          onPress={handleVerifyPin}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.loginText}>Continue</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleForgotPin}
          disabled={deleteLoading}
          style={{ marginTop: rH(3) }}
        >
          {deleteLoading ? (
            <ActivityIndicator />
          ) : (
            <Text style={styles.forgotText}>Forgot PIN?</Text>
          )}
        </TouchableOpacity>
      </SafeAreaView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, width, height },
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: rW(5),
  },
  title: {
    fontSize: rF(28),
    fontWeight: 'bold',
    marginBottom: rH(5),
    color: '#000',
  },
  pinRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: rW(70),
    marginBottom: rH(5),
  },
  inputWrapper: {
    width: BOX,
    height: BOX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleBackground: {
    position: 'absolute',
    width: BOX,
    height: BOX,
    backgroundColor: '#fff',
    borderRadius: 20,
    opacity: 0.3,
  },
  pinInput: {
    width: BOX * 0.9,
    height: BOX * 0.9,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderColor: '#000',
    borderWidth: 2,
    color: '#000',
    fontSize: rF(30),
    textAlign: 'center',
  },
  loginButton: {
    backgroundColor: '#007bff',
    paddingVertical: rH(1.6),
    paddingHorizontal: rW(20),
    borderRadius: 10,
  },
  loginText: {
    color: '#fff',
    fontSize: rF(17),
    fontWeight: 'bold',
  },
  forgotText: {
    color: '#1d4ed8',
    fontSize: rF(14),
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
