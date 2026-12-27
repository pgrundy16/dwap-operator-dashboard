const digits = (value) => String(value || "").replace(/\D/g, "");

// One search for the queue and the pipeline: name, job number, service, phone, email and both addresses.
// A phone number matches however it is typed.
export function matchesSearch(job, text) {
  const query = String(text || "").trim().toLowerCase();
  if (!query) return true;
  if ([job.customerName, job.jobId, job.serviceType, job.phone, job.email, job.pickupAddress, job.dropoffAddress]
    .some((value) => String(value || "").toLowerCase().includes(query))) return true;
  return /^[\d\s()+.-]+$/.test(query) && digits(query).length >= 4 && digits(job.phone).includes(digits(query));
}
