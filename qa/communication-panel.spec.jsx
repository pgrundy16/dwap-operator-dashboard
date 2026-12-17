// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommunicationPanel } from "../src/components/CommunicationPanel.jsx";

afterEach(cleanup);
const job = (extra = {}) => ({
  requestId: "R1", status: "DEPOSIT_SENT", customerName: "Alex", email: "alex@example.invalid", phone: "555-0100", serviceType: "Move",
  quoteTotal: 500, depositAmount: 100, balanceDue: 400, preferredDate: "2026-12-21", preferredTime: "09:00", communications: { history: [] }, ...extra,
});

test("an approved handoff is withdrawn when the recipient or the facts change, not before", async () => {
  const user = userEvent.setup();
  const original = job();
  const approvedJob = job({ communications: { history: [{ id: "m1", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", status: "PENDING_EXTERNAL", approvedAt: "2026-12-17T12:00:00Z" }] } });
  const onAction = vi.fn().mockResolvedValue(approvedJob);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const view = render(<CommunicationPanel job={original} isSaving={false} isReadOnly={false} onAction={onAction} />);
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Approve manual handoff" }));
  expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ operation: "approve", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en" }));
  expect(await screen.findByText(/Approved for alex@example.invalid/)).toBeTruthy();
  view.rerender(<CommunicationPanel job={{ ...approvedJob }} isSaving={false} isReadOnly={false} onAction={onAction} />);
  expect(screen.getByText(/Approved for alex@example.invalid/)).toBeTruthy();
  view.rerender(<CommunicationPanel job={{ ...approvedJob, email: "other@example.invalid" }} isSaving={false} isReadOnly={false} onAction={onAction} />);
  expect(screen.queryByText(/Approved for/)).toBeNull();
});

test("an approval for one booking never carries to another", async () => {
  const user = userEvent.setup();
  const approvedJob = job({ communications: { history: [{ id: "m1", kind: "QUOTE_DEPOSIT", channel: "EMAIL", language: "en", status: "PENDING_EXTERNAL", approvedAt: "2026-12-17T12:00:00Z" }] } });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const view = render(<CommunicationPanel job={job()} isSaving={false} isReadOnly={false} onAction={vi.fn().mockResolvedValue(approvedJob)} />);
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Approve manual handoff" }));
  await screen.findByText(/Approved for/);
  view.rerender(<CommunicationPanel job={job({ requestId: "R2", customerName: "Sam" })} isSaving={false} isReadOnly={false} onAction={vi.fn()} />);
  expect(screen.queryByText(/Approved for/)).toBeNull();
  expect(screen.getByRole("checkbox").checked).toBe(false);
});
