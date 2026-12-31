// Business settings that go on every Invoice. They stay on the phone and are never part of the code.
import { isValidEmail } from "./logic.js";

export const DEFAULT_SETTINGS = Object.freeze({
  businessName: "Kakapo Construction Limited trading as R J Clark Contracting",
  businessAddress: "",
  businessEmail: "",
  paymentLines: "",
  contactLine: "",
  jamieEmail: "",
});

const KEYS = Object.keys(DEFAULT_SETTINGS);

export const lines = (text) =>
  String(text || "")
    .split(/\r?\n/)
    .map((part) => part.trim())
    .filter(Boolean);

export function normalizeSettings(raw) {
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of KEYS) if (typeof raw?.[key] === "string") settings[key] = raw[key];
  return settings;
}

export function validateSettings(input) {
  const settings = normalizeSettings(input);
  for (const key of KEYS) settings[key] = settings[key].trim();
  settings.businessAddress = lines(settings.businessAddress).join("\n");
  settings.paymentLines = lines(settings.paymentLines).join("\n");
  if (!settings.businessName) throw new Error("Enter the business name for the invoice.");
  if (settings.businessEmail && !isValidEmail(settings.businessEmail)) throw new Error("That business email does not look right.");
  if (settings.jamieEmail && !isValidEmail(settings.jamieEmail)) throw new Error("That email for Jamie does not look right.");
  return settings;
}

// The few settings the PDF needs, with the multi-line boxes split into lines.
export function pdfSettings(settings) {
  return {
    businessName: settings.businessName,
    businessAddress: lines(settings.businessAddress),
    businessEmail: settings.businessEmail,
    paymentLines: lines(settings.paymentLines),
    contactLine: settings.contactLine,
  };
}
