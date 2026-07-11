import { ENTITY_COLORS, ENTITY_LABELS, type EntityType } from '../types';

interface EntityChipProps {
  entity: EntityType;
  lit: boolean;
  pendingCount?: number;
}

export default function EntityChip({ entity, lit, pendingCount = 0 }: EntityChipProps) {
  return (
    <div
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition ${
        lit
          ? 'border-teal-200 bg-teal-50/80 shadow-sm'
          : 'border-slate-200 bg-white'
      }`}
    >
      <span
        className={`h-3 w-3 rounded-full ${
          lit ? `${ENTITY_COLORS[entity]} ring-2 ring-offset-1 ring-${entity === 'doctor' ? 'violet' : 'teal'}-300` : 'bg-slate-200'
        } ${lit ? 'led-glow' : ''}`}
        style={lit ? { boxShadow: `0 0 8px currentColor` } : undefined}
      />
      <span className="text-sm font-medium text-slate-800">{ENTITY_LABELS[entity]}</span>
      {pendingCount > 0 && (
        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-800 px-1.5 text-[10px] font-bold text-white">
          {pendingCount}
        </span>
      )}
    </div>
  );
}
