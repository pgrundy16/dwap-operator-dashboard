// What is sample data and what is not live yet, per page. Shown from the header chip so pages stay clear for the work.
export const DEMO_NOTES = {
  operations: { summary: "Bookings, quotes and payments come from the booking records.", soon: [] },
  week: {
    summary: "Jobs, dates and payment status come from your bookings. Travel blocks are estimates, and crews appear only in the day view, as sample data.",
    soon: ["Crew availability and assignments", "Live drive times between jobs"],
  },
  dispatch: {
    summary: "Stops, drive times, distances and the map are estimates from sample coordinates. Nothing here changes a booking.",
    soon: ["Real addresses and live traffic", "Best route that respects customer time windows", "Sending a route to the crew"],
  },
  pipeline: { summary: "Every booking by stage, from the same records as Operations.", soon: [] },
  finances: {
    summary: "Quotes, deposits, balances and statuses come from your jobs. Sample history, the payout, crew capacity, margin and HST figures are placeholders.",
    soon: ["Square payouts and fees", "Revenue history beyond the loaded jobs", "Crew labour and fuel costs for real margins", "Tax reports"],
  },
};
