import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  MapPin,
  Mic,
  ShieldAlert,
  Heart,
  Settings,
  Navigation,
  Radio,
  Play,
  Square,
  Send,
  LogOut,
  Compass,
  AlertTriangle,
  UserRound,
} from 'lucide-react';

import {
  request,
  getToken,
  setToken,
  clearToken,
} from './services/api';

import LocationMap from './LocationMap';
import { buildSosMessage, openSmsComposer } from './utils/sosSms';
import { connectNAVIS, type SensorData } from './services/navisBLE';

interface User {
  id: number;
  name: string;
  email: string;
  role: string;
}

interface Loc {
  latitude: number;
  longitude: number;
  accuracy: number;
  mode: string;
  timestamp: string;
  source: string;
}

interface Destination {
  name: string;
  display_name: string;
  latitude: number;
  longitude: number;
  type: string;
  category: string;
}

interface NavigationRoute {
  distance_m: number;
  distance_km: number;
  duration_s: number;
  duration_min: number;
  geometry: [number, number][];
  steps: {
    instruction: string;
    distance_m: number;
    duration_s: number;
    road_name: string;
    maneuver_type: string;
    modifier: string;
  }[];
  provider?: string;
  notice?: string;
}

const pages = [
  'Overview',
  'Live Location',
  'Voice Assistant',
  'Safe Zones',
  'Emergency',
  'Device',
];

