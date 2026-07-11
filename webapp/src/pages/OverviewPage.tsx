import { Link } from 'react-router-dom';
import BedCard from '../components/BedCard';
import VoiceLiveFeed from '../components/VoiceLiveFeed';
import { useBeds } from '../hooks/useBeds';
import { useTasks } from '../hooks/useTasks';
import { useDevices } from '../hooks/useDevices';
import type { EntityType } from '../types';

export default function OverviewPage() {
  const { rooms, loading, error } = useBeds();
  const { allTasks } = useTasks();
  const { onlineCount, devices } = useDevices();

  const getPendingCounts = (bedId: string): Partial<Record<EntityType, number>> => {
    const counts: Partial<Record<EntityType, number>> = {};
    for (const t of allTasks) {
      if (t.bedId === bedId && t.status === 'pending') {
        counts[t.entity] = (counts[t.entity] ?? 0) + 1;
      }
    }
    return counts;
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-slate-200">
        <p className="text-slate-500">Loading hospital overview…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <p className="font-medium">Connection issue</p>
        <p className="mt-1 text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Hospital Overview</h2>
          <p className="mt-1 text-sm text-slate-500">
            {rooms.length} rooms · {rooms.reduce((n, r) => n + r.beds.length, 0)} beds ·{' '}
            {onlineCount}/{devices.length} devices online
          </p>
        </div>
      </div>

      <div className="mb-8">
        <VoiceLiveFeed />
      </div>

      {rooms.length === 0 ? (
        <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-slate-200">
          <p className="text-slate-500">No beds found. Run the seed script to populate demo data.</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {rooms.map(({ roomId, beds }) => {
            const criticalCount = beds.filter(
              (b) =>
                b.saline.status === 'low' ||
                b.saline.status === 'empty' ||
                b.saline.percentRemaining < 5,
            ).length;
            const pendingCount = beds.reduce(
              (n, b) => n + allTasks.filter((t) => t.bedId === b.id && t.status === 'pending').length,
              0,
            );

            return (
              <section
                key={roomId}
                className={`rounded-2xl border bg-white shadow-sm ring-1 ring-slate-200/80 ${
                  criticalCount > 0 ? 'alert-pulse border-red-200' : ''
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900">
                      {roomId.replace('-', ' ')}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {beds.length} bed{beds.length !== 1 ? 's' : ''}
                      {pendingCount > 0 && ` · ${pendingCount} pending task${pendingCount !== 1 ? 's' : ''}`}
                    </p>
                  </div>
                  <Link
                    to={`/room/${roomId}`}
                    className="rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 transition hover:bg-teal-100"
                  >
                    Open room →
                  </Link>
                </div>

                <div className="grid gap-3 p-4 sm:grid-cols-2">
                  {beds.map((bed) => (
                    <BedCard
                      key={bed.id}
                      bed={bed}
                      pendingCounts={getPendingCounts(bed.id)}
                      compact
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
