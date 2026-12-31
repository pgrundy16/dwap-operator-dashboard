import { memo, useEffect, useMemo, useState } from "react";
import { formatCurrency, formatDateTime } from "../lib/formatters";
import { COMPANY_NAME } from "../lib/brand";
import { useConfirm } from "./ConfirmSheet";
import { SectionTitle } from "./SectionTitle";

const CHANNEL_WORDS = { EMAIL: "Email", QUO: "Quo" };
const LANGUAGE_WORDS = { en: "English", fr: "French" };
const OUTCOME_WORDS = { SENT: "Sent", FAILED: "Not delivered", PENDING_EXTERNAL: "Waiting for you to record the outcome" };
const when = (label, at) => <>{label} <time dateTime={at}>{formatDateTime(at)}</time></>;

const KINDS = [
  ["QUOTE_DEPOSIT", "Quote and deposit", "Devis et dépôt"], ["CONFIRMATION", "Booking confirmation", "Confirmation de réservation"],
  ["RESCHEDULE", "Reschedule", "Modification de la réservation"], ["COMPLETION_BALANCE", "Completion and balance", "Service terminé et solde"],
  ["CANCELLATION", "Cancellation", "Annulation de la réservation"],
  ["LOST_CLOSURE", "Lead closure", "Clôture de la demande"],
];

export function messageFor(job, kind, language) {
  const labels = KINDS.find(([key]) => key === kind);
  const subject = `${COMPANY_NAME} — ${labels[language === "fr" ? 2 : 1]}`;
  const date = `${job.preferredDate || "[date]"} ${job.preferredTime || "[time]"} ${language === "fr" ? "(heure de Toronto)" : "Toronto time"}`;
  const quote = formatCurrency(job.quoteTotal);
  const deposit = formatCurrency(job.depositAmount);
  const balance = formatCurrency(job.balanceDue);
  const link = job.squareBilling?.publicUrl || job.depositLink || "";
  const payment = link ? `\n${language === "fr" ? "Lien de paiement" : "Payment link"}: ${link}` : "";
  const name = job.customerName || (language === "fr" ? "client" : "customer");
  if (language === "fr") {
    const bodies = {
      QUOTE_DEPOSIT: `Bonjour ${name},\n\nVoici votre devis pour ${job.serviceType || "le service demandé"} : ${quote}. Dépôt demandé : ${deposit}. Solde prévu : ${balance}.${payment}\n\nVeuillez confirmer si vous souhaitez poursuivre. Merci.`,
      CONFIRMATION: `Bonjour ${name},\n\nVotre réservation pour ${job.serviceType || "le service demandé"} est confirmée le ${date}. Référence : ${job.requestId}. Merci.`,
      RESCHEDULE: `Bonjour ${name},\n\nVotre réservation est maintenant prévue le ${date}. Référence : ${job.requestId}. Veuillez nous répondre si cette date ne vous convient pas. Merci.`,
      COMPLETION_BALANCE: `Bonjour ${name},\n\nLe service est terminé. Le solde prévu au dossier est de ${balance}.${payment}\n\nVeuillez nous contacter si vous avez une question. Merci.`,
      CANCELLATION: `Bonjour ${name},\n\nVotre réservation, référence ${job.requestId}, a été annulée. Nous vous contacterons séparément au sujet de tout remboursement applicable. Merci.`,
      LOST_CLOSURE: `Bonjour ${name},\n\nNous avons clos votre demande, référence ${job.requestId}. Si vous souhaitez reprendre la discussion, veuillez nous contacter. Merci.`,
    };
    return { subject, body: bodies[kind] };
  }
  const bodies = {
    QUOTE_DEPOSIT: `Hello ${name},\n\nYour quote for ${job.serviceType || "the requested service"} is ${quote}. Requested deposit: ${deposit}. Expected balance: ${balance}.${payment}\n\nPlease reply to confirm if you would like to proceed. Thank you.`,
    CONFIRMATION: `Hello ${name},\n\nYour booking for ${job.serviceType || "the requested service"} is confirmed for ${date}. Reference: ${job.requestId}. Thank you.`,
    RESCHEDULE: `Hello ${name},\n\nYour booking is now scheduled for ${date}. Reference: ${job.requestId}. Please reply if this date does not work for you. Thank you.`,
    COMPLETION_BALANCE: `Hello ${name},\n\nThe service is complete. The balance currently recorded is ${balance}.${payment}\n\nPlease contact us with any questions. Thank you.`,
    CANCELLATION: `Hello ${name},\n\nYour booking, reference ${job.requestId}, has been cancelled. We will contact you separately about any applicable refund. Thank you.`,
    LOST_CLOSURE: `Hello ${name},\n\nWe have closed your request, reference ${job.requestId}. Please contact us if you would like to discuss it again. Thank you.`,
  };
  return { subject, body: bodies[kind] };
}

