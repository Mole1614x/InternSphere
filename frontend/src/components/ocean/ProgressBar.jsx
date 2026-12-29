export default function ProgressBar({ value, label }) {
  const progress = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div className="ocean-progress" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
      <span className="ocean-progress-fill" style={{ width: `${progress}%` }}>
        {progress > 0 && <span className="ocean-comet" aria-hidden="true" />}
      </span>
    </div>
  );
}
