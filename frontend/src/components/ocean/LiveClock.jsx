import { useEffect, useState } from 'react';

export function clockParts(date) {
  const localHours = date.getHours();
  const hours = String(localHours % 12 || 12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return {
    first: hours[0],
    rest: hours[1] + ':' + minutes,
    text: hours + ':' + minutes,
    period: localHours >= 12 ? 'PM' : 'AM',
    machineTime: String(localHours).padStart(2, '0') + ':' + minutes,
  };
}

export default function LiveClock({ now, compact = false }) {
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    if (now) return undefined;
    function tick() {
      const next = new Date();
      // The UI displays minutes, not seconds. Avoid a React render each second.
      setDate((previous) => Math.floor(previous.getTime() / 60000) === Math.floor(next.getTime() / 60000) ? previous : next);
    }
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [now]);
  const { first, rest, text, period, machineTime } = clockParts(now ?? date);
  return (
    <time className={compact ? "island-clock" : "workspace-clock"} dateTime={machineTime} aria-label={`Local time ${text} ${period}`}>
      <span className="clock-value">
        <span className={compact ? "island-clock-accent" : "clock-accent clock-digit"} key={`leading-${first}`}>{first}</span>{[...rest].map((character, index) =>
        character === ':' ? <span className="clock-colon" key={`colon-${index}`}>:</span> :
          <span className={compact ? undefined : "clock-digit"} key={`digit-${index}-${character}`}>{character}</span>
        )}
      </span>
      <span className={compact ? "island-clock-period" : "clock-period"} key={period}> {period}</span>
    </time>
  );
}
