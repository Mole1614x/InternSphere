import { useEffect, useState } from 'react';

export function clockParts(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return { first: hours[0], rest: hours[1] + ':' + minutes, text: hours + ':' + minutes };
}

export default function LiveClock({ now }) {
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    if (now) return undefined;
    const interval = setInterval(() => setDate(new Date()), 1000);
    return () => clearInterval(interval);
  }, [now]);
  const { first, rest, text } = clockParts(now ?? date);
  return (
    <time className="workspace-clock" dateTime={text} aria-label={`Local time ${text}`}>
      <span className={first === '0' ? 'clock-zero' : ''}>{first}</span>{rest}
    </time>
  );
}
