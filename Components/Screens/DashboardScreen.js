import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  StatusBar,
  Image,
  TouchableOpacity,
  Dimensions,
  PermissionsAndroid,
  Platform,
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import Geolocation from '@react-native-community/geolocation';
import { BASE_URL } from '@env';

const GPS_INTERVAL = 8000;
const MIN_SPEED_MOVE = 5;
const MIN_DIST_MOVE = 15;
const STOP_SPEED = 2;
const STOP_DIST = 10;
const STOP_TIME = 2 * 60 * 1000;
const MIN_ANGLE = 8;
const TURN_THRESHOLD = 30;

const { width } = Dimensions.get('window');
const wp = p => (width * p) / 100;
const scale = s => (width / 375) * s;

const toRad = d => (d * Math.PI) / 180;
const toDeg = r => (r * 180) / Math.PI;

const distanceMeters = (a, b) => {
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(x));
};

const bearing = (a, b) => {
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) *
      Math.cos(toRad(b.lat)) *
      Math.cos(toRad(b.lng - a.lng));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
};

const bearingDiff = (a, b) => {
  let d = Math.abs(a - b);
  if (d > 180) d = 360 - d;
  return d;
};

export default function TrackingDashboardScreen() {
  const watchIdRef = useRef(null);
  const pointsRef = useRef([]);
  const lastBearingRef = useRef(null);
  const cumulativeAngleRef = useRef(0);
  const stopStartRef = useRef(null);

  const [tripState, setTripState] = useState('IDLE');
  const [status, setStatus] = useState('Idle');
  const [history, setHistory] = useState([]);
  const [activeTab, setActiveTab] = useState('SENDER');

  const [salesRouteCode, setSalesRouteCode] = useState(null);
  const [supervisorCode, setSupervisorCode] = useState(null);
  const [jwtToken, setJwtToken] = useState(null);
  const [currentLocation, setCurrentLocation] = useState(null);

  useEffect(() => {
    (async () => {
      setSalesRouteCode(Number(await AsyncStorage.getItem('SALES_ROUTE_CODE')));
      setSupervisorCode(Number(await AsyncStorage.getItem('SUPERVISOR_CODE')));
      setJwtToken(await AsyncStorage.getItem('JWT_TOKEN'));
    })();
  }, []);

  const requestPermission = async () => {
    if (Platform.OS === 'android') {
      const g = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      return g === PermissionsAndroid.RESULTS.GRANTED;
    }
    return true;
  };

  const sendEvent = async payload => {
    await fetch(`${BASE_URL}/api/tracking/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwtToken}`,
      },
      body: JSON.stringify(payload),
    });
    setHistory(h => [payload, ...h]);
  };

  const resetTripState = () => {
    pointsRef.current = [];
    lastBearingRef.current = null;
    cumulativeAngleRef.current = 0;
    stopStartRef.current = null;
    setCurrentLocation(null);
  };

  const startTrip = async () => {
    if (tripState !== 'IDLE') return;

    const ok = await requestPermission();
    if (!ok) return;

    resetTripState();
    setTripState('STARTED');
    setStatus('Trip started');

    Geolocation.getCurrentPosition(
      async pos => {
        const point = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };

        setCurrentLocation(point);

        await sendEvent({
          SalesRouteCode: salesRouteCode,
          SupervisorCode: supervisorCode,
          TripDate: new Date().toISOString().split('T')[0],
          EventType: 'START',
          Location: point,
          EventTime: Math.floor(Date.now() / 1000),
        });

        setTripState('MOVING');
      },
      err => console.log('Start GPS error', err),
      { enableHighAccuracy: true, timeout: 15000 },
    );

    // 🔁 START CONTINUOUS TRACKING
    watchIdRef.current = Geolocation.watchPosition(
      handleLocation,
      e => console.log('GPS error', e),
      { enableHighAccuracy: true, interval: GPS_INTERVAL },
    );
  };

  const endTrip = async () => {
    if (tripState === 'IDLE') return;

    if (watchIdRef.current) {
      Geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    if (currentLocation) {
      await sendEvent({
        SalesRouteCode: salesRouteCode,
        SupervisorCode: supervisorCode,
        TripDate: new Date().toISOString().split('T')[0],
        EventType: 'END',
        Location: currentLocation,
        EventTime: Math.floor(Date.now() / 1000),
      });
    }

    resetTripState();
    setTripState('IDLE');
    setStatus('Trip ended');
  };

  const handleLocation = async pos => {
    const { latitude, longitude, speed } = pos.coords;
    const point = {
      lat: latitude,
      lng: longitude,
      ts: Date.now(),
      speed: (speed || 0) * 3.6,
    };

    setCurrentLocation(point);

    const prev = pointsRef.current.at(-1);
    if (!prev) {
      pointsRef.current.push(point);
      return;
    }

    const dist = distanceMeters(prev, point);
    if (point.speed < MIN_SPEED_MOVE || dist < MIN_DIST_MOVE) return;

    const b = bearing(prev, point);
    if (lastBearingRef.current !== null) {
      const delta = bearingDiff(lastBearingRef.current, b);
      if (delta >= MIN_ANGLE) cumulativeAngleRef.current += delta;

      if (cumulativeAngleRef.current >= TURN_THRESHOLD) {
        await sendEvent({
          SalesRouteCode: salesRouteCode,
          SupervisorCode: supervisorCode,
          TripDate: new Date().toISOString().split('T')[0],
          EventType: 'TURN',
          Location: point,
          EventTime: Math.floor(Date.now() / 1000),
          TurnAngle: Math.round(cumulativeAngleRef.current),
        });
        cumulativeAngleRef.current = 0;
      }
    }

    lastBearingRef.current = b;
    pointsRef.current.push(point);
  };

  /* =======================
     UI
  ======================= */
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#2563eb" />

      <View style={styles.header}>
        <Image source={require('../Images/logoto.png')} style={styles.logo} />
        <Text style={styles.headerTitle}>Yalgud</Text>
      </View>

      <View style={styles.tabs}>
        {['SENDER', 'HISTORY'].map(tab => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={styles.tabText}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {activeTab === 'SENDER' && (
        <View style={styles.liveCard}>
          <Text style={styles.statusText}>{status}</Text>
          {currentLocation && (
            <Text style={styles.coords}>
              {currentLocation.lat.toFixed(5)} ,{' '}
              {currentLocation.lng.toFixed(5)}
            </Text>
          )}
        </View>
      )}

      {activeTab === 'HISTORY' && (
        <FlatList
          data={history}
          keyExtractor={(_, i) => i.toString()}
          contentContainerStyle={{ padding: wp(4) }}
          renderItem={({ item }) => (
            <View style={styles.historyItem}>
              <Text style={styles.eventType}>{item.EventType}</Text>
              <Text style={styles.coords}>
                📍 {item.Location.lat.toFixed(5)} ,{' '}
                {item.Location.lng.toFixed(5)}
              </Text>
            </View>
          )}
        />
      )}

      {/* STATIC START / STOP BAR */}
      <View style={styles.staticBar}>
        <TouchableOpacity
          style={[styles.staticBtn, tripState !== 'IDLE' && styles.disabledBtn]}
          disabled={tripState !== 'IDLE'}
          onPress={startTrip}
        >
          <Text style={styles.staticBtnText}>▶ START</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.staticBtn,
            styles.stopBtn,
            tripState === 'IDLE' && styles.disabledBtn,
          ]}
          disabled={tripState === 'IDLE'}
          onPress={endTrip}
        >
          <Text style={styles.staticBtnText}>■ STOP</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/* =======================
   STYLES
======================= */
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    paddingBottom: wp(20),
  },

  header: {
    backgroundColor: '#2563eb',
    paddingTop: wp(12),
    paddingBottom: wp(4),
    alignItems: 'center',
  },

  logo: { width: wp(10), height: wp(10), marginBottom: wp(2) },
  headerTitle: { color: '#fff', fontSize: scale(18), fontWeight: '800' },

  tabs: {
    flexDirection: 'row',
    margin: wp(3),
    backgroundColor: '#e5e7eb',
    borderRadius: 14,
  },

  tab: { flex: 1, paddingVertical: wp(2.5), alignItems: 'center' },
  activeTab: { backgroundColor: '#2563eb', borderRadius: 14 },
  tabText: { fontSize: scale(13), fontWeight: '600', color: '#fff' },

  liveCard: {
    margin: wp(3),
    padding: wp(4),
    backgroundColor: 'rgba(37,99,235,0.15)',
    borderRadius: 18,
  },

  statusText: { fontSize: scale(14), fontWeight: '700' },
  coords: { marginTop: wp(2), fontSize: scale(12) },

  historyItem: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: wp(4),
    marginBottom: wp(3),
  },

  eventType: { fontWeight: '800', color: '#2563eb' },

  staticBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: wp(4),
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },

  staticBtn: {
    flex: 1,
    marginHorizontal: wp(1),
    paddingVertical: wp(3.5),
    borderRadius: 16,
    backgroundColor: '#16a34a',
    alignItems: 'center',
  },

  stopBtn: { backgroundColor: '#dc2626' },
  disabledBtn: { backgroundColor: '#9ca3af' },

  staticBtnText: {
    color: '#fff',
    fontSize: scale(15),
    fontWeight: '800',
    letterSpacing: 1,
  },
});





