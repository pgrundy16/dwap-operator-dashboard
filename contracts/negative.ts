import type { Command, Job, MutationReply, RequestId } from "./domain.js";
declare const job: Job;
declare const reply: MutationReply;
function accept(id: RequestId, command: Command) { return [id, command]; }
// @ts-expect-error display identity cannot authorize a mutation
accept(job.jobId, { action: "confirmBooking", requestId: job.requestId });
// @ts-expect-error request identity must never be reassigned
job.requestId = job.requestId;
// @ts-expect-error completion needs explicit hours
accept(job.requestId, { action: "completeJob", requestId: job.requestId });
// @ts-expect-error a patch needs at least one change
accept(job.requestId, { action: "updateBooking", requestId: job.requestId });
// @ts-expect-error narrow replies before reading the job
reply.job;
