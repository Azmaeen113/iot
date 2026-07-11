interface SalineGaugeProps {
  percent: number;
  grams: number;
  status: string;
}

function statusColor(status: string, percent: number) {
  if (status === 'inactive' || status === 'off') return '#64748b'; // slate-500
  if (status === 'measuring') return '#0d9488'; // teal-600
  if (status === 'empty' || percent <= 0) return '#dc2626';
  if (status === 'low' || percent < 5) return '#dc2626';
  if (percent < 15) return '#d97706';
  return '#059669';
}

export default function SalineGauge({ percent, grams, status }: SalineGaugeProps) {
  const clamped = Math.min(100, Math.max(0, percent));
  const color = statusColor(status, clamped);
  const radius = 90;
  const stroke = 14;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const offset = circumference - (clamped / 100) * circumference;

  const pulse = status === 'low' || status === 'empty';

  return (
    <div className={`flex flex-col items-center ${pulse ? 'animate-pulse' : ''}`}>
      <svg height={radius * 2} width={radius * 2} className="drop-shadow-sm">
        <circle
          stroke="#e2e8f0"
          fill="transparent"
          strokeWidth={stroke}
          r={normalizedRadius}
          cx={radius}
          cy={radius}
        />
        <circle
          stroke={color}
          fill="transparent"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={offset}
          r={normalizedRadius}
          cx={radius}
          cy={radius}
          transform={`rotate(-90 ${radius} ${radius})`}
          style={{ transition: 'stroke-dashoffset 0.6s ease, stroke 0.4s ease' }}
        />
        <text
          x={radius}
          y={radius - 8}
          textAnchor="middle"
          className="fill-slate-800 text-3xl font-bold"
          style={{ fontSize: '28px', fontWeight: 700 }}
        >
          {clamped.toFixed(0)}%
        </text>
        <text
          x={radius}
          y={radius + 18}
          textAnchor="middle"
          className="fill-slate-500"
          style={{ fontSize: '13px' }}
        >
          remaining
        </text>
      </svg>

      <div className="mt-4 text-center">
        <p className="text-4xl font-semibold tracking-tight text-slate-800">
          {grams.toFixed(1)}
          <span className="ml-1 text-lg font-normal text-slate-500">g</span>
        </p>
        <p className="mt-1 text-sm text-slate-500">live weight from load cell</p>
      </div>
    </div>
  );
}