// import React, { useEffect, useRef, useState } from 'react';
// import {
//   View,
//   Text,
//   StyleSheet,
//   FlatList,
//   StatusBar,
//   Image,
//   TouchableOpacity,
//   Dimensions,
//   PermissionsAndroid,
//   Platform,
// } from 'react-native';

// import AsyncStorage from '@react-native-async-storage/async-storage';
// import Geolocation from '@react-native-community/geolocation';
// import { WebView } from 'react-native-webview';
// import io from 'socket.io-client';
// import { BASE_URL } from '@env';

// /* =======================
//    CONSTANTS
// ======================= */
// const GPS_INTERVAL = 8000;
// const { width } = Dimensions.get('window');
// const wp = p => (width * p) / 100;
// const scale = s => (width / 375) * s;

// /* =======================
//    COMPONENT
// ======================= */
// export default function DashboardScreen() {
//   /* 🔒 REFS */
//   const watchIdRef = useRef(null);
//   const mapRef = useRef(null);
//   const socketRef = useRef(null);
//   const lastLocationRef = useRef(null);

//   /* 🔒 STATE */
//   const [tripState, setTripState] = useState('IDLE');
//   const [status, setStatus] = useState('Idle');
//   const [history, setHistory] = useState([]);
//   const [activeTab, setActiveTab] = useState('SENDER');

