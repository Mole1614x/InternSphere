export default function ProgressBar({ value, label }) {
  const progress = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div className="ocean-progress" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}
      style={{ '--progress': progress / 100, '--comet-offset': `${progress - 100}%` }}>
      <span className="ocean-progress-fill" aria-hidden="true" />
      <span className="ocean-comet-track" aria-hidden="true">
        <span className="ocean-comet" hidden={progress === 0} />
      </span>
    </div>
  );
}
