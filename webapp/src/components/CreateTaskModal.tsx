import { useState } from 'react';
import type { BedWithId, EntityType } from '../types';
import { ENTITY_LABELS } from '../types';
import { createTask } from '../lib/db';

interface CreateTaskModalProps {
  open: boolean;
  onClose: () => void;
  beds: BedWithId[];
  defaultEntity?: EntityType;
}

export default function CreateTaskModal({
  open,
  onClose,
  beds,
  defaultEntity = 'nurse',
}: CreateTaskModalProps) {
  const [bedId, setBedId] = useState(beds[0]?.id ?? '');
  const [entity, setEntity] = useState<EntityType>(defaultEntity);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bedId || !description.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createTask({
        bedId,
        entity,
        description: description.trim(),
        source: 'manual',
        escalationSuggested: null,
      });
      setDescription('');
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close"
      />
      <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold text-slate-900">Create task</h2>
        <p className="mt-1 text-sm text-slate-500">
          Assign a manual task to a bed and entity team.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600">Bed</label>
            <select
              value={bedId}
              onChange={(e) => setBedId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            >
              {beds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bedNumber} — {b.patient.name} ({b.roomId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Entity</label>
            <select
              value={entity}
              onChange={(e) => setEntity(e.target.value as EntityType)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            >
              {(['doctor', 'nurse', 'utility', 'food'] as EntityType[]).map((e) => (
                <option key={e} value={e}>
                  {ENTITY_LABELS[e]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Describe the task…"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              required
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !description.trim()}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {busy ? 'Creating…' : 'Create task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
