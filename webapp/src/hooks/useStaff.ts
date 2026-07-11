import { useEffect, useState, useMemo } from 'react';
import { ref, onValue } from 'firebase/database';
import { db, waitForAuth } from '../lib/firebase';
import type { Staff, StaffRole, StaffWithId } from '../types';

export function useStaff() {
  const [staff, setStaff] = useState<StaffWithId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth()
      .then(() => {
        const staffRef = ref(db, 'staff');
        unsubscribe = onValue(
          staffRef,
          (snap) => {
            if (!snap.exists()) {
              setStaff([]);
              setLoading(false);
              return;
            }
            const val = snap.val() as Record<string, Staff>;
            const list: StaffWithId[] = Object.entries(val).map(([id, s]) => ({
              id,
              ...s,
              stats: s.stats ?? {
                tasksCompleted: 0,
                avgResponseTimeSeconds: 0,
                totalResponseTimeSeconds: 0,
              },
            }));
            setStaff(list);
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

  const byRole = useMemo(() => {
    const map = new Map<StaffRole, StaffWithId[]>();
    for (const s of staff) {
      const list = map.get(s.role) ?? [];
      list.push(s);
      map.set(s.role, list);
    }
    return map;
  }, [staff]);

  return { staff, byRole, loading, error };
}
