const MONTH_ABBREVIATIONS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

/** Parses the backend's "dd MMM yyyy" date strings (e.g. "11 Dec 2026") back into a Date. */
export const parseDdMmmYyyy = (value: string): Date | null => {
  const match = /^(\d{1,2}) (\w{3}) (\d{4})$/.exec(value.trim());
  if (!match) return null;
  const monthIndex = MONTH_ABBREVIATIONS.indexOf(match[2]);
  if (monthIndex === -1) return null;
  return new Date(Number(match[3]), monthIndex, Number(match[1]));
};

/** Whole calendar days between today and the given "dd MMM yyyy" date string, or null if unparseable. */
export const daysUntil = (value: string): number | null => {
  const target = parseDdMmmYyyy(value);
  if (!target) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
};

/** Whole calendar days between two "dd MMM yyyy" date strings, or null if either is unparseable. */
export const daysBetween = (from: string, to: string): number | null => {
  const start = parseDdMmmYyyy(from);
  const end = parseDdMmmYyyy(to);
  if (!start || !end) return null;
  return Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
};
