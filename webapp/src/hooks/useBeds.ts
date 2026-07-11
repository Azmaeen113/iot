import { useEffect, useState, useMemo } from 'react';
import { ref, onValue } from 'firebase/database';
import { db, waitForAuth } from '../lib/firebase';
import type { Bed, BedWithId } from '../types';

const defaultSaline: Bed['saline'] = {
  status: 'none',
  currentWeightGrams: 0,
  initialWeightGrams: 500,
  percentRemaining: 0,
  lastUpdated: '',
};

const defaultLEDs: Bed['entityLEDs'] = {
  doctor: false,
  nurse: false,
  utility: false,
  food: false,
};

export function useBeds() {
  const [beds, setBeds] = useState<BedWithId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth()
      .then(() => {
        const bedsRef = ref(db, 'beds');
        unsubscribe = onValue(
          bedsRef,
          (snap) => {
            if (!snap.exists()) {
              setBeds([]);
              setLoading(false);
              return;
            }
            const val = snap.val() as Record<string, Partial<Bed>>;
            const list: BedWithId[] = Object.entries(val).map(([id, b]) => ({
              id,
              bedNumber: b.bedNumber ?? id,
              roomId: b.roomId ?? 'UNKNOWN',
              patient: b.patient ?? {
                name: 'Unknown',
                diseaseType: '',
                prescription: '',
                admittedAt: '',
              },
              saline: { ...defaultSaline, ...b.saline },
              entityLEDs: { ...defaultLEDs, ...b.entityLEDs },
              lastVoice: b.lastVoice ?? null,
            }));
            setBeds(list);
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

  const rooms = useMemo(() => {
    const map = new Map<string, BedWithId[]>();
    for (const bed of beds) {
      const list = map.get(bed.roomId) ?? [];
      list.push(bed);
      map.set(bed.roomId, list);
    }
    return Array.from(map.entries())
      .map(([roomId, roomBeds]) => ({
        roomId,
        beds: roomBeds.sort((a, b) => a.bedNumber.localeCompare(b.bedNumber)),
      }))
      .sort((a, b) => a.roomId.localeCompare(b.roomId));
  }, [beds]);

  const getBed = (bedId: string) => beds.find((b) => b.id === bedId);

  return { beds, rooms, loading, error, getBed };
}
