// Day numbers in a trip journal. Day 1 is the trip's start date, or its first
// entry when the trip has no start date, and every entry counts the days
// since: on a 140-day thru-hike posted every few days, entries read Day 1,
// Day 4, Day 9 rather than 1, 2, 3, so the gaps show.

const DAY_MS = 86400000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ms = (d) => (DATE_RE.test(String(d || '')) ? Date.parse(`${d}T00:00:00Z`) : NaN);
const iso = (t) => new Date(t).toISOString().slice(0, 10);

/** The day of the trip an entry is from (1 = day one), or null (no date, or before day one). */
export function tripDay(entryDate, dayOne) {
    const a = ms(entryDate);
    const b = ms(dayOne);
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    const n = Math.round((a - b) / DAY_MS) + 1;
    return n >= 1 ? n : null;
}

/** Day one: the trip's start date, else its earliest dated entry. */
export function dayOneOf(startDate, entryDates = []) {
    if (DATE_RE.test(String(startDate || ''))) return startDate;
    const dated = entryDates.filter((d) => DATE_RE.test(String(d || ''))).sort();
    return dated[0] || null;
}

/**
 * The date a new entry starts with. While the trip is under way (today is on
 * or after its start and not past its end), today: people post from the
 * trail every few days and the gap should show. Written up afterwards (or
 * with no start), the day after the last entry, kept within the trip.
 */
export function newEntryDate({ today, startDate = null, endDate = null, lastDate = null }) {
    const now = ms(today);
    const start = ms(startDate);
    const end = ms(endDate);
    const underWay = !Number.isNaN(now) && !Number.isNaN(start) && now >= start && (Number.isNaN(end) || now <= end);
    if (underWay) return iso(now);
    const last = ms(lastDate);
    if (!Number.isNaN(last)) {
        const next = last + DAY_MS;
        return iso(Number.isNaN(end) ? next : Math.min(next, Math.max(end, last)));
    }
    if (!Number.isNaN(start)) return iso(start);
    return Number.isNaN(now) ? null : iso(now);
}
