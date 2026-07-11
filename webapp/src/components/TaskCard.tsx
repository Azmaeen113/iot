import { useEffect, useState } from 'react';
import type { BedWithId, TaskWithId } from '../types';
import { ENTITY_LABELS, type EntityType } from '../types';
import { completeTask, escalateToDoctor, deleteTask } from '../lib/db';

interface TaskCardProps {
  task: TaskWithId;
  bed?: BedWithId;
  onComplete?: () => void;
}

function formatWait(createdAt: string): string {
  const seconds = Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h}h ${rm}m`;
  }
  return `${m}m ${s}s`;
}

const SOURCE_LABELS: Record<string, string> = {
  voice: 'Voice request',
  manual: 'Manual',
  'saline-alert': 'Saline alert',
  'nurse-escalation': 'Nurse escalation',
};

export default function TaskCard({ task, bed, onComplete }: TaskCardProps) {
  const [wait, setWait] = useState(formatWait(task.createdAt));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const iv = setInterval(() => setWait(formatWait(task.createdAt)), 1000);
    return () => clearInterval(iv);
  }, [task.createdAt]);

  const isUrgent = Date.now() - new Date(task.createdAt).getTime() > 5 * 60 * 1000;

  const handleComplete = async () => {
    setBusy(true);
    try {
      await completeTask(task.id);
      onComplete?.();
    } finally {
      setBusy(false);
    }
  };

  const handleEscalate = async () => {
    if (!bed) return;
    setBusy(true);
    try {
      await escalateToDoctor(
        task.id,
        task.bedId,
        `Escalated: ${task.description}`,
      );
      onComplete?.();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (confirm('Are you sure you want to delete this task?')) {
      setBusy(true);
      try {
        await deleteTask(task.id);
        onComplete?.();
      } catch (err) {
        alert('Failed to delete task: ' + String(err));
      } finally {
        setBusy(false);
      }
    }
  };

  return (
    <article
      className={`rounded-xl border bg-white p-4 shadow-sm ${
        isUrgent ? 'alert-pulse border-red-200' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-800">
              {bed?.bedNumber ?? task.bedId}
            </span>
            <span className="text-xs text-slate-500">{bed?.roomId?.replace('-', ' ')}</span>
          </div>
          <h3 className="mt-1 font-medium text-slate-900">{task.description}</h3>
          {bed && (
            <p className="mt-1 text-sm text-slate-600">
              {bed.patient.name} · {bed.patient.diseaseType}
            </p>
          )}
        </div>
        <div className="text-right">
          <p className={`text-lg font-semibold tabular-nums ${isUrgent ? 'text-red-600' : 'text-slate-800'}`}>
            {wait}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-slate-400">waiting</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          {SOURCE_LABELS[task.source] ?? task.source}
        </span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          {ENTITY_LABELS[task.entity as EntityType]}
        </span>
        {task.escalationSuggested === 'doctor' && (
          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">
            Escalation to Doctor suggested
          </span>
        )}
      </div>

      {task.entity === 'doctor' && bed && (
        <p className="mt-2 rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900">
          <span className="font-medium">Prescription:</span> {bed.patient.prescription}
        </p>
      )}

      <div className="mt-4 flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleComplete}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            Mark complete
          </button>
          {task.entity === 'nurse' && task.escalationSuggested === 'doctor' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleEscalate}
              className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-medium text-violet-800 transition hover:bg-violet-100 disabled:opacity-50"
            >
              Escalate to Doctor
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleDelete}
          className="rounded-lg border border-red-200 bg-red-50/50 hover:bg-red-50 text-red-600 px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 flex items-center gap-1.5"
          title="Delete Task"
        >
          <span>🗑️</span> Delete
        </button>
      </div>
    </article>
  );
}
