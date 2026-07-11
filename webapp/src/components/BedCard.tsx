import { Link } from 'react-router-dom';
import type { BedWithId } from '../types';
import { ENTITY_COLORS, ENTITY_LABELS, type EntityType } from '../types';

interface BedCardProps {
  bed: BedWithId;
  pendingCounts?: Partial<Record<EntityType, number>>;
  compact?: boolean;
}

function salineStatusClass(bed: BedWithId): string {
  const { status, percentRemaining } = bed.saline;
  if (status === 'inactive' || status === 'off') return 'status-inactive';
  if (status === 'measuring') return 'status-measuring';
  if (status === 'empty' || percentRemaining <= 0) return 'status-critical';
  if (status === 'low' || percentRemaining < 5) return 'status-critical';
  if (percentRemaining < 15) return 'status-warning';
  return 'status-normal';
}

function salineLabel(bed: BedWithId): string {
  const { status, percentRemaining } = bed.saline;
  if (status === 'inactive' || status === 'off') return 'Inactive';
  if (status === 'measuring') return 'Measuring';
  if (status === 'empty' || percentRemaining <= 0) return 'Empty';
  if (status === 'low' || percentRemaining < 5) return 'Critical';
  if (percentRemaining < 15) return 'Low';
  return 'Normal';
}

export default function BedCard({ bed, pendingCounts, compact }: BedCardProps) {
  const statusCls = salineStatusClass(bed);

  return (
    <Link
      to={`/room/${bed.roomId}/bed/${bed.id}`}
      className={`group block rounded-xl border bg-white p-4 shadow-sm transition hover:shadow-md hover:ring-2 hover:ring-teal-500/20 ${statusCls}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-500">Bed {bed.bedNumber}</p>
          <p className={`font-semibold text-slate-900 ${compact ? 'text-sm' : 'text-base'}`}>
            {bed.patient.name}
          </p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
            statusCls === 'status-inactive'
              ? 'bg-slate-100 text-slate-700'
              : statusCls === 'status-measuring'
                ? 'bg-teal-100 text-teal-800 animate-pulse'
                : statusCls === 'status-critical'
                  ? 'bg-red-100 text-red-700'
                  : statusCls === 'status-warning'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {salineLabel(bed)}
        </span>
      </div>

      {!compact && (
        <p className="mt-1 line-clamp-1 text-xs text-slate-500">{bed.patient.diseaseType}</p>
      )}

      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {(['doctor', 'nurse', 'utility', 'food'] as EntityType[]).map((entity) => {
            const lit = bed.entityLEDs[entity] || (pendingCounts?.[entity] ?? 0) > 0;
            const count = pendingCounts?.[entity] ?? 0;
            return (
              <span
                key={entity}
                title={`${ENTITY_LABELS[entity]}${count > 0 ? ` (${count})` : ''}`}
                className={`relative h-2.5 w-2.5 rounded-full transition ${
                  lit ? `${ENTITY_COLORS[entity]} shadow-[0_0_6px_currentColor]` : 'bg-slate-200'
                }`}
              >
                {count > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-3 w-3 items-center justify-center rounded-full bg-slate-800 text-[8px] font-bold text-white">
                    {count}
                  </span>
                )}
              </span>
            );
          })}
        </div>
        <span className="text-xs font-medium text-teal-700 opacity-0 transition group-hover:opacity-100">
          View →
        </span>
      </div>

      {!compact && (
        <p className="mt-2 text-xs text-slate-400">
          Saline {bed.saline.percentRemaining.toFixed(0)}% · {bed.saline.currentWeightGrams.toFixed(0)}g
        </p>
      )}
    </Link>
  );
}
