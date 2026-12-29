import { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import { internshipProgress } from '../../features/workspace/progress.js';
import ProgressBar from './ProgressBar.jsx';

export default function DynamicIsland({ internship, next, assessmentPath }) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const panelId = useId();
  const progress = internshipProgress(internship);

  useEffect(() => {
    if (!expanded) return undefined;
    function outside(event) {
      if (root.current && !root.current.contains(event.target)) setExpanded(false);
    }
    function keydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpanded(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', keydown);
    };
  }, [expanded]);

  return (
    <div className="island-wrap" ref={root}>
      <button className="dynamic-island" type="button" ref={trigger}
        aria-expanded={expanded} aria-controls={panelId}
        onClick={() => setExpanded((value) => !value)}>
        <CalendarDays aria-hidden="true" strokeWidth={1.8} />
        <span>Internship Day: {progress.currentDay} / {progress.totalDays}</span>
      </button>
      <div id={panelId} className={`island-panel ${expanded ? 'island-open' : ''}`}
        inert={!expanded} aria-hidden={!expanded}>
        <div className="island-inner">
          <div className="island-details">
            <div className="island-detail-grid">
              <div><span>Completed days</span><strong>{progress.completedDays}</strong></div>
              <div><span>Remaining days</span><strong>{progress.remainingDays}</strong></div>
            </div>
            <div className="progress-label"><span>Internship progress</span><strong>{Math.round(progress.progress)}%</strong></div>
            <ProgressBar value={progress.progress} label="Overall internship progress" />
            {next && <div className="island-next">
              <span>Next assessment</span>
              <Link to={assessmentPath} onClick={() => setExpanded(false)}>{next.title}</Link>
              <small>{next.milestone} · {next.timing}</small>
            </div>}
          </div>
        </div>
      </div>
    </div>
  );
}
