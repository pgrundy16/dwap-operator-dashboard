// The heading of one section inside a booking, with an optional line on what the section is for.
export function SectionTitle({ title, children }) {
  return <div className="detail-section__title-row"><h3>{title}</h3>{children ? <p>{children}</p> : null}</div>;
}
