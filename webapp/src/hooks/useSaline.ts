import { useEffect, useState } from 'react';
import { ref, onValue } from 'firebase/database';
import { db, DEMO_BED_ID, waitForAuth } from '../lib/firebase';

export type SalineStatus = 'active' | 'low' | 'empty' | 'none' | 'inactive' | 'off' | 'measuring';

export interface SalineData {
  currentWeightGrams: number;
  initialWeightGrams: number;
  percentRemaining: number;
  status: SalineStatus;
  lastUpdated: string;
}

const defaultSaline: SalineData = {
  currentWeightGrams: 0,
  initialWeightGrams: 500,
  percentRemaining: 0,
  status: 'none',
  lastUpdated: '',
};

export function useSaline(bedId = DEMO_BED_ID) {
  const [saline, setSaline] = useState<SalineData>(defaultSaline);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth()
      .then(() => {
        const salineRef = ref(db, `beds/${bedId}/saline`);
        unsubscribe = onValue(
          salineRef,
          (snap) => {
            if (snap.exists()) {
              setSaline({ ...defaultSaline, ...snap.val() });
              setError(null);
            } else {
              setError('No saline data yet — is the ESP32 connected?');
            }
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
  }, [bedId]);

  return { saline, loading, error };
}

export interface BedInfo {
  bedNumber: string;
  roomId: string;
  patient?: { name: string; diseaseType: string; prescription: string };
}

export function useBed(bedId = DEMO_BED_ID) {
  const [bed, setBed] = useState<BedInfo | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth().then(() => {
      const bedRef = ref(db, `beds/${bedId}`);
      unsubscribe = onValue(bedRef, (snap) => {
        if (snap.exists()) {
          const val = snap.val();
          setBed({
            bedNumber: val.bedNumber,
            roomId: val.roomId,
            patient: val.patient,
          });
        }
      });
    });

    return () => unsubscribe?.();
  }, [bedId]);

  return bed;
}
