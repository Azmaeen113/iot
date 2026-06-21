interface ConnectionStatusProps {
  online: boolean;
  deviceId: string;
}

export default function ConnectionStatus({ online, deviceId }: ConnectionStatusProps) {
  return (
    <div className="flex items-center gap-2 rounded-full bg-white/80 px-3 py-1.5 text-sm shadow-sm ring-1 ring-slate-200">
      <span
        className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'bg-slate-300'}`}
        aria-hidden
      />
      <span className="text-slate-600">
        {online ? 'Device online' : 'Device offline'}
        <span className="ml-1 hidden text-slate-400 sm:inline">· {deviceId}</span>
      </span>
    </div>
  );
}
