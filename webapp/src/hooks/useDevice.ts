import { useEffect, useState } from 'react';
import { ref, onValue } from 'firebase/database';
import { db, DEMO_DEVICE_ID, waitForAuth } from '../lib/firebase';

export interface DeviceInfo {
  bedId: string;
  lastSeen: string;
  wifiConnected: boolean;
  firmwareVersion: string;
}

const ONLINE_THRESHOLD_MS = 30_000;

export function useDevice(deviceId = DEMO_DEVICE_ID) {
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth().then(() => {
      const deviceRef = ref(db, `devices/${deviceId}`);
      unsubscribe = onValue(deviceRef, (snap) => {
        if (snap.exists()) {
          setDevice(snap.val());
        }
      });
    });

    return () => unsubscribe?.();
  }, [deviceId]);

  useEffect(() => {
    if (!device?.lastSeen) {
      setOnline(false);
      return;
    }

    const check = () => {
      const age = Date.now() - new Date(device.lastSeen).getTime();
      setOnline(age < ONLINE_THRESHOLD_MS);
    };

    check();
    const iv = setInterval(check, 2000);
    return () => clearInterval(iv);
  }, [device?.lastSeen]);

  return { device, online };
}
