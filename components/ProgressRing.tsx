export default function ProgressRing({
  target,
  consumed,
  remaining,
}: {
  target: number;
  consumed: number;
  remaining: number;
}) {
  const isOver = remaining < 0;
  const pct = target > 0 ? Math.min(1, consumed / target) : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - pct * circumference;

  return (
    <div className="progress-ring-container">
      <svg className="progress-ring" width="84" height="84" viewBox="0 0 84 84">
        <defs>
          <linearGradient id="progress-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--accent2)" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
          <linearGradient id="over-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#EF4444" />
          </linearGradient>
        </defs>
        {/* Background ring */}
        <circle
          cx="42"
          cy="42"
          r={radius}
          strokeWidth="6.5"
          stroke="var(--ring-bg)"
          fill="transparent"
        />
        {/* Active progress ring */}
        <circle
          cx="42"
          cy="42"
          r={radius}
          strokeWidth="6.5"
          stroke={isOver ? "url(#over-grad)" : "url(#progress-grad)"}
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform="rotate(-90 42 42)"
          style={{ transition: "stroke-dashoffset 0.6s cubic-bezier(0.4, 0, 0.2, 1)" }}
        />
      </svg>
      <div className="progress-ring-inner">
        <span className={`remaining-num ${isOver ? "over" : ""}`}>
          {isOver ? Math.abs(remaining) : remaining}
        </span>
        <span className="remaining-label">{isOver ? "超出 kcal" : "剩余 kcal"}</span>
      </div>
    </div>
  );
}