export const CommunicationPanel = memo(function CommunicationPanel({ job, isSaving, isReadOnly, onAction }) {
  const confirm = useConfirm();
  const [kind, setKind] = useState("QUOTE_DEPOSIT");
  const [channel, setChannel] = useState("EMAIL");
  const [language, setLanguage] = useState("en");
  const [approved, setApproved] = useState(null);
  const [localError, setLocalError] = useState("");
  const [policyConfirmed, setPolicyConfirmed] = useState(false);
  useEffect(() => { setApproved(null); setLocalError(""); setPolicyConfirmed(false); }, [job.requestId]);
  const preview = useMemo(() => messageFor(job, kind, language), [job, kind, language]);
  const history = Array.isArray(job.communications?.history) ? job.communications.history : [];
  const available = {
    QUOTE_DEPOSIT: ["DEPOSIT_SENT", "CONFIRMED"], CONFIRMATION: ["CONFIRMED"],
    RESCHEDULE: ["CONFIRMED"], COMPLETION_BALANCE: ["DONE"], CANCELLATION: ["CANCELLED"], LOST_CLOSURE: ["LOST"],
  }[kind].includes(job.status);
  const destination = channel === "EMAIL" ? job.email : job.phone;
  const has = (value) => value !== null && value !== undefined && value !== "";
  // A draft must never print "Not set" to a customer: say what is missing and stop.
  const missing = { QUOTE_DEPOSIT: [!has(job.quoteTotal) && "the quote total", !has(job.depositAmount) && "the deposit amount"], COMPLETION_BALANCE: [!has(job.balanceDue) && "the balance"] }[kind]?.filter(Boolean) || [];
  const pending = job.terminalState?.pending;
  // An approval covers exactly the text and recipient that were frozen. A later change to either voids it.
  useEffect(() => {
    if (approved && (approved.body !== preview.body || approved.subject !== preview.subject || approved.destination !== destination || approved.channel !== channel)) setApproved(null);
  }, [approved, preview, destination, channel]);
  const canApprove = !pending && available && missing.length === 0 && Boolean(destination) && policyConfirmed && !isReadOnly && !isSaving;
  async function approve() {
    setLocalError("");
    if (!await confirm({
      title: "Approve message for manual sending",
      question: "You must send it yourself and record the outcome here.",
      details: [["Booking", [job.customerName, job.jobId].filter(Boolean).join(", ")], ["Channel", channel === "EMAIL" ? "Email" : "Quo"], ["To", destination], ["Language", language === "fr" ? "Français" : "English"]],
      will: ["Freeze this preview and record the approval under the Request ID"],
      willNot: ["Send anything: you send it from your own email or Quo account"],
      confirmLabel: "Approve message",
    })) return;
    const frozen = { ...preview, destination, channel };
    const updated = await onAction({ operation: "approve", kind, channel, language, policyConfirmed: true });
    if (updated) {
      const item = updated.communications?.history?.at(-1);
      if (item?.status === "PENDING_EXTERNAL") setApproved({ ...frozen, id: item.id });
      setPolicyConfirmed(false);
    }
  }
  async function copyMessage() {
    try { await navigator.clipboard.writeText(approved.channel === "QUO" ? approved.body : `${approved.subject}\n\n${approved.body}`); setLocalError("Message copied. Send it in your approved account, then record the outcome."); }
    catch { setLocalError("Clipboard unavailable. Select and copy the approved message below."); }
  }
  async function resolve(item, deliveryStatus) {
    const sent = deliveryStatus === "SENT";
    if (!await confirm({
      title: sent ? "Record message as sent" : "Record message as not delivered",
      question: sent ? "Confirm you sent this message from the external account." : "Check the external account before retrying.",
      will: [sent ? "Record the outcome as sent, which is your attestation" : "Record the outcome as not delivered so it can be retried"],
      willNot: ["Check delivery with the email or Quo provider"],
      confirmLabel: sent ? "Record as sent" : "Record as not delivered",
    })) return;
    const updated = await onAction({ operation: "resolve", messageId: item.id, deliveryStatus });
    if (updated && approved?.id === item.id) setApproved(null);
  }
  return <article className="detail-section communication-panel">
    <SectionTitle title="Customer communication">Preview, approve, send manually, then record the outcome.</SectionTitle>
    <div className="communication-controls">
      <label>Message type<select value={kind} onChange={e => { setKind(e.target.value); setApproved(null); }}>{KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Channel<select value={channel} onChange={e => { setChannel(e.target.value); setApproved(null); }}><option value="EMAIL">Email</option><option value="QUO">Quo (manual copy)</option></select></label>
      <label>Language<select value={language} onChange={e => { setLanguage(e.target.value); setApproved(null); }}><option value="en">English</option><option value="fr">Français</option></select></label>
    </div>
    <p>To: {destination || "No saved contact"}. {channel === "QUO" ? "Check the number in Quo before sending." : ""}</p>
    {missing.length ? <div className="communication-preview communication-preview--blocked" role="status"><strong>{preview.subject}</strong><span>Draft not ready.</span><p>Record {missing.join(" and ")} first. The message is written from those figures, so there is nothing to preview or approve yet.</p></div>
      : <div className="communication-preview"><strong>{preview.subject}</strong><pre>{preview.body}</pre></div>}
    <label><input type="checkbox" checked={policyConfirmed} onChange={e => setPolicyConfirmed(e.target.checked)} disabled={isReadOnly || isSaving || Boolean(pending)} /> I checked the customer's contact preference and permission, and will add required business contact and unsubscribe details before sending.</label>
    {pending && <p>Message handoffs are paused. Retry the pending booking transition first.</p>}
    {!pending && !available && <p>This message becomes available when the booking reaches the matching status.</p>}
    <div className="quote-actions"><button type="button" className="button button--secondary" disabled={!canApprove} onClick={approve}>Approve manual handoff</button></div>
    {approved && !pending && <div className="communication-approved"><p>Approved for {approved.destination}. Before sending, verify the recipient, message facts, your business contact details, and any required unsubscribe wording in the external account. Approval alone does not prove delivery.</p><pre>{approved.subject}{"\n\n"}{approved.body}</pre><button type="button" className="button button--secondary" onClick={copyMessage}>Copy approved message</button>{approved.channel === "EMAIL" && <a className="button button--ghost" href={`mailto:${encodeURIComponent(approved.destination)}?subject=${encodeURIComponent(approved.subject)}&body=${encodeURIComponent(approved.body)}`}>Open email draft</a>}</div>}
    {localError && <p role="status">{localError}</p>}
    <h4>History</h4>
    {history.length === 0 ? <p>No communication approvals recorded.</p> : <ol className="communication-history">{[...history].reverse().map(item => <li key={item.id}><strong>{KINDS.find(([value]) => value === item.kind)?.[1] || item.kind}</strong> · {CHANNEL_WORDS[item.channel] || item.channel} · {LANGUAGE_WORDS[item.language] || item.language} · {OUTCOME_WORDS[item.status] || item.status.replaceAll("_", " ")}
      <span className="communication-history__when">{item.approvedAt ? when("Approved", item.approvedAt) : null}{item.resolvedAt ? <> · {when("Outcome recorded", item.resolvedAt)}</> : null}</span>{item.status === "PENDING_EXTERNAL" && !isReadOnly && !pending && <div className="quote-actions"><button type="button" disabled={isSaving} onClick={() => resolve(item, "SENT")}>Record sent</button><button type="button" disabled={isSaving} onClick={() => resolve(item, "FAILED")}>Record failed</button></div>}</li>)}</ol>}
  </article>;
});
