import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./helpers/square-harness.js";

// Representative workload for the M6.5.5 review: how many cells a command reads as the Sheets grow.
// Counts are recorded in docs/m6.5/BACKEND.md. The assertions pin behaviour (identity, ordering, counts), not wall time.
function scaled(rows) {
  const h = harness();
  const headers = h.sheets.Jobs.cells[0];
  const intakeHeaders = h.sheets.Sheet1.cells[0];
  const column = (list, name) => list.findIndex(item => item.toLowerCase() === name.toLowerCase());
  for (let i = 2; i <= rows; i++) {
    const record = { requestId: `REQ-${i}`, jobId: i % 2 ? "JOB-SHARED" : `JOB-${i}`, customerName: `Customer ${i}`, status: "NEW", preferredDate: "2026-12-21", preferredTime: "09:00" };
    h.sheets.Jobs.cells.push(headers.map(name => record[name] ?? ""));
    h.sheets.Sheet1.cells.push(intakeHeaders.map((name, c) => record[headers[c]] ?? ""));
  }
  assert.ok(column(headers, "requestId") >= 0);
  const reads = { cells: 0, calls: 0 };
  for (const sheet of Object.values(h.sheets)) {
    const getRange = sheet.getRange.bind(sheet);
    sheet.getRange = (...args) => {
      const range = getRange(...args);
      const getValues = range.getValues;
      range.getValues = () => { const values = getValues(); reads.calls++; reads.cells += values.length * (values[0]?.length || 0); return values; };
      return range;
    };
  }
  return { h, reads, width: headers.length };
}

for (const rows of [100, 1000]) {
  test(`lookup and list stay correct and their read volume is recorded at ${rows} rows`, () => {
    const { h, reads, width } = scaled(rows);
    const target = `REQ-${rows}`;
    reads.cells = reads.calls = 0;
    const job = h.context.getExistingJobRecord_({ requestId: target });
    assert.equal(job.requestId, target);
    const lookup = { ...reads };
    reads.cells = reads.calls = 0;
    const listed = h.context.listJobs_();
    assert.equal(listed.length, rows);
    const display = new Set(listed.filter(item => item.jobId === "JOB-SHARED").map(item => item.requestId));
    assert.ok(display.size > 1, "equal display Job IDs stay distinct rows");
    // One full read of each Sheet per lookup is the accepted cost: the number of Sheet reads does not grow with rows.
    assert.equal(lookup.calls, reads.calls);
    assert.ok(lookup.cells <= 2 * rows * width * 1.2 + width * 2, `lookup read ${lookup.cells} cells`);
    console.log(`workload rows=${rows} width=${width} lookupCells=${lookup.cells} lookupReads=${lookup.calls}`);
  });
}
