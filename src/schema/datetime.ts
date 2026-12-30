import { Value } from './schema';

// Matches local ISO/slash date-time strings without timezone designator (consistent across schema, filters, and lineplot)
const LOCAL_DATE_RE =
  /^(\d{4})[-/]?(\d{1,2})?[-/]?(\d{0,2})[Tt\s]*(\d{1,2})?:?(\d{1,2})?:?(\d{1,2})?[.:]?(\d+)?$/;

export function parseDateTimeToUnixMs(v: Value): number {
  if (typeof v !== 'string') {
    return NaN;
  }
  const trimmed = v.trim();
  if (trimmed.length === 0) {
    return NaN;
  }

  let d: Date;
  if (!/Z$/i.test(trimmed)) {
    const m = LOCAL_DATE_RE.exec(trimmed);
    if (m) {
      const year = Number(m[1]);
      const month = (m[2] ? Number(m[2]) : 1) - 1;
      const day = m[3] ? Number(m[3]) : 1;
      const hour = m[4] ? Number(m[4]) : 0;
      const minute = m[5] ? Number(m[5]) : 0;
      const second = m[6] ? Number(m[6]) : 0;
      const ms = m[7] ? Number(m[7].slice(0, 3)) : 0;
      d = new Date(year, month, day, hour, minute, second, ms);
    } else {
      d = new Date(trimmed);
    }
  } else {
    d = new Date(trimmed);
  }

  const time = d.getTime();
  return Number.isNaN(time) ? NaN : Math.floor(time / 1000) * 1000;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatDateTime(unixMs: number): string {
  const d = new Date(unixMs);
  if (Number.isNaN(d.getTime())) {
    return 'Invalid Date';
  }
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  );
}
