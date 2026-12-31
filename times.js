// From and To, less any break: what to do next, or what the times come to.
import { roundToQuarter, timeToMinutes } from "./logic.js";

// Hours between From and To, less the break, to the nearest quarter hour. Null if the times or the break make no sense.
export function workedHours(from, to, breakMinutes = 0) {
  const start = timeToMinutes(from);
  const end = timeToMinutes(to);
  if (start === null || end === null || end <= start) return null;
  const net = end - start - (Number(breakMinutes) || 0);
  return net > 0 ? roundToQuarter(net / 60) : null;
}

export function timesHint(from, to, breakMinutes = 0) {
  if (!from && !to) return "";
  if (!from) return "Choose the From time.";
  if (!to || to === from) return "Now choose the To time.";
  if (timeToMinutes(to) <= timeToMinutes(from)) return "To must be later than From.";
  const hours = workedHours(from, to, breakMinutes);
  if (hours === null) return "The break is longer than the time worked.";
  const unit = hours === 1 ? "hour" : "hours";
  return breakMinutes
    ? `${from} to ${to} less a ${breakMinutes} minute break is ${hours} ${unit}.`
    : `${from} to ${to} is ${hours} ${unit}. Change the hours below for breaks.`;
}
