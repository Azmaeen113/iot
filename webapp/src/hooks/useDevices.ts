import { useEffect, useState, useMemo } from 'react';
import { ref, onValue } from 'firebase/database';
import { db, waitForAuth } from '../lib/firebase';
import type { Device, DeviceWithId } from '../types';

const ONLINE_THRESHOLD_MS = 30_000;

export function useDevices() {
  const [devices, setDevices] = useState<DeviceWithId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth()
      .then(() => {
        const devicesRef = ref(db, 'devices');
        unsubscribe = onValue(
          devicesRef,
          (snap) => {
            if (!snap.exists()) {
              setDevices([]);
              setLoading(false);
              return;
            }
            const val = snap.val() as Record<string, Device>;
            const list: DeviceWithId[] = Object.entries(val).map(([id, d]) => ({
              id,
              ...d,
            }));
            setDevices(list);
            setError(null);
            setLoading(false);
          },
          (err) => {
            setError(err.message);
            setLoading(false);
          },
        );
      })
      .catch((err) => {
        setError(String(err));
        setLoading(false);
      });

    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 2000);
    return () => clearInterval(iv);
  }, []);

  const devicesWithStatus = useMemo(
    () =>
      devices.map((d) => {
        const age = d.lastSeen ? Date.now() - new Date(d.lastSeen).getTime() : Infinity;
        return { ...d, online: age < ONLINE_THRESHOLD_MS };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [devices, tick],
  );

  const anyOnline = devicesWithStatus.some((d) => d.online);
  const onlineCount = devicesWithStatus.filter((d) => d.online).length;

  const getDeviceForBed = (bedId: string) =>
    devicesWithStatus.find((d) => d.bedId === bedId);

  return {
    devices: devicesWithStatus,
    anyOnline,
    onlineCount,
    loading,
    error,
    getDeviceForBed,
  };
}
