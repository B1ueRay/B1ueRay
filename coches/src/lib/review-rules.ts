/** Ley 10/2025: a review must be about an experience of the previous 30 days. */
export const REVIEW_DAYS = 30;
/** Calendar date in Spain, `ago` days back, as YYYY-MM-DD. */
export const dayInSpain = (ago = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - ago * 864e5));
