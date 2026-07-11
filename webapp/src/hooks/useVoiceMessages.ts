import { useEffect, useState } from 'react';
import { ref, onValue, query, limitToLast } from 'firebase/database';
import { db, waitForAuth } from '../lib/firebase';
import type { VoiceMessageWithId } from '../types';

export function useVoiceMessages(limit = 20) {
  const [messages, setMessages] = useState<VoiceMessageWithId[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    waitForAuth()
      .then(() => {
        const q = query(ref(db, 'voiceMessages'), limitToLast(limit));
        unsubscribe = onValue(q, (snap) => {
          if (!snap.exists()) {
            setMessages([]);
            setLoading(false);
            return;
          }
          const val = snap.val() as Record<string, Omit<VoiceMessageWithId, 'id'>>;
          const list = Object.entries(val)
            .map(([id, m]) => ({
              id,
              bedId: m.bedId,
              bedNumber: m.bedNumber,
              transcript: m.transcript || '',
              entity: m.entity || 'nurse',
              description: m.description || '',
              escalationSuggested: m.escalationSuggested ?? null,
              createdAt: m.createdAt || '',
              language: m.language,
              deviceId: m.deviceId,
            }))
            .sort(
              (a, b) =>
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
            );
          setMessages(list);
          setLoading(false);
        });
      })
      .catch(() => setLoading(false));

    return () => unsubscribe?.();
  }, [limit]);

  return { messages, loading, latest: messages[0] ?? null };
}