//   const [salesRouteCode, setSalesRouteCode] = useState(null);
//   const [supervisorCode, setSupervisorCode] = useState(null);
//   const [jwtToken, setJwtToken] = useState(null);
//   const [currentLocation, setCurrentLocation] = useState(null);

//   /* =======================
//      LOAD STORAGE
//   ======================= */
//   useEffect(() => {
//     (async () => {
//       setSalesRouteCode(Number(await AsyncStorage.getItem('SALES_ROUTE_CODE')));
//       setSupervisorCode(Number(await AsyncStorage.getItem('SUPERVISOR_CODE')));
//       setJwtToken(await AsyncStorage.getItem('JWT_TOKEN'));
//     })();
//   }, []);

//   /* =======================
//      SOCKET.IO
//   ======================= */
//   useEffect(() => {
//     if (!jwtToken) return;

//     socketRef.current = io(BASE_URL, {
//       transports: ['websocket'],
//       auth: { token: jwtToken },
//     });

//     return () => {
//       socketRef.current?.disconnect();
//       socketRef.current = null;
//     };
//   }, [jwtToken]);

//   /* =======================
//      PERMISSION
//   ======================= */
//   const requestPermission = async () => {
//     if (Platform.OS === 'android') {
//       const g = await PermissionsAndroid.request(
//         PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
//       );
//       return g === PermissionsAndroid.RESULTS.GRANTED;
//     }
//     return true;
//   };

//   /* =======================
//      SEND EVENT (REST)
//   ======================= */
//   const sendEvent = async payload => {
//     try {
//       await fetch(`${BASE_URL}/api/tracking/event`, {
//         method: 'POST',
//         headers: {
//           'Content-Type': 'application/json',
//           Authorization: `Bearer ${jwtToken}`,
//         },
//         body: JSON.stringify(payload),
//       });

//       setHistory(h => [payload, ...h]);
//     } catch (e) {
//       console.log('❌ sendEvent error:', e.message);
//     }
//   };

//   /* =======================
//      START TRIP (UPDATED)
//   ======================= */
//   const startTrip = async () => {
//     if (tripState !== 'IDLE') return;
//     if (!(await requestPermission())) return;

//     setTripState('MOVING');
//     setStatus('Trip started');

