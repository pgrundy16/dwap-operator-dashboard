import { Fragment, memo } from "react";
import { JobCard } from "./JobCard";
import { QUEUE_GROUPS, conflictLevel, queueGroup } from "../lib/jobMetrics";

const LABELS = Object.fromEntries(QUEUE_GROUPS);

// The grouped booking queue. Memoised: typing in the booking form must not re-render a long list.
export const QueueList = memo(function QueueList({ jobs, selectedRequestId, onSelect, conflicts }) {
  const counts = new Map();
  const groups = jobs.map((job) => {
    const group = queueGroup(job);
    counts.set(group, (counts.get(group) || 0) + 1);
    return group;
  });
  return jobs.map((job, index) => (
    <Fragment key={job.requestId}>
      {index === 0 || groups[index - 1] !== groups[index]
        ? <h3 className="queue-group" data-group={groups[index]}>{LABELS[groups[index]]} <span>{counts.get(groups[index])}</span></h3> : null}
      <JobCard index={index} job={job} isActive={job.requestId === selectedRequestId} onSelect={onSelect} conflict={conflictLevel(conflicts?.get(job.requestId))} />
    </Fragment>
  ));
});
