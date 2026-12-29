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

export default function LiveClock({ now }) {
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    if (now) return undefined;
    const interval = setInterval(() => setDate(new Date()), 1000);
    return () => clearInterval(interval);
  }, [now]);
  const { first, rest, text, period, machineTime } = clockParts(now ?? date);
  return (
    <time className="workspace-clock" dateTime={machineTime} aria-label={`Local time ${text} ${period}`}>
      <span className="clock-accent">{first}</span>{rest}<span className="clock-period"> {period}</span>
    </time>
  );
}