//     // 📍 GET FIRST LOCATION FOR START EVENT
//     Geolocation.getCurrentPosition(
//       async pos => {
//         const point = {
//           lat: pos.coords.latitude,
//           lng: pos.coords.longitude,
//         };

//         lastLocationRef.current = point;
//         setCurrentLocation(point);

       
//         await sendEvent({
//           SalesRouteCode: salesRouteCode,
//           SupervisorCode: supervisorCode,
//           TripDate: new Date().toISOString().split('T')[0],
//           EventType: 'START',
//           Location: point,
//           EventTime: Math.floor(Date.now() / 1000),
//         });
//         console.log('▶ Trip started at', point);
//         console.log('📍 Start Point:', point);

        
//         mapRef.current?.injectJavaScript(`
//           if (window.marker && window.addPoint) {
//             marker.setLatLng([${point.lat}, ${point.lng}]);
//             addPoint(${point.lat}, ${point.lng});
//             map.panTo([${point.lat}, ${point.lng}]);
//           }
//           true;
//         `);
//       },
//       err => console.log('Start GPS error', err),
//       { enableHighAccuracy: true, timeout: 15000 },
//     );

//     // 🔁 CONTINUOUS TRACKING (UNCHANGED)
//     watchIdRef.current = Geolocation.watchPosition(
//       handleLocation,
//       e => console.log('GPS error', e),
//       { enableHighAccuracy: true, interval: GPS_INTERVAL },
//     );
//   };

//   /* =======================
//      END TRIP (UNCHANGED)
//   ======================= */
//   const endTrip = () => {
//     if (watchIdRef.current) {
//       Geolocation.clearWatch(watchIdRef.current);
//       watchIdRef.current = null;
//     }

//     const stopPoint = lastLocationRef.current;

//     if (stopPoint) {
//       socketRef.current?.emit('trip-stop', {
//         SalesRouteCode: salesRouteCode,
//         SupervisorCode: supervisorCode,
//         Location: stopPoint,
//         EventType: 'STOP',
//         EventTime: Math.floor(Date.now() / 1000),
//       });
//     }

//     setTripState('IDLE');
//     setStatus('Trip ended');
//   };

//   /* =======================
//      LOCATION HANDLER
//   ======================= */
//   const handleLocation = pos => {
//     const point = {
//       lat: pos.coords.latitude,
//       lng: pos.coords.longitude,
//       ts: Date.now(),
//     };

//     lastLocationRef.current = point;
//     setCurrentLocation(point);

//     socketRef.current?.emit('live-location', {
//       SalesRouteCode: salesRouteCode,
//       SupervisorCode: supervisorCode,
//       Location: point,
//     });

//     mapRef.current?.injectJavaScript(`
//       if (window.marker && window.addPoint) {
//         marker.setLatLng([${point.lat}, ${point.lng}]);
//         addPoint(${point.lat}, ${point.lng});
//         map.panTo([${point.lat}, ${point.lng}]);
//       }
//       true;
//     `);
//   };

//   /* =======================
//      MAP HTML
//   ======================= */
//   const mapHTML = `
// <!DOCTYPE html>
// <html>
// <head>
// <meta name="viewport" content="width=device-width, initial-scale=1.0">
// <link rel="stylesheet" href="https://unpkg.com/leaflet/dist/leaflet.css"/>
// <style>html, body, #map { height:100%; margin:0; padding:0; }</style>
// </head>
// <body>
// <div id="map"></div>
// <script src="https://unpkg.com/leaflet/dist/leaflet.js"></script>
// <script>
//   var map = L.map('map').setView([20.5937, 78.9629], 15);
//   L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
//   window.marker = L.marker([20.5937, 78.9629]).addTo(map);
//   window.routeLine = L.polyline([], { color:'#2563eb', weight:5 }).addTo(map);
//   window.addPoint = function(lat, lng) {
//     routeLine.addLatLng([lat, lng]);
//   };
// </script>
// </body>
// </html>
// `;

//   /* =======================
//      UI (UNCHANGED)
//   ======================= */
//   return (
//     <View style={styles.container}>
//       <StatusBar barStyle="light-content" backgroundColor="#2563eb" />

//       <View style={styles.header}>
//         <Image source={require('../Images/logoto.png')} style={styles.logo} />
//         <Text style={styles.headerTitle}>Yalgud</Text>
//       </View>

