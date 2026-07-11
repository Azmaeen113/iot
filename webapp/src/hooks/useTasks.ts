import { useEffect, useState, useMemo } from 'react';
import { ref, onValue } from 'firebase/database';
import { db, waitForAuth } from '../lib/firebase';
import type { EntityType, Task, TaskWithId } from '../types';

export function useTasks(entity?: EntityType) {
  const [tasks, setTasks] = useState<TaskWithId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth()
      .then(() => {
        const tasksRef = ref(db, 'tasks');
        unsubscribe = onValue(
          tasksRef,
          (snap) => {
            if (!snap.exists()) {
              setTasks([]);
              setLoading(false);
              return;
            }
            const val = snap.val() as Record<string, Task>;
            const list: TaskWithId[] = Object.entries(val).map(([id, t]) => ({
              id,
              ...t,
            }));
            setTasks(list);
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

  const filtered = useMemo(() => {
    if (!entity) return tasks;
    return tasks.filter((t) => t.entity === entity);
  }, [tasks, entity]);

  const pending = useMemo(
    () =>
      filtered
        .filter((t) => t.status === 'pending')
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [filtered],
  );

  const pendingForBed = (bedId: string) =>
    tasks.filter((t) => t.bedId === bedId && t.status === 'pending');

  const pendingCountForBedEntity = (bedId: string, ent: EntityType) =>
    tasks.filter((t) => t.bedId === bedId && t.entity === ent && t.status === 'pending').length;

  return { tasks: filtered, allTasks: tasks, pending, loading, error, pendingForBed, pendingCountForBedEntity };
}
