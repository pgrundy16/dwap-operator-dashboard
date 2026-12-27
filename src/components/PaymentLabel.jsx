import { paymentStatus } from "../lib/paymentStatus";

// Where a booking's money stands, in words and in the matching colour. Always says whether Square or the operator is the
// source, so use this rather than writing a payment state by hand.
export function PaymentLabel({ job, className = "", as: Tag = "span" }) {
  const { tone, label } = paymentStatus(job);
  return <Tag className={`${className ? `${className} ` : ""}payment payment--${tone}`}>{label}</Tag>;
}