//       <View style={styles.tabs}>
//         {['SENDER', 'HISTORY'].map(tab => (
//           <TouchableOpacity
//             key={tab}
//             style={[styles.tab, activeTab === tab && styles.activeTab]}
//             onPress={() => setActiveTab(tab)}
//           >
//             <Text style={styles.tabText}>{tab}</Text>
//           </TouchableOpacity>
//         ))}
//       </View>

//       {activeTab === 'SENDER' && (
//         <View style={styles.tripMsg}>
//           <Text style={styles.statusText}>{status}</Text>
//           {currentLocation && (
//             <Text style={styles.coords}>
//               {currentLocation.lat.toFixed(5)} ,{' '}
//               {currentLocation.lng.toFixed(5)}
//             </Text>
//           )}
//         </View>
//       )}

//       {activeTab === 'SENDER' && (
//         <View style={styles.mapFill}>
//           <WebView ref={mapRef} source={{ html: mapHTML }} />
//         </View>
//       )}

//       {activeTab === 'HISTORY' && (
//         <FlatList
//           data={history}
//           keyExtractor={(_, i) => i.toString()}
//           contentContainerStyle={{ padding: wp(4) }}
//           renderItem={({ item }) => (
//             <View style={styles.historyItem}>
//               <Text style={styles.eventType}>{item.EventType}</Text>
//             </View>
//           )}
//         />
//       )}

//       <View style={styles.staticBar}>
//         <TouchableOpacity
//           style={[styles.staticBtn, tripState !== 'IDLE' && styles.disabledBtn]}
//           disabled={tripState !== 'IDLE'}
//           onPress={startTrip}
//         >
//           <Text style={styles.staticBtnText}>▶ START</Text>
//         </TouchableOpacity>

//         <TouchableOpacity
//           style={[
//             styles.staticBtn,
//             styles.stopBtn,
//             tripState === 'IDLE' && styles.disabledBtn,
//           ]}
//           disabled={tripState === 'IDLE'}
//           onPress={endTrip}
//         >
//           <Text style={styles.staticBtnText}>■ STOP</Text>
//         </TouchableOpacity>
//       </View>
//     </View>
//   );
// }

// /* =======================
//    STYLES
// ======================= */
// const styles = StyleSheet.create({
//   container: { flex: 1, backgroundColor: '#f1f5f9' },
//   header: {
//     backgroundColor: '#2563eb',
//     paddingTop: wp(12),
//     paddingBottom: wp(4),
//     alignItems: 'center',
//   },
//   logo: { width: wp(10), height: wp(10), marginBottom: wp(2) },
//   headerTitle: { color: '#fff', fontSize: scale(18), fontWeight: '800' },

//   tabs: {
//     flexDirection: 'row',
//     margin: wp(3),
//     backgroundColor: '#e5e7eb',
//     borderRadius: 14,
//   },
//   tab: { flex: 1, paddingVertical: wp(2.5), alignItems: 'center' },
//   activeTab: { backgroundColor: '#2563eb', borderRadius: 14 },
//   tabText: { color: '#fff', fontWeight: '600' },

//   tripMsg: {
//     marginHorizontal: wp(3),
//     padding: wp(3),
//     backgroundColor: 'rgba(37,99,235,0.15)',
//     borderRadius: 16,
//   },
//   statusText: { fontWeight: '700' },
//   coords: { fontSize: scale(12), marginTop: wp(1) },

//   mapFill: {
//     flex: 1,
//     margin: wp(3),
//     borderRadius: 18,
//     overflow: 'hidden',
//   },

//   historyItem: {
//     backgroundColor: '#fff',
//     padding: wp(4),
//     borderRadius: 14,
//     marginBottom: wp(3),
//   },
//   eventType: { fontWeight: '800', color: '#2563eb' },

//   staticBar: {
//     flexDirection: 'row',
//     padding: wp(4),
//     backgroundColor: '#fff',
//   },
//   staticBtn: {
//     flex: 1,
//     marginHorizontal: wp(1),
//     paddingVertical: wp(3.5),
//     borderRadius: 16,
//     backgroundColor: '#16a34a',
//     alignItems: 'center',
//   },
//   stopBtn: { backgroundColor: '#dc2626' },
//   disabledBtn: { backgroundColor: '#9ca3af' },
//   staticBtnText: { color: '#fff', fontWeight: '800' },
// });