export default function App() {
  const [token, setT] = useState(getToken());
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState('Overview');
  const [loc, setLoc] = useState<Loc | null>(null);
  const [demo, setDemo] = useState(false);

  const [emergencyContact, setEmergencyContact] = useState(
    () => localStorage.getItem('navis_emergency_contact') || ''
  );
  const [sosSmsMessage, setSosSmsMessage] = useState('');

  // NAVIGATION STATE
  const [destinationQuery, setDestinationQuery] = useState('');
  const [destinationResults, setDestinationResults] = useState<Destination[]>([]);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [navigationSearchBusy, setNavigationSearchBusy] = useState(false);
const [destinationVoiceActive, setDestinationVoiceActive] = useState(false);
// HEY NAVIS WAKE WORD
const [wakeEnabled, setWakeEnabled] = useState(false);
const wakeEnabledRef = useRef(false);
const wakeRecognitionRef = useRef<any>(null);
const wakeTriggeredRef = useRef(false);

// START HEY NAVIS LISTENER
function startWakeWordListening() {
  const Speech: any =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;

  if (!Speech) {
    setError('Wake-word listening requires Chrome or Edge.');
    return;
  }

  wakeEnabledRef.current = true;
  setWakeEnabled(true);
  wakeTriggeredRef.current = false;

 
const recognition = new Speech();

recognition.lang =
  language === 'hi' ? 'hi-IN' :
  language === 'bn' ? 'bn-IN' : 'en-IN';

recognition.continuous = false;
recognition.interimResults = true;
recognition.maxAlternatives = 1;

setError('Starting microphone...');

recognition.onstart = () => {
  setError('Microphone active. Please speak now.');
};

recognition.onresult = (e: any) => {
  const transcript = Array.from(e.results)
    .map((result: any) => result[0].transcript)
    .join(' ')
    .trim();

  if (transcript) {
    setMsg(transcript);
    setError('Speech detected successfully!');
  }
};

recognition.onerror = (e: any) => {
  setError(`Speech recognition error: ${e.error}`);
};

recognition.onend = () => {
  setError((previous: string) =>
    previous === 'Speech detected successfully!'
      ? previous
      : 'Listening stopped. Please try again.'
  );
};

try {
  recognition.start();
} catch (e: any) {
  setError(`Could not start microphone: ${e.message}`);
  wakeEnabledRef.current = false;
  setWakeEnabled(false);
}
}

// LISTEN FOR COMMAND AFTER HEY NAVIS
function listenForNavisCommand() {
  if (!wakeEnabledRef.current) return;

  const Speech: any =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;

  const commandRecognition = new Speech();

  commandRecognition.lang =
    language === 'hi' ? 'hi-IN' :
    language === 'bn' ? 'bn-IN' : 'en-IN';

  commandRecognition.continuous = false;
  commandRecognition.interimResults = false;

  commandRecognition.onresult = (event: any) => {
    const command = event.results[0][0].transcript.trim();

    if (command) {
      void send(command);
    }
  };

  commandRecognition.onerror = (event: any) => {
    if (event.error !== 'no-speech' && event.error !== 'aborted') {
      setError(`Command recognition error: ${event.error}`);
    }
  };

  commandRecognition.onend = () => {
    if (wakeEnabledRef.current) {
      startWakeWordListening();
    }
  };

  try {
    commandRecognition.start();
  } catch {
    if (wakeEnabledRef.current) {
      startWakeWordListening();
    }
  }
}

// STOP HEY NAVIS LISTENER
function stopWakeWordListening() {
  wakeEnabledRef.current = false;
  wakeTriggeredRef.current = false;
  setWakeEnabled(false);

  if (wakeRecognitionRef.current) {
    wakeRecognitionRef.current.onend = null;
    wakeRecognitionRef.current.stop();
    wakeRecognitionRef.current = null;
  }
}

// WALKING ROUTE STATE
  const [routeData, setRouteData] = useState<NavigationRoute | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
    // VOICE DESTINATION SEARCH
  function startDestinationVoiceSearch() {
    const Speech: any =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!Speech) {
      setError(
        'Voice search is not supported in this browser. Please use Chrome or enter the destination manually.'
      );
      return;
    }

    setError('');

    try {
      const recognition = new Speech();

      recognition.lang =
        language === 'hi'
          ? 'hi-IN'
          : language === 'bn'
            ? 'bn-IN'
            : 'en-IN';

      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setDestinationVoiceActive(true);
        setError('');
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript.trim();

        if (transcript.length < 3) {
          setError('Please speak a longer destination name and try again.');
          return;
        }

        setDestinationQuery(transcript);
        setDestinationResults([]);
        setDestination(null);

        // Search directly using the recognized words.
        void searchDestinations(transcript);
      };

      recognition.onerror = (event: any) => {
        setDestinationVoiceActive(false);

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError(
            'Microphone permission denied. Allow microphone access in your browser settings.'
          );
        } else if (event.error === 'no-speech') {
          setError('No speech detected. Please try speaking again.');
        } else {
          setError(`Voice search error: ${event.error}`);
        }
      };

      recognition.onend = () => {
        setDestinationVoiceActive(false);
      };

      recognition.start();
    } catch (error: any) {
      setDestinationVoiceActive(false);
      setError(`Could not start microphone: ${error.message}`);
    }
  }

  // VOICE NAVIGATION STATE
  const [voiceNavigationActive, setVoiceNavigationActive] = useState(false);
  const voiceRunRef = useRef(false);

  // LIVE NAVIGATION DASHBOARD
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [routeProgressPercent, setRouteProgressPercent] = useState(0);
  const [navigationStatus, setNavigationStatus] = useState('Inactive');
  const [currentStepDisplay, setCurrentStepDisplay] = useState(0);

  // LIVE GPS NAVIGATION REFERENCES
  const gpsWatchIdRef = useRef<number | null>(null);
  const lastAnnouncedStepRef = useRef(-1);
  const offRouteCountRef = useRef(0);
  const currentNavigationStepRef = useRef(0);
  const routeProgressRef = useRef(0);

  const [chat, setChat] = useState<{ role: string; text: string }[]>([
    {
      role: 'assistant',
      text: 'Welcome to NAVIS. Ask for your location, directions, or device status.',
    },
  ]);

  const [msg, setMsg] = useState('');
  const [language, setLanguage] = useState<'en' | 'hi' | 'bn'>('en');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [events, setEvents] = useState<any[]>([]);

  // NAVISAFE ESP32 BLE state
  const [caneConnected, setCaneConnected] = useState(false);
  const [caneConnecting, setCaneConnecting] = useState(false);
  const [caneData, setCaneData] = useState<SensorData | null>(null);
  const caneConnectionRef = useRef<Awaited<ReturnType<typeof connectNAVIS>> | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  // CONNECT TO THE PHYSICAL NAVISAFE ESP32 USING CHROME WEB BLUETOOTH
  async function connectCane() {
    if (caneConnecting || caneConnected) return;
    setCaneConnecting(true);
    setError('');
    try {
      const connection = await connectNAVIS(
        (reading) => setCaneData(reading),
        (connected) => {
          setCaneConnected(connected);
          if (!connected) {
            caneConnectionRef.current = null;
          }
        }
      );
      caneConnectionRef.current = connection;
      setCaneConnected(true);
      setError('NAVISAFE-ESP32 connected. Live sensor data is arriving.');
    } catch (e: any) {
      setCaneConnected(false);
      setError(e?.message || 'Could not connect to NAVISAFE-ESP32.');
    } finally {
      setCaneConnecting(false);
    }
  }

  async function disconnectCane() {
    try {
      await caneConnectionRef.current?.disconnect();
    } catch (e: any) {
      setError(`BLE disconnect issue: ${e.message}`);
    }
    caneConnectionRef.current = null;
    setCaneConnected(false);
  }

  async function sendCaneCommand(command: 'PING' | 'SOS_CLEAR') {
    try {
      if (!caneConnectionRef.current) {
        throw new Error('Connect the cane first.');
      }
      await caneConnectionRef.current.writeCommand(command);
      setError(command === 'PING' ? 'PING command sent to cane.' : 'SOS_CLEAR command sent to cane.');
    } catch (e: any) {
      setError(e.message || 'Could not send command to the cane.');
    }
  }

  useEffect(() => {
    if (token) load();
  }, [token]);

  async function load() {
    try {
      const d = await request('/api/dashboard');
      setUser(d.user);
      setLoc(d.location);
      setDemo(d.simulation_mode);
      setEvents(await request('/api/emergency/history'));
      setError('');
    } catch (e: any) {
      setError(e.message);
      clearToken();
      setT(null);
    }
  }

  // DESTINATION SEARCH
  async function searchDestinations(queryOverride?: string) {
  const query = (queryOverride ?? destinationQuery).trim();

    if (query.length < 3) {
      setError('Enter at least 3 characters to search for a destination.');
      return;
    }

    setNavigationSearchBusy(true);
    setError('');
    setDestinationResults([]);

    try {
      const data = await request(
        `/api/navigation/search?q=${encodeURIComponent(query)}`
      );

      setDestinationResults(data.results || []);

      if (!data.results?.length) {
        setError('No destinations found. Try another search.');
      }
    } catch (e: any) {
      setError(`Destination search failed: ${e.message}`);
    } finally {
      setNavigationSearchBusy(false);
    }
  }

  // WALKING ROUTE
  async function getWalkingRoute() {
    if (!loc || !destination) {
      setError('Get your current GPS location and select a destination first.');
      return;
    }

    setRouteBusy(true);
    stopVoiceNavigation();
    setRouteData(null);
    setError('');

    try {
      const params = new URLSearchParams({
        origin_lat: String(loc.latitude),
        origin_lon: String(loc.longitude),
        destination_lat: String(destination.latitude),
        destination_lon: String(destination.longitude),
      });

      const data: NavigationRoute = await request(
        `/api/navigation/route?${params.toString()}`
      );

      if (!data.geometry || data.geometry.length === 0) {
        throw new Error('The routing service returned no route geometry.');
      }

      setRouteData(data);
    } catch (e: any) {
      setError(`Walking route failed: ${e.message}`);
    } finally {
      setRouteBusy(false);
    }
  }

  // AUTHENTICATION
  async function auth() {
    setBusy(true);
    setError('');

    try {
      const d = await request(
        `/api/auth/${authMode === 'login' ? 'login' : 'register'}`,
        {
          method: 'POST',
          body: JSON.stringify(
            authMode === 'login'
              ? { email, password }
              : { name, email, password, role: 'user' }
          ),
        }
      );

      setToken(d.token);
      setT(d.token);
      setUser(d.user);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // SIMULATION
  async function simStart() {
    try {
      const d = await request('/api/simulation/start', {
        method: 'POST',
      });

      setLoc(d.location);
      setDemo(true);
      setRouteData(null);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }


// GET FRESH GPS LOCATION AND READABLE PLACE
async function getCurrentPlace(): Promise<string> {
  if (!navigator.geolocation) {
    throw new Error('GPS is unavailable in this browser.');
  }

  const position = await new Promise<GeolocationPosition>(
    (resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 0,
        }
      );
    }
  );

  const lat = position.coords.latitude;
  const lon = position.coords.longitude;

  // Save the fresh GPS location
  const location = await request('/api/location/update', {
    method: 'POST',
    body: JSON.stringify({
      latitude: lat,
      longitude: lon,
      accuracy: position.coords.accuracy,
      source: 'browser',
      mode: 'real',
      speed: position.coords.speed,
    }),
  });

  setLoc(location);
  setDemo(false);
  setRouteData(null);
  setError('');

  // Convert GPS coordinates into a readable address
  const place = await request(
    `/api/location/reverse?lat=${lat}&lon=${lon}`
  );

  if (place.status !== 'success' || !place.display_name) {
    throw new Error('Your GPS location was found, but the place name could not be identified.');
  }

  return place.display_name;
}

  // ASSISTANT MESSAGE
  
async function send(command?: string) {
  const text = (command ?? msg).trim();
  if (!text) return;

  setMsg('');
  setChat((c) => [...c, { role: 'user', text }]);
  setBusy(true);

  const isLocationQuestion =
    /\b(where am i|where are we|what is my current location|tell me my current location|current location|my location)\b/i.test(text);

  try {
    if (isLocationQuestion) {
      try {
        const place = await getCurrentPlace();

        const reply =
          language === 'hi'
            ? `à¤†à¤ª à¤‡à¤¸ à¤¸à¥à¤¥à¤¾à¤¨ à¤•à¥‡ à¤ªà¤¾à¤¸ à¤¹à¥ˆà¤‚: ${place}`
            : language === 'bn'
              ? `à¦†à¦ªà¦¨à¦¿ à¦à¦‡ à¦¸à§à¦¥à¦¾à¦¨à§‡à¦° à¦•à¦¾à¦›à§‡ à¦†à¦›à§‡à¦¨: ${place}`
              : `You are near: ${place}`;

        setChat((c) => [...c, { role: 'assistant', text: reply }]);
        speak(reply);
      } catch (e: any) {
        const reply =
          e?.code === 1
            ? language === 'hi'
              ? 'à¤•à¥ƒà¤ªà¤¯à¤¾ NAVIS à¤•à¥‹ à¤¸à¥à¤¥à¤¾à¤¨ à¤•à¥€ à¤…à¤¨à¥à¤®à¤¤à¤¿ à¤¦à¥‡à¤‚à¥¤'
              : language === 'bn'
                ? 'à¦…à¦¨à§à¦—à§à¦°à¦¹ à¦•à¦°à§‡ NAVIS-à¦•à§‡ à¦…à¦¬à¦¸à§à¦¥à¦¾à¦¨à§‡à¦° à¦…à¦¨à§à¦®à¦¤à¦¿ à¦¦à¦¿à¦¨à¥¤'
                : 'Please allow NAVIS to access your location.'
            : language === 'hi'
              ? 'à¤®à¥ˆà¤‚ à¤…à¤­à¥€ à¤†à¤ªà¤•à¤¾ à¤¸à¥à¤¥à¤¾à¤¨ à¤ªà¤¤à¤¾ à¤¨à¤¹à¥€à¤‚ à¤•à¤° à¤ªà¤¾ à¤°à¤¹à¤¾ à¤¹à¥‚à¤à¥¤'
              : language === 'bn'
                ? 'à¦†à¦®à¦¿ à¦à¦–à¦¨ à¦†à¦ªà¦¨à¦¾à¦° à¦…à¦¬à¦¸à§à¦¥à¦¾à¦¨ à¦–à§à¦à¦œà§‡ à¦ªà¦¾à¦šà§à¦›à¦¿ à¦¨à¦¾à¥¤'
                : `I couldn't determine your location. ${e.message || ''}`;

        setChat((c) => [...c, { role: 'assistant', text: reply }]);
        speak(reply);
      }
    } else {
      const d = await request('/api/assistant/message', {
        method: 'POST',
        body: JSON.stringify({ message: text, language }),
      });

      setChat((c) => [
        ...c,
        { role: 'assistant', text: d.reply },
      ]);

      speak(d.reply);
    }
  } catch (e: any) {
    setChat((c) => [
      ...c,
      {
        role: 'assistant',
        text: `I couldn't reach the service: ${e.message}`,
      },
    ]);
  } finally {
    setBusy(false);
  }
}


  // START LIVE GPS VOICE NAVIGATION
  function startVoiceNavigation() {
    if (
      !routeData ||
      !routeData.steps ||
      routeData.steps.length === 0 ||
      !routeData.geometry ||
      routeData.geometry.length < 2 ||
      !destination
    ) {
      setError('A valid walking route is required.');
      return;
    }

    if (!('speechSynthesis' in window)) {
      setError('Your browser does not support voice navigation.');
      return;
    }

    if (!navigator.geolocation) {
      setError('GPS is unavailable in this browser.');
      return;
    }

    stopVoiceNavigation();

    const steps = routeData.steps;
    const geometry = routeData.geometry;

    function distanceBetween(
      lat1: number,
      lon1: number,
      lat2: number,
      lon2: number
    ) {
      const R = 6371000;
      const rad = (v: number) => (v * Math.PI) / 180;

      const dLat = rad(lat2 - lat1);
      const dLon = rad(lon2 - lon1);

      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(lat1)) *
          Math.cos(rad(lat2)) *
          Math.sin(dLon / 2) ** 2;

      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    const cumulativeDistances = [0];

    for (let i = 1; i < geometry.length; i++) {
      const d = distanceBetween(
        geometry[i - 1][0],
        geometry[i - 1][1],
        geometry[i][0],
        geometry[i][1]
      );

      cumulativeDistances.push(cumulativeDistances[i - 1] + d);
    }

    const geometryLength =
      cumulativeDistances[cumulativeDistances.length - 1];

    const stepsLength = steps.reduce(
      (total, step) => total + Math.max(0, step.distance_m),
      0
    );

    const scale =
      stepsLength > 0 ? geometryLength / stepsLength : 1;

    const stepEnds: number[] = [];
    let stepTotal = 0;

    for (const step of steps) {
      stepTotal += Math.max(0, step.distance_m) * scale;
      stepEnds.push(stepTotal);
    }

    currentNavigationStepRef.current = 0;
    lastAnnouncedStepRef.current = -1;
    offRouteCountRef.current = 0;
    routeProgressRef.current = 0;

    voiceRunRef.current = true;
    setVoiceNavigationActive(true);
    setGpsAccuracy(null);
    setRouteProgressPercent(0);
    setNavigationStatus('Checking GPS');
    setCurrentStepDisplay(0);
    setError('');

    function announce(text: string, onEnd?: () => void) {
      if (!voiceRunRef.current) return;

      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);

      utterance.lang =
        language === 'hi'
          ? 'hi-IN'
          : language === 'bn'
            ? 'bn-IN'
            : 'en-IN';

      utterance.rate = 0.9;

      utterance.onend = () => {
        if (voiceRunRef.current && onEnd) {
          onEnd();
        }
      };

      window.speechSynthesis.speak(utterance);
    }

    announce('Live GPS navigation started. Follow the planned route.');

    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        if (!voiceRunRef.current) return;

        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        const accuracy = position.coords.accuracy;

        setGpsAccuracy(accuracy);

        setLoc({
          latitude: lat,
          longitude: lon,
          accuracy,
          mode: 'real',
          timestamp: new Date().toISOString(),
          source: 'browser',
        });

        setDemo(false);

        let nearestIndex = 0;
        let nearestDistance = Infinity;

        for (let i = 0; i < geometry.length; i++) {
          const d = distanceBetween(
            lat,
            lon,
            geometry[i][0],
            geometry[i][1]
          );

          if (d < nearestDistance) {
            nearestDistance = d;
            nearestIndex = i;
          }
        }

        const progress = cumulativeDistances[nearestIndex];
        routeProgressRef.current = progress;

        setRouteProgressPercent(
          geometryLength > 0
            ? Math.min(100, Math.max(0, (progress / geometryLength) * 100))
            : 0
        );

        const offRouteThreshold = Math.max(45, accuracy * 1.5);

        if (nearestDistance > offRouteThreshold) {
          offRouteCountRef.current++;

          if (offRouteCountRef.current === 3) {
            announce(
              'You appear to be away from the planned route. Please stop somewhere safe and check your surroundings.'
            );
          }
        } else {
          offRouteCountRef.current = 0;
        }

        if (accuracy > 50) {
          setNavigationStatus('GPS uncertain');
        } else if (offRouteCountRef.current >= 3) {
          setNavigationStatus('Off route');
        } else if (offRouteCountRef.current > 0) {
          setNavigationStatus('Checking route');
        } else {
          setNavigationStatus('On route');
        }

        const destinationDistance = distanceBetween(
          lat,
          lon,
          destination.latitude,
          destination.longitude
        );

        if (
          destinationDistance <= 25 &&
          accuracy <= 40 &&
          lastAnnouncedStepRef.current !== -2
        ) {
          lastAnnouncedStepRef.current = -2;

          announce(
            'You have arrived at your destination.',
            () => stopVoiceNavigation()
          );

          return;
        }

        if (offRouteCountRef.current >= 3) return;

        const stepIndex = currentNavigationStepRef.current;
        setCurrentStepDisplay(stepIndex);

        if (stepIndex >= steps.length) return;

        const stepEnd = stepEnds[stepIndex];
        const remaining = Math.max(0, stepEnd - progress);

        if (
          remaining <= 120 &&
          lastAnnouncedStepRef.current !== stepIndex
        ) {
          lastAnnouncedStepRef.current = stepIndex;

          const distanceText =
            remaining >= 1000
              ? `${(remaining / 1000).toFixed(1)} kilometres`
              : `${Math.round(remaining)} metres`;

          announce(
            `In ${distanceText}, ${steps[stepIndex].instruction}`
          );
        }

        if (progress >= stepEnd + 5) {
          currentNavigationStepRef.current++;
          setCurrentStepDisplay(currentNavigationStepRef.current);
        }
      },
      (gpsError) => {
        if (!voiceRunRef.current) return;

        setError(`GPS tracking error: ${gpsError.message}`);
        stopVoiceNavigation();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000,
      }
    );
  }

  // STOP VOICE NAVIGATION
  function stopVoiceNavigation() {
    voiceRunRef.current = false;

    if (gpsWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    setVoiceNavigationActive(false);
  }

  // STOP GPS TRACKING WHEN APP COMPONENT UNMOUNTS
  useEffect(() => {
    return () => {
        // Close BLE cleanly when the NAVIS page is unloaded.
        void caneConnectionRef.current?.disconnect();
        caneConnectionRef.current = null;
        wakeEnabledRef.current = false;

if (wakeRecognitionRef.current) {
  wakeRecognitionRef.current.onend = null;
  wakeRecognitionRef.current.stop();
  wakeRecognitionRef.current = null;
}
      voiceRunRef.current = false;

      if (gpsWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }

      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function speak(text: string) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();

      const utter = new SpeechSynthesisUtterance(text);

      utter.lang =
        language === 'hi'
          ? 'hi-IN'
          : language === 'bn'
            ? 'bn-IN'
            : 'en-IN';

      window.speechSynthesis.speak(utter);
    }
  }

  function speakCaneDistances() {
    if (!caneConnected || !caneData) {
      speak(
        language === 'hi'
          ? 'कृपया पहले NAVIS केन कनेक्ट करें।'
          : language === 'bn'
            ? 'অনুগ্রহ করে প্রথমে NAVIS cane সংযোগ করুন।'
            : 'Please connect the NAVIS cane first.'
      );
      return;
    }

    const directions = ['Front', 'Left', 'Right'];

    const readings = directions.map((direction, index) => {
      const valid = caneData.ultrasonic_valid[index];
      const distance = caneData.ultrasonic_cm[index];

      if (
        valid &&
        typeof distance === 'number' &&
        Number.isFinite(distance) &&
        distance >= 0
      ) {
        return `${direction}: ${distance.toFixed(1)} centimeters`;
      }

      return `${direction}: no valid reading`;
    });

    const message =
      language === 'hi'
        ? `दूरी की जानकारी। ${readings.join('. ')}`
        : language === 'bn'
          ? `দূরত্বের তথ্য। ${readings.join('. ')}`
          : `Ultrasonic distance readings. ${readings.join('. ')}.`;

    speak(message);
  }


  // EMERGENCY SOS
  async function sos() {
    if (
      !confirm(
        'Create an SOS event in NAVIS and prepare an emergency SMS? You must send the SMS yourself.'
      )
    ) return;

    try {
      await request('/api/emergency/sos', {
        method: 'POST',
        body: JSON.stringify({
          confirmed: true,
          message: 'SOS triggered from NAVIS dashboard',
        }),
      });

      await load();

      const message = buildSosMessage(
        user?.name || 'NAVIS user',
        loc?.latitude,
        loc?.longitude
      );

      setSosSmsMessage(message);

      alert(
        'NAVIS emergency event created. Your SMS is ready to review and send.'
      );
    } catch (e: any) {
      setError(e.message);
    }
  }

  // OPEN SMS APPLICATION
  function openSosSms() {
    try {
      openSmsComposer(emergencyContact, sosSmsMessage);
    } catch (e: any) {
      setError(e.message);
    }
  }

  // COPY SMS MESSAGE
  async function copySosMessage() {
    if (!sosSmsMessage) return;

    try {
      await navigator.clipboard.writeText(sosSmsMessage);
      alert('Message copied. Send it to your emergency contact.');
    } catch {
      setError('Clipboard unavailable. Select and copy the message manually.');
    }
  }

  // BROWSER GPS
  async function useBrowserGps() {
    if (!navigator.geolocation) {
      setError('Browser location is unavailable.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (p) => {
        try {
          const d = await request('/api/location/update', {
            method: 'POST',
            body: JSON.stringify({
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              accuracy: p.coords.accuracy,
              source: 'browser',
              mode: 'real',
              speed: p.coords.speed,
            }),
          });

          setLoc(d);
          setDemo(false);
          setRouteData(null);
          setError('');
        } catch (e: any) {
          setError(e.message);
        }
      },
      (e) => setError(e.message),
      {
        enableHighAccuracy: true,
        timeout: 12000,
      }
    );
  }

  // AUTHENTICATION SCREEN
  if (!token || !user) {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <div className="brand">
            <div className="brand-icon">
              <Compass />
            </div>

            <div>
              <strong>NAVIS AI</strong>
              <small>INTELLIGENT MOBILITY</small>
            </div>
          </div>

          <div className="eyebrow">
            ACCESSIBLE TECHNOLOGY, HUMAN FIRST
          </div>

          <h1>
            {authMode === 'login'
              ? 'Welcome back'
              : 'Create your account'}
          </h1>

          <p className="muted">
            A navigation and safety companion prototype for inclusive mobility.
          </p>

          {authMode === 'register' && (
            <label>
              Name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </label>
          )}

          <label>
            Email
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="you@example.com"
            />
          </label>

          <label>
            Password
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder="At least 8 characters"
            />
          </label>

          {error && <div className="error">{error}</div>}

          <button
            className="primary full"
            disabled={busy}
            onClick={auth}
          >
            {busy
              ? 'Please wait...'
              : authMode === 'login'
                ? 'Sign in'
                : 'Register'}
          </button>

          <button
            className="link-btn"
            onClick={() =>
              setAuthMode(
                authMode === 'login' ? 'register' : 'login'
              )
            }
          >
            {authMode === 'login'
              ? 'New here? Create an account'
              : 'Already registered? Sign in'}
          </button>

          <p className="tiny">
            Demo mode is enabled. This application is a research prototype
            and is not a replacement for mobility aids or emergency services.
          </p>
        </div>
      </div>
    );
  }

  // MAIN APPLICATION
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Compass />
          </div>

          <div>
            <strong>NAVIS AI</strong>
            <small>INTELLIGENT MOBILITY</small>
          </div>
        </div>

        <div className="mode-pill">
          <span /> SIMULATION MODE
        </div>

        <div className="nav-label">WORKSPACE</div>

        {pages.map((p, i) => (
          <button
            key={p}
            className={`nav-item ${page === p ? 'active' : ''}`}
            onClick={() => setPage(p)}
          >
            {[
              Activity,
              MapPin,
              Mic,
              Heart,
              ShieldAlert,
              Settings,
            ].map((Icon, j) =>
              j === i ? <Icon key={j} size={18} /> : null
            )}

            <span>{p}</span>
          </button>
        ))}

        <div className="sidebar-bottom">
          <div className="user-card">
            <div className="avatar">
              <UserRound />
            </div>

            <div>
              <b>{user.name}</b>
              <small>{user.role}</small>
            </div>

            <button
              title="Log out"
              onClick={() => {
                clearToken();
                setT(null);
                setUser(null);
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <header>
          <div>
            <span className="eyebrow">
              ASSISTIVE NAVIGATION PLATFORM
            </span>

            <h1>{page}</h1>
          </div>

          <div className="header-status">
            <span className="green-dot" />
            Prototype online
            <span className="mode-tag">DEMO</span>
          </div>
        </header>

        {error && (
          <div className="error-banner">
            <AlertTriangle size={16} />
            {error}

            <button onClick={() => setError('')}>
              Ã—
            </button>
          </div>
        )}

        {/* OVERVIEW */}
        {page === 'Overview' && (
          <>
            <section className="hero">
              <div>
                <div className="eyebrow light">
                  NAVIS - SAFETY & ORIENTATION
                </div>

                <h2>
                  Move with
                  <br />
                  greater confidence.
                </h2>

                <p>
                  Voice-first assistance, location awareness and
                  caregiver-ready safety tools.
                </p>

                <button
                  className="primary"
                  onClick={() => setPage('Voice Assistant')}
                >
                  <Mic size={16} />
                  Talk to NAVIS
                </button>
              </div>

              <div className="hero-orb">
                <Compass size={74} />
                <div className="orb-ring" />
              </div>
            </section>

            <div className="stat-grid">
              <Stat
                title="Location"
                value={
                  loc
                    ? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`
                    : 'Not available'
                }
                detail={
                  loc
                    ? `Accuracy Â±${Math.round(loc.accuracy)} m`
                    : 'Start simulation or allow GPS'
                }
                icon={<MapPin />}
              />

              <Stat
                title="Cane Device"
                value={caneConnected ? 'Connected' : 'Not connected'}
                detail={caneData ? (caneData.local_alert ? 'Cane alert active' : 'Live ESP32 telemetry') : 'Connect NAVISAFE-ESP32 in Device'}
                icon={<Radio />}
              />

              <Stat
                title="Active SOS"
                value={String(
                  events.filter((e) => e.status === 'active').length
                )}
                detail="Dashboard events only"
                icon={<ShieldAlert />}
              />

              <Stat
                title="Voice Assistant"
                value="Ready"
                detail="Browser speech support varies"
                icon={<Mic />}
              />
            </div>

            <div className="content-grid">
              <div className="panel">
                <div className="panel-head">
                  <h3>Quick actions</h3>
                  <span className="muted">Prototype controls</span>
                </div>

                <div className="action-grid">
                  <button onClick={simStart}>
                    <Play />
                    Start GPS simulation
                  </button>

                  <button onClick={useBrowserGps}>
                    <MapPin />
                    Use browser GPS
                  </button>

                  <button onClick={() => setPage('Live Location')}>
                    <Navigation />
                    View map
                  </button>

                  <button onClick={() => setPage('Voice Assistant')}>
                    <Mic />
                    Voice assistant
                  </button>
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h3>Safety notice</h3>
                  <ShieldAlert />
                </div>

                <p className="notice">
                  NAVIS provides supplementary orientation. GPS does not
                  detect obstacles, traffic, stairs, or hazards. Keep using
                  your cane and established mobility practices.
                </p>
              </div>
            </div>
          </>
        )}

        {/* LIVE LOCATION */}
        {page === 'Live Location' && (
          <div className="content-grid">
            <div className="panel map-panel">
              <div className="panel-head">
                <h3>Location map</h3>

                <span className="mode-tag">
                  {loc?.mode?.toUpperCase() || 'NO FIX'}
                </span>
              </div>

              <div className="navigation-search">
                <h3>Where do you want to go?</h3>


                <div className="action-grid">
                  <input
                    type="text"
                    value={destinationQuery}
                    onChange={(e) => setDestinationQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') searchDestinations();
                    }}
                    placeholder="Enter destination or address"
                  />

                  <button
                    type="button"
                    onClick={() => searchDestinations()}
                    disabled={navigationSearchBusy}
                  >
                    <Navigation size={18} />
                    {navigationSearchBusy ? 'Searching...' : 'Search'}
                  </button>

                  <button
                    type="button"
                    onClick={startDestinationVoiceSearch}
                    disabled={destinationVoiceActive}
                    aria-pressed={destinationVoiceActive}
                    title="Speak your destination"
                  >
                    <Mic size={18} />
                    {destinationVoiceActive ? 'Listening...' : 'Speak'}
                  </button>
                </div>


                {destinationResults.length > 0 && (
                  <div className="destination-results">
                    <h4>Search results</h4>

                    {destinationResults.map((item, index) => (
                      <button
                        key={`${item.latitude}-${item.longitude}-${index}`}
                        onClick={() => {
                          setDestination(item);
                          setRouteData(null);
                          setDestinationResults([]);
                          setDestinationQuery(item.name);
                          setError('');
                        }}
                      >
                        <MapPin size={16} />

                        <span>
                          <strong>{item.name}</strong>
                          <br />
                          <small>{item.display_name}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {destination && (
                  <div className="notice">
                    Selected destination: <strong>{destination.name}</strong>

                    <div className="action-grid">
                      <button
                        onClick={getWalkingRoute}
                        disabled={!loc || routeBusy}
                      >
                        <Navigation size={18} />
                        {routeBusy ? 'Finding route...' : 'Get walking route'}
                      </button>

                      <button
                        onClick={() => {
                          setDestination(null);
                          setDestinationQuery('');
                          setDestinationResults([]);
                          setRouteData(null);
                        }}
                      >
                        Clear destination
                      </button>
                    </div>
                  </div>
                )}

                {routeData && (
                  <div className="notice">
                    <h3>Walking route ready</h3>

                    <div className="action-grid">
                      <button
                        className="primary"
                        onClick={startVoiceNavigation}
                        disabled={
                          voiceNavigationActive ||
                          !routeData.steps ||
                          routeData.steps.length === 0
                        }
                      >
                        <Play size={18} />
                        {voiceNavigationActive
                          ? 'Voice navigation active...'
                          : 'Start Voice Navigation'}
                      </button>

                      <button
                        className="secondary"
                        onClick={stopVoiceNavigation}
                        disabled={!voiceNavigationActive}
                      >
                        <Square size={18} />
                        Stop Voice
                      </button>
                    </div>

                    {voiceNavigationActive && (
                      <div className="notice">
                        <h3>Live Navigation Dashboard</h3>

                        <p>
                          <strong>GPS Accuracy:</strong>{' '}
                          {gpsAccuracy === null
                            ? 'Acquiring GPS...'
                            : `Â±${Math.round(gpsAccuracy)} metres`}
                        </p>

                        <p>
                          <strong>Route Status:</strong> {navigationStatus}
                        </p>

                        <p>
                          <strong>Route Progress:</strong>{' '}
                          {Math.round(routeProgressPercent)}%
                        </p>

                        <progress
                          value={routeProgressPercent}
                          max={100}
                          style={{ width: '100%', height: '12px' }}
                        />

                        <p>
                          <strong>Current Instruction:</strong>{' '}
                          {currentStepDisplay >= routeData.steps.length
                            ? 'Final segment'
                            : routeData.steps[currentStepDisplay]?.instruction ||
                              'Waiting for GPS...'}
                        </p>
                      </div>
                    )}

                    <p className="tiny">
                      Voice language:{' '}
                      {language === 'hi'
                        ? 'Hindi'
                        : language === 'bn'
                          ? 'Bengali'
                          : 'English'}
                    </p>

                    <p>
                      <strong>Distance:</strong>{' '}
                      {routeData.distance_m < 1000
                        ? `${Math.round(routeData.distance_m)} m`
                        : `${routeData.distance_km.toFixed(2)} km`}
                    </p>

                    <p>
                      <strong>Estimated walking time:</strong>{' '}
                      {Math.round(routeData.duration_min)} minutes
                    </p>

                    <button onClick={() => setRouteData(null)}>
                      Clear route
                    </button>

                    {routeData.steps?.length > 0 && (
                      <>
                        <h4>Route instructions</h4>

                        <ol>
                          {routeData.steps.map((step, index) => (
                            <li key={index}>
                              {step.instruction}
                              {step.distance_m > 0 &&
                                ` (${Math.round(step.distance_m)} m)`}
                            </li>
                          ))}
                        </ol>
                      </>
                    )}

                    {routeData.notice && (
                      <p className="tiny">{routeData.notice}</p>
                    )}
                  </div>
                )}
              </div>

              <LocationMap
                loc={loc}
                destination={destination}
                route={routeData?.geometry ?? null}
              />

              <div className="action-grid">
                <button onClick={simStart}>
                  <Play />
                  Simulate position
                </button>

                <button onClick={useBrowserGps}>
                  <MapPin />
                  Browser GPS
                </button>

                <button onClick={load}>
                  <Activity />
                  Refresh
                </button>
              </div>
            </div>

            <div className="panel">
              <h3>Location details</h3>

              {loc ? (
                <>
                  <Info label="Latitude" value={loc.latitude} />
                  <Info label="Longitude" value={loc.longitude} />
                  <Info label="Accuracy" value={`${loc.accuracy} m`} />
                  <Info label="Source" value={loc.source} />
                  <Info label="Mode" value={loc.mode} />
                  <Info
                    label="Updated"
                    value={
                      loc.timestamp
                        ? new Date(loc.timestamp).toLocaleString()
                        : 'Unavailable'
                    }
                  />
                </>
              ) : (
                <p className="muted">Location data unavailable.</p>
              )}

              <p className="notice">
                Location is private to your account in this prototype.
                Caregiver linking and consent workflow are planned for
                the next implementation phase.
              </p>

              {destination && (
                <>
                  <h3>Destination details</h3>
                  <Info label="Destination" value={destination.name} />
                  <Info label="Latitude" value={destination.latitude} />
                  <Info label="Longitude" value={destination.longitude} />
                </>
              )}

              {routeData && (
                <>
                  <h3>Route summary</h3>
                  <Info
                    label="Distance"
                    value={
                      routeData.distance_m < 1000
                        ? `${Math.round(routeData.distance_m)} m`
                        : `${routeData.distance_km.toFixed(2)} km`
                    }
                  />
                  <Info
                    label="Estimated time"
                    value={`${Math.round(routeData.duration_min)} minutes`}
                  />
                  <Info
                    label="Instructions"
                    value={`${routeData.steps.length} steps`}
                  />
                </>
              )}
            </div>
          </div>
        )}

        {/* VOICE ASSISTANT */}
        {page === 'Voice Assistant' && (
          <div className="voice-layout">
            <div className="panel voice-panel">
              <div className="voice-circle">
                <Mic size={40} />
              </div>

              <h2>Talk to NAVIS</h2>

              <label>
                Assistant language
                <select
                  value={language}
                  onChange={(e) =>
                    setLanguage(e.target.value as 'en' | 'hi' | 'bn')
                  }
                >
                  <option value="en">English</option>
                  <option value="hi">à¤¹à¤¿à¤¨à¥à¤¦à¥€ (Hindi)</option>
                  <option value="bn">à¦¬à¦¾à¦‚à¦²à¦¾ (Bengali)</option>
                </select>
              </label>

              <p className="muted">
                Voice recognition depends on your browser.
                Text input always remains available.
              </p>

              <button
                className="primary"
                onClick={() => {
                  const Speech: any =
                    (window as any).SpeechRecognition ||
                    (window as any).webkitSpeechRecognition;

                  if (!Speech) {
                    setError(
                      'Speech recognition is not supported in this browser. Try Chrome or use the text box.'
                    );
                    return;
                  }

                  const recognition = new Speech();

                  recognition.lang =
                    language === 'hi'
                      ? 'hi-IN'
                      : language === 'bn'
                        ? 'bn-IN'
                        : 'en-IN';

                  recognition.onresult = (e: any) => {
                    setMsg(e.results[0][0].transcript);
                  };

                  recognition.onerror = (e: any) => {
                    setError(`Speech recognition error: ${e.error}`);
                  };

                  recognition.start();
                }}
              >
                <Mic />
                Start listening
              </button>
              <button
  className="primary"
  onClick={startWakeWordListening}
  disabled={wakeEnabled}
>
  <Mic />
  {wakeEnabled ? 'Hey NAVIS is Active' : 'Enable Hey NAVIS'}
</button>

<button
  className="secondary"
  onClick={stopWakeWordListening}
  disabled={!wakeEnabled}
>
  <Square size={16} />
  Disable Hey NAVIS
</button>

              <button
                className="secondary"
                onClick={() => window.speechSynthesis.cancel()}
              >
                <Square size={16} />
                Stop speaking
              </button>

              <p className="tiny">
                Browser speech may use your browser/device speech service.
                The backend intent engine is rule-based, not a generative
                AI model.
              </p>
            </div>

            <div className="panel chat-panel">
              <div className="panel-head">
                <h3>Conversation</h3>

                <button
                  className="text-btn"
                  onClick={() =>
                    setChat([
                      {
                        role: 'assistant',
                        text: 'Conversation cleared. How can I help?',
                      },
                    ])
                  }
                >
                  Clear
                </button>
              </div>

              <div className="chat-messages">
                {chat.map((c, i) => (
                  <div className={`bubble ${c.role}`} key={i}>
                    <small>
                      {c.role === 'assistant' ? 'NAVIS' : 'YOU'}
                    </small>
                    <p>{c.text}</p>
                  </div>
                ))}
              </div>

              <div className="chat-input">
                <input
                  value={msg}
                  onChange={(e) => setMsg(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && send()}
                  placeholder="Ask NAVIS something..."
                />

                <button
                  className="primary icon-btn"
                  disabled={busy}
                  onClick={() => send()}
                >
                  <Send size={18} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SAFE ZONES */}
        {page === 'Safe Zones' && <SafeZones />}

        {/* EMERGENCY */}
        {page === 'Emergency' && (
          <div className="content-grid">
            <div className="panel emergency-panel">
              <div className="sos-icon">
                <ShieldAlert />
              </div>

              <h2>Emergency assistance</h2>

              <p>
                Creates a NAVIS emergency event and prepares an SMS
                for your emergency contact. You must confirm sending
                in your messaging application.
              </p>

              <label htmlFor="navis-emergency-contact">
                Emergency contact mobile number
              </label>

              <input
                id="navis-emergency-contact"
                type="tel"
                value={emergencyContact}
                placeholder="e.g. +919876543210"
                onChange={(e) => {
                  setEmergencyContact(e.target.value);
                  localStorage.setItem(
                    'navis_emergency_contact',
                    e.target.value
                  );
                }}
                style={{
                  width: '100%',
                  padding: '12px',
                  margin: '10px 0',
                  boxSizing: 'border-box',
                }}
              />

              <button className="danger" onClick={sos}>
                Trigger SOS event
              </button>

              {sosSmsMessage && (
                <div style={{ marginTop: '16px' }}>
                  <h3>Emergency SMS ready</h3>

                  <textarea
                    readOnly
                    value={sosSmsMessage}
                    rows={8}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '12px',
                      borderRadius: '8px',
                    }}
                  />

                  <button
                    type="button"
                    onClick={openSosSms}
                    style={{
                      margin: '8px 8px 8px 0',
                      background: '#173b52',
                      color: '#ffffff',
                      border: '1px solid #36708c',
                      borderRadius: '8px',
                      padding: '11px 18px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Open SMS app (Mobile)
                  </button>

                  <button
                    type="button"
                    onClick={copySosMessage}
                    style={{
                      margin: '8px 8px 8px 0',
                      background: '#173b52',
                      color: '#ffffff',
                      border: '1px solid #36708c',
                      borderRadius: '8px',
                      padding: '11px 18px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Copy Message (Laptop)
                  </button>

                  <p>
                    SMS is prepared, not sent. Confirm sending
                    in your messaging application.
                  </p>
                </div>
              )}
            </div>

            <div className="panel">
              <h3>Emergency history</h3>

              {events.length ? (
                events.map((e) => (
                  <div className="event" key={e.id}>
                    <div>
                      <b>Event #{e.id}</b>

                      <small>
                        {new Date(e.created_at).toLocaleString()}
                      </small>

                      <small>
                        {e.status} - dashboard only
                      </small>
                    </div>

                    {e.status === 'active' && (
                      <button
                        className="secondary small"
                        onClick={async () => {
                          try {
                            await request(
                              `/api/emergency/${e.id}/resolve`,
                              { method: 'PATCH' }
                            );

                            await load();
                          } catch (err: any) {
                            setError(err.message);
                          }
                        }}
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <p className="muted">
                  No emergency events recorded.
                </p>
              )}
            </div>
          </div>
        )}

        {/* DEVICE - LIVE ESP32 BLE MONITOR */}
        {page === 'Device' && (
          <div className="panel device-panel">
            <div className="device-art">
              <Compass size={60} />
            </div>

            <h2>NAVIS Cane Prototype</h2>

            <span className="mode-tag">
              {caneConnected ? 'BLUETOOTH CONNECTED' : 'BLUETOOTH NOT CONNECTED'}
            </span>

            <p>
              {caneConnected
                ? 'NAVISAFE-ESP32 is connected. Sensor values below update when telemetry is received.'
                : 'Connect your physical NAVISAFE-ESP32 cane using Chrome Bluetooth to view live sensor telemetry.'}
            </p>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '16px 0' }}>
              {!caneConnected ? (
                <button className="primary" onClick={connectCane} disabled={caneConnecting}>
                  <Radio size={16} />
                  {caneConnecting ? 'Connecting...' : 'Connect NAVIS Cane'}
                </button>
              ) : (
                <button className="secondary" onClick={disconnectCane}>
                  <Square size={16} /> Disconnect Cane
                </button>
              )}
              <button className="secondary" onClick={() => sendCaneCommand('PING')} disabled={!caneConnected}>
                Test connection (PING)
              </button>

              <button
                className="secondary"
                onClick={speakCaneDistances}
                disabled={!caneConnected || !caneData}
              >
                <Play size={16} />
                Speak distances
              </button>
            </div>

            <div className="stat-grid compact">
              <Stat
                title="Connectivity"
                value={caneConnected ? 'Online' : 'Offline'}
                detail={caneData ? `Device: ${caneData.device_id}` : 'NAVISAFE-ESP32'}
                icon={<Radio />}
              />
              <Stat
                title="Obstacle status"
                value={caneData ? (caneData.obstacle ? 'Detected' : 'Clear') : 'Waiting'}
                detail="Ultrasonic sensors"
                icon={<AlertTriangle />}
              />
              <Stat
                title="Water detection"
                value={caneData ? (caneData.water_detected ? 'Detected' : 'Not detected') : 'Waiting'}
                detail={caneData ? `Raw: ${caneData.water_raw}` : 'Water sensor'}
                icon={<Activity />}
              />
              <Stat
                title="Ground change"
                value={caneData ? (caneData.ground_alert ? 'Alert' : 'Normal') : 'Waiting'}
                detail={caneData && caneData.tof_ok ? `${caneData.tof_mm} mm` : 'ToF unavailable'}
                icon={<Compass />}
              />
              <Stat
                title="SOS button"
                value={caneData ? (caneData.sos ? 'PRESSED' : 'Inactive') : 'Waiting'}
                detail="Physical ESP32 button state"
                icon={<ShieldAlert />}
              />
              <Stat
                title="Local cane alert"
                value={caneData ? (caneData.local_alert ? 'ACTIVE' : 'Inactive') : 'Waiting'}
                detail="Buzzer/vibration status flag"
                icon={<AlertTriangle />}
              />
            </div>

            <div className="panel" style={{ marginTop: 16 }}>
              <h3>Ultrasonic distances</h3>
              <div className="stat-grid compact">
                {(['Front', 'Left', 'Right'] as const).map((direction, index) => {
                  const valid = !!caneData?.ultrasonic_valid[index];
                  const distance = caneData?.ultrasonic_cm[index];
                  return (
                    <Stat
                      key={direction}
                      title={direction}
                      value={valid && typeof distance === 'number' && distance >= 0 ? `${distance.toFixed(1)} cm` : 'No valid reading'}
                      detail="HC-SR04"
                      icon={<Navigation />}
                    />
                  );
                })}
              </div>
              <h3>Motion sensor (MPU6050)</h3>
              <p>
                {caneData?.mpu_ok
                  ? `Acceleration: ${caneData.accel_m_s2.map((v) => v.toFixed(2)).join(', ')} m/sÂ² | Gyroscope: ${caneData.gyro_rad_s.map((v) => v.toFixed(2)).join(', ')} rad/s`
                  : 'Waiting for valid MPU6050 data.'}
              </p>
              <p className="muted">
                {caneData ? `Last ESP32 packet: ${caneData.timestamp_ms} ms after boot` : 'No telemetry received yet.'}
              </p>
            </div>

            {caneData?.sos && (
              <div className="error-banner" role="alert">
                <AlertTriangle size={16} />
                Physical SOS button is active. Follow your emergency workflow and confirm before clearing it.
                <button onClick={() => sendCaneCommand('SOS_CLEAR')}>Clear SOS</button>
              </div>
            )}

            <p className="muted">
              Battery percentage and GPS are not sent by this ESP32 firmware. GPS remains browser/phone-based. Local buzzer and vibration alerts must work without BLE or internet.
            </p>
          </div>
        )}

        <footer>
          NAVIS AI Prototype - Location data may be inaccurate -
          Not an emergency service
        </footer>
      </main>
    </div>
  );
}

// STAT CARD
function Stat({ title, value, detail, icon }: any) {
  return (
    <div className="stat-card">
      <div className="stat-icon">{icon}</div>
      <small>{title}</small>
      <b>{value}</b>
      <span>{detail}</span>
    </div>
  );
}

// INFORMATION ROW
function Info({ label, value }: any) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

// SAFE ZONES COMPONENT
function SafeZones() {
  const [zone, setZone] = useState({
    name: 'Home safe zone',
    latitude: '22.5726',
    longitude: '88.3639',
    radius_m: '150',
  });

  const [zones, setZones] = useState<any[]>([]);
  const [err, setErr] = useState('');

  async function refresh() {
    try {
      setZones(await request('/api/geofences'));
    } catch (e: any) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function add() {
    try {
      await request('/api/geofences', {
        method: 'POST',
        body: JSON.stringify({
          ...zone,
          latitude: Number(zone.latitude),
          longitude: Number(zone.longitude),
          radius_m: Number(zone.radius_m),
        }),
      });

      await refresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <div className="content-grid">
      <div className="panel">
        <h3>Create safe zone</h3>

        <label>
          Zone name
          <input
            value={zone.name}
            onChange={(e) =>
              setZone({ ...zone, name: e.target.value })
            }
          />
        </label>

        <label>
          Latitude
          <input
            value={zone.latitude}
            onChange={(e) =>
              setZone({ ...zone, latitude: e.target.value })
            }
          />
        </label>

        <label>
          Longitude
          <input
            value={zone.longitude}
            onChange={(e) =>
              setZone({ ...zone, longitude: e.target.value })
            }
          />
        </label>

        <label>
          Radius (metres)
          <input
            value={zone.radius_m}
            onChange={(e) =>
              setZone({ ...zone, radius_m: e.target.value })
            }
          />
        </label>

        <button className="primary" onClick={add}>
          Add safe zone
        </button>

        {err && <p className="error">{err}</p>}
      </div>

      <div className="panel">
        <h3>Saved zones</h3>

        {zones.map((z) => (
          <div className="event" key={z.id}>
            <div>
              <b>{z.name}</b>

              <small>
                {z.latitude}, {z.longitude} - radius {z.radius_m} m
              </small>
            </div>

            <button
              className="secondary small"
              onClick={async () => {
                try {
                  await request(`/api/geofences/${z.id}`, {
                    method: 'DELETE',
                  });

                  await refresh();
                } catch (e: any) {
                  setErr(e.message);
                }
              }}
            >
              Delete
            </button>
          </div>
        ))}

        {!zones.length && (
          <p className="muted">
            No safe zones yet. Zone boundary alerts are a planned next phase.
          </p>
        )}
      </div>
    </div>
  );
}

