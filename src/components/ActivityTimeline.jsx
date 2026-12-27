import { memo } from "react";
import { buildActivity } from "../lib/activity";
import { formatDateTime } from "../lib/formatters";
import { Icon } from "./icons";
import { SectionTitle } from "./SectionTitle";

const TONE_ICON = { verified: "connected", noted: "edit", alert: "alert", neutral: "check" };
const TONE_TEXT = { verified: "Square verified", noted: "Operator marked" };

// Every event the record holds, oldest first and numbered from 1. A message sits inside the event that caused it.
export const ActivityTimeline = memo(function ActivityTimeline({ job, onTab }) {
  const events = buildActivity(job);
  return (
    <article className="detail-section">
      <SectionTitle title="Booking activity">{events.length} {events.length === 1 ? "event" : "events"}, oldest first. Times are Toronto time.</SectionTitle>
      <ol className="timeline" role="list">
        {events.map((event) => (
          <li key={event.key} className={`timeline__item timeline__item--${event.tone}`} style={{ "--i": Math.min(event.number - 1, 8) }}>
            <span className="timeline__num" aria-hidden="true">{event.number}</span>
            <div className="timeline__body">
              <div className="timeline__head">
                <h4>{event.title}</h4>
                {event.at ? <time dateTime={event.at}>{formatDateTime(event.at)}</time>
                  : event.checkedAt ? <time dateTime={event.checkedAt}>Last checked {formatDateTime(event.checkedAt)}</time>
                  : <span className="timeline__missing">Time not recorded</span>}
              </div>
              {event.detail ? <p>{event.detail}</p> : null}
              {TONE_TEXT[event.tone] ? <span className={`chip chip--${event.tone}`}><Icon name={TONE_ICON[event.tone]} size={12} />{TONE_TEXT[event.tone]}</span> : null}
              {event.messages.length ? (
                <ul className="timeline__messages" aria-label={`Messages for ${event.title}`}>
                  {event.messages.map((message) => (
                    <li key={message.id} data-status={message.status}>
                      <span className="timeline__msg-title">Message: {message.label}</span>
                      <span>{[message.channel, message.language, message.statusWords].filter(Boolean).join(", ")}{message.resolvedAt || message.approvedAt ? ` · ${formatDateTime(message.resolvedAt || message.approvedAt)}` : ""}</span>
                      {message.status === "PENDING_EXTERNAL" && onTab ? <button type="button" className="button button--ghost" data-nav="tab" onClick={() => onTab("messages")}>Record outcome</button> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
});
