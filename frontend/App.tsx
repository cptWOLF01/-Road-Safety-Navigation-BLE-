import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  NativeModules,
  PermissionsAndroid as P,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet as S,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

type Peer = {
  id: string;
  lat: number;
  lon: number;
  age: number;
  signal: number;
  distance?: number;
};
type Session = {
  active: boolean;
  sharing?: boolean;
  broadcast?: boolean;
  accuracy?: number;
  peers?: Peer[];
  error?: string;
};
const radio = NativeModules.ForegroundServiceModule;
const green = '#41ed76',
  ink = '#000000',
  fog = '#bcbcbc',
  white = '#ffffff';
const tabs = ['Monitor', 'Nearby', 'Settings'];
export function meters(n?: number) {
  if (n == null) return '—';
  return n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m';
}
function Panel({ title, body }: { title: string; body: string }) {
  return (
    <View style={s.card}>
      <Text style={[s.title, title === 'Session notice' && s.warning]}>
        {title}
      </Text>
      <Text style={s.body}>{body}</Text>
    </View>
  );
}
function Dashboard() {
  const [tab, page] = useState(0),
    [share, setShare] = useState(false),
    [busy, lock] = useState(false);
  const [session, update] = useState<Session>({ active: false });
  const [problem, warn] = useState('');
  const { active, accuracy, broadcast, sharing } = session;
  const peers = [...(session.peers || [])].sort((a, b) => b.signal - a.signal);
  useEffect(() => {
    if (!radio) return;
    let mounted = true;
    const refresh = async () => {
      try {
        const data = await radio.snapshot();
        if (mounted) update(data);
      } catch {
        if (mounted)
          warn('Session unavailable. Use the notification to stop sharing.');
      }
    };
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);
  async function toggle() {
    lock(true);
    warn('');
    try {
      if (active) {
        await radio.stopService();
        setShare(false);
        return;
      }
      const p = P.PERMISSIONS;
      const required = [
        p.ACCESS_COARSE_LOCATION,
        p.ACCESS_FINE_LOCATION,
        ...(Number(Platform.Version) >= 31
          ? [
              p.BLUETOOTH_SCAN,
              p.BLUETOOTH_CONNECT,
              ...(share ? [p.BLUETOOTH_ADVERTISE] : []),
            ]
          : []),
      ];
      const grants = await P.requestMultiple(required);
      if (required.some(key => grants[key] !== P.RESULTS.GRANTED)) {
        warn('Allow precise location and nearby devices in app settings.');
        return;
      }
      if (
        Number(Platform.Version) >= 33 &&
        (await P.request(p.POST_NOTIFICATIONS)) !== P.RESULTS.GRANTED
      ) {
        warn('Enable notifications for the background Stop control.');
        return;
      }
      await radio.startService(share);
    } catch {
      warn('Could not change session. Check permissions and Bluetooth.');
    } finally {
      lock(false);
    }
  }
  const mode = active
    ? sharing
      ? broadcast
        ? 'Broadcasting'
        : accuracy == null
        ? 'Waiting for GPS'
        : 'Updating signal'
      : 'Scanning nearby'
    : 'Ready to scan';
  const options = (
    <View style={[s.card, s.row]}>
      <View style={s.flex}>
        <Text style={s.title}>Share my location</Text>
        <Text style={s.body}>
          {active
            ? 'Stop to change this setting.'
            : 'Nearby receivers can read your precise GPS coordinates.'}
        </Text>
      </View>
      <Switch
        accessibilityLabel="Share my location"
        trackColor={{ true: green, false: '#555555' }}
        disabled={active || busy}
        value={active ? !!sharing : share}
        onValueChange={setShare}
      />
    </View>
  );
  const devices = peers.length ? (
    peers.map((p, i) => (
      <Pressable
        key={p.id}
        accessibilityRole="button"
        style={[s.card, s.row]}
        onPress={() =>
          Alert.alert(
            'Signal ' + (i + 1),
            p.lat.toFixed(5) +
              ', ' +
              p.lon.toFixed(5) +
              '\nUnverified location. Opening Maps shares these coordinates with your map provider.',
            [
              { text: 'Cancel' },
              {
                text: 'Open Maps',
                onPress: () =>
                  Linking.openURL(
                    'geo:' + p.lat + ',' + p.lon + '?q=' + p.lat + ',' + p.lon,
                  ).catch(() => Alert.alert('No map app found')),
              },
            ],
          )
        }
      >
        <View>
          <Text style={s.title}>Signal {i + 1}</Text>
          <Text style={s.body}>
            {p.signal} dBm · {p.age}s ago
          </Text>
        </View>
        <Text style={s.value}>{meters(p.distance)} ›</Text>
      </Pressable>
    ))
  ) : (
    <Panel
      title={active ? 'Listening for signals' : 'No active scan'}
      body={
        active
          ? 'Compatible NavSafe broadcasts will appear here.'
          : 'Start a session on Monitor to discover nearby phones.'
      }
    />
  );
  return (
    <SafeAreaView style={s.screen}>
      <StatusBar barStyle="light-content" backgroundColor={ink} />
      <View style={[s.row, s.header]}>
        <Text style={s.brand}>
          Nav<Text style={s.accent}>Safe</Text>
        </Text>
        <Text style={[s.badge, !active && s.idle]}>
          {active ? '●  LIVE' : '○  STANDBY'}
        </Text>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        {!radio || problem || session.error ? (
          <Panel
            title="Session notice"
            body={
              !radio
                ? 'BLE sessions require the NavSafe Android build.'
                : problem || session.error || ''
            }
          />
        ) : null}
        {tab === 0 ? (
          <>
            <View style={s.radar} accessible accessibilityLabel={mode}>
              {[222, 172, 122, 72].map(size => (
                <View
                  key={size}
                  style={[
                    s.circle,
                    { width: size, height: size, borderRadius: size / 2 },
                  ]}
                />
              ))}
              {Array.from({ length: 36 }, (_, i) => (
                <View
                  key={i}
                  style={[
                    s.tick,
                    {
                      transform: [
                        { rotate: i * 10 + 'deg' },
                        { translateY: 108 },
                      ],
                      backgroundColor: i % 9 === 0 ? green : '#717171',
                    },
                  ]}
                />
              ))}
              <View style={[s.core, !active && s.idleCore]}>
                <View style={s.arrow} />
              </View>
            </View>
            <Text style={s.heading}>{mode}</Text>
            <Text style={s.center}>
              {active
                ? sharing
                  ? 'Public BLE sharing enabled'
                  : 'Scan only  ·  Location stays on this phone'
                : share
                ? 'Public sharing selected'
                : 'Scan only  ·  Sharing off'}
            </Text>
            <View style={[s.row, s.stats]}>
              {[
                ['Nearby', peers.length],
                ['GPS accuracy', meters(accuracy)],
                ['Broadcast', broadcast ? 'On' : 'Off'],
              ].map(([label, n]) => (
                <View key={label} style={s.stat}>
                  <Text style={[s.value, (!active || n === 'Off') && s.idle]}>
                    {n}
                  </Text>
                  <Text style={s.body}>{label}</Text>
                </View>
              ))}
            </View>
            {options}
            <Pressable
              accessibilityRole="button"
              disabled={busy || !radio}
              style={[s.button, active && s.stop]}
              onPress={() => {
                if (!active && share)
                  Alert.alert(
                    'Broadcast precise location?',
                    'Anyone nearby can receive and record your location, even with the screen locked. Sharing continues until stopped.',
                    [
                      { text: 'Cancel' },
                      { text: 'Start sharing', onPress: toggle },
                    ],
                  );
                else toggle();
              }}
            >
              <Text style={s.action}>
                {busy
                  ? 'Please wait…'
                  : active
                  ? 'Stop session'
                  : share
                  ? 'Start sharing'
                  : 'Start scan'}
              </Text>
            </Pressable>
            <Text style={s.center}>
              Uses GPS and Bluetooth in the background.
            </Text>
          </>
        ) : tab === 1 ? (
          <>
            <Text style={s.big}>Nearby signals</Text>
            <Text style={s.body}>
              Strongest first · Estimated GPS distance. Tap a signal for
              coordinates. Signals expire after 20 seconds.
            </Text>
            {devices}
          </>
        ) : (
          <>
            <Text style={s.big}>Settings</Text>
            {options}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                Linking.openSettings().catch(() =>
                  Alert.alert('Open Android settings manually.'),
                )
              }
            >
              <Panel
                title="App permissions    ↗"
                body="Manage location, nearby devices and notifications."
              />
            </Pressable>
            <Panel
              title="Privacy"
              body="NavSafe keeps signals in memory during a session. Public broadcasts are unencrypted. Stop from Monitor or the Android notification."
            />
            <Panel
              title="Signal limits"
              body="GPS can drift and BLE signals can be missed or imitated. An empty scan does not mean the area is safe. NavSafe does not contact emergency services."
            />
          </>
        )}
      </ScrollView>
      <View style={[s.row, s.nav]}>
        {tabs.map((name, i) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === i }}
            key={name}
            style={s.stat}
            onPress={() => page(i)}
          >
            <Text style={[s.tab, tab === i && s.accent]}>
              {name}
              {i === 1 && peers.length ? ' · ' + peers.length : ''}
            </Text>
            <View style={[s.line, tab === i && s.selected]} />
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Dashboard />
    </SafeAreaProvider>
  );
}
const s = S.create({
  screen: { flex: 1, backgroundColor: ink },
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  header: { paddingHorizontal: 22, paddingVertical: 14 },
  brand: { fontWeight: '900', fontSize: 26, letterSpacing: -1, color: white },
  accent: { color: green },
  idle: { color: white },
  idleCore: { backgroundColor: white },
  warning: { color: '#ff6060' },
  badge: {
    fontSize: 11,
    color: green,
    fontWeight: '700',
    letterSpacing: 1.4,
    padding: 9,
    borderRadius: 18,
    backgroundColor: '#171717',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 13,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  radar: { height: 228, alignItems: 'center', justifyContent: 'center' },
  circle: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: '#414141',
    backgroundColor: '#ffffff06',
  },
  tick: { position: 'absolute', width: 2, height: 6 },
  core: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: green,
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrow: {
    borderBottomWidth: 31,
    borderBottomColor: ink,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    transform: [{ rotate: '30deg' }, { translateY: -3 }],
  },
  heading: {
    textAlign: 'center',
    fontSize: 29,
    fontWeight: '800',
    color: white,
    letterSpacing: -1,
  },
  big: { fontSize: 30, color: white, fontWeight: '800', marginTop: 18 },
  center: { textAlign: 'center', fontSize: 14, color: fog },
  stats: { paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center' },
  value: { fontWeight: '700', fontSize: 20, color: green },
  card: {
    padding: 18,
    borderWidth: 1,
    borderColor: '#303030',
    borderRadius: 20,
    backgroundColor: '#131313',
  },
  title: { color: white, fontWeight: '700', fontSize: 17 },
  body: { marginTop: 5, fontSize: 14, color: fog, lineHeight: 20 },
  button: { padding: 18, backgroundColor: green, borderRadius: 18 },
  stop: { backgroundColor: '#ff4949' },
  action: { textAlign: 'center', fontWeight: '800', fontSize: 17, color: ink },
  nav: { borderTopWidth: 1, borderColor: '#292929', paddingTop: 6 },
  tab: { color: fog, fontWeight: '700', paddingVertical: 14 },
  line: { height: 3, width: 34, borderRadius: 4 },
  selected: { backgroundColor: green },
});
