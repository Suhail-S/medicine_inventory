import { DEFAULT_SOON_DAYS } from "../expiry.js";

export const soonDaysOf = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 3650 ? Math.round(n) : DEFAULT_SOON_DAYS;
};

export const idOf = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export const httpError = (status, message, extra) => Object.assign(new Error(message), { status, ...extra });
