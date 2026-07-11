import { useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import TaskCard from '../components/TaskCard';
import CreateTaskModal from '../components/CreateTaskModal';
import { useBeds } from '../hooks/useBeds';
import { useTasks } from '../hooks/useTasks';
import { ENTITY_LABELS, type EntityType } from '../types';

const ENTITIES: EntityType[] = ['doctor', 'nurse', 'utility', 'food'];

export default function EntityDashboardPage() {
  const { entity: entityParam } = useParams<{ entity: string }>();
  const entity = (ENTITIES.includes(entityParam as EntityType)
    ? entityParam
    : 'nurse') as EntityType;

  const { beds } = useBeds();
  const { pending, loading } = useTasks(entity);
  const [modalOpen, setModalOpen] = useState(false);

  const getBed = (bedId: string) => beds.find((b) => b.id === bedId);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Task Dashboard</h2>
          <p className="mt-1 text-sm text-slate-500">
            Pending requests across all beds — oldest first
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-teal-600/20 hover:bg-teal-700"
        >
          + Create task
        </button>
      </div>

      <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {ENTITIES.map((e) => (
          <NavLink
            key={e}
            to={`/entity/${e}`}
            className={({ isActive }) =>
              `shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition ${
                isActive
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`
            }
          >
            {ENTITY_LABELS[e]}
          </NavLink>
        ))}
      </div>

      {loading ? (
        <p className="text-slate-500">Loading tasks…</p>
      ) : pending.length === 0 ? (
        <div className="rounded-2xl bg-white p-12 text-center ring-1 ring-slate-200">
          <p className="text-4xl">✓</p>
          <p className="mt-2 font-medium text-slate-700">No pending {ENTITY_LABELS[entity]} tasks</p>
          <p className="mt-1 text-sm text-slate-500">All caught up for now</p>
        </div>
      ) : (
        <div className="space-y-4">
          {pending.map((task) => (
            <TaskCard key={task.id} task={task} bed={getBed(task.bedId)} />
          ))}
        </div>
      )}

      <CreateTaskModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        beds={beds}
        defaultEntity={entity}
      />
    </div>
  );
}
