import { Fragment, memo, useState } from "react";
import { JobCard } from "./JobCard";
import { QUEUE_GROUPS, conflictLevel, queueGroup } from "../lib/jobMetrics";

const LABELS = Object.fromEntries(QUEUE_GROUPS);

// The grouped booking queue. Memoised: typing in the booking form must not re-render a long list.
export const QueueList = memo(function QueueList({ jobs, selectedRequestId, onSelect, conflicts }) {
  const pageSize = 40;
  const [limit, setLimit] = useState(pageSize);
  const selectedIndex = jobs.findIndex((job) => job.requestId === selectedRequestId);
  const end = Math.max(limit, Math.ceil((selectedIndex + 1) / pageSize) * pageSize);
  const counts = new Map();
  const groups = jobs.map((job) => {
    const group = queueGroup(job);
    counts.set(group, (counts.get(group) || 0) + 1);
    return group;
  });
  return <>
    {jobs.slice(0, end).map((job, index) => (
    <Fragment key={job.requestId}>
      {index === 0 || groups[index - 1] !== groups[index]
        ? <h3 className="queue-group" data-group={groups[index]}>{LABELS[groups[index]]} <span>{counts.get(groups[index])}</span></h3> : null}
      <JobCard index={index} job={job} isActive={job.requestId === selectedRequestId} onSelect={onSelect} conflict={conflictLevel(conflicts?.get(job.requestId))} />
    </Fragment>
    ))}
    {end < jobs.length && (
      <button type="button" className="button button--secondary queue-more" onClick={() => setLimit(end + pageSize)}>
        Show {Math.min(pageSize, jobs.length - end)} more bookings ({jobs.length - end} remaining)
      </button>
    )}
  </>;
});
