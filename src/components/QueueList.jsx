import { Fragment, memo, useMemo, useState } from "react";
import { useStageGlide } from "../lib/motion";
import { JobCard } from "./JobCard";
import { QUEUE_GROUPS, conflictLevel, queueGroup } from "../lib/jobMetrics";

const LABELS = Object.fromEntries(QUEUE_GROUPS);

// The grouped booking queue. Memoised: typing in the booking form must not re-render a long list.
export const QueueList = memo(function QueueList({ jobs, selectedRequestId, onSelect, conflicts }) {
  const pageSize = 40;
  const [range, setRange] = useState({ start: 0, end: pageSize });
  const selectedIndex = jobs.findIndex((job) => job.requestId === selectedRequestId);
  // Jump directly to the containing page without mounting intervening cards.
  const outside = Math.max(0, selectedIndex) < range.start || selectedIndex >= range.end;
  const start = outside ? Math.floor(Math.max(0, selectedIndex) / pageSize) * pageSize : range.start;
  const end = outside ? start + pageSize : range.end;
  const { counts, groups } = useMemo(() => {
    const counts = new Map();
    const groups = jobs.map((job) => {
      const group = queueGroup(job);
      counts.set(group, (counts.get(group) || 0) + 1);
      return group;
    });
    return { counts, groups };
  }, [jobs]);
  useStageGlide(".job-list", jobs);
  return <>
    {start > 0 && (
      <button type="button" className="button button--secondary queue-more" onClick={() => setRange({ start: start - pageSize, end })}>
        Show previous {pageSize} bookings ({start} earlier)
      </button>
    )}
    {jobs.slice(start, end).map((job, offset) => {
      const index = start + offset;
      return (
        <Fragment key={job.requestId}>
          {index === start || groups[index - 1] !== groups[index]
            ? <h3 className="queue-group" data-group={groups[index]}>{LABELS[groups[index]]} <span>{counts.get(groups[index])}</span></h3> : null}
          <JobCard index={index} job={job} isActive={job.requestId === selectedRequestId} onSelect={onSelect} conflict={conflictLevel(conflicts?.get(job.requestId))} />
        </Fragment>
      );
    })}
    {end < jobs.length && (
      <button type="button" className="button button--secondary queue-more" onClick={() => setRange({ start, end: end + pageSize })}>
        Show {Math.min(pageSize, jobs.length - end)} more bookings ({jobs.length - end} remaining)
      </button>
    )}
  </>;
});
