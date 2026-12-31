// What the screen and the person's settings allow. The two widths are the same breakpoints the style sheets use.
const matches = (query) => typeof window !== "undefined" && window.matchMedia(query).matches;

export const PHONE = "(max-width: 45em)"; // one thing at a time: the queue or one booking
export const DOCK_BELOW = "(max-width: 68.6875em)"; // the dock moves from the header to the bottom of the screen

export const isPhone = () => matches(PHONE);
// A phone or tablet: the narrow layout, or any touch screen such as a tablet on its side.
export const isHandheld = () => matches(`${DOCK_BELOW}, (pointer: coarse)`);
// Every scripted movement asks this first and simply arrives when the answer is yes.
export const prefersCalm = () => matches("(prefers-reduced-motion: reduce)");
