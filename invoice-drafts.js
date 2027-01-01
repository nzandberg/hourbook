// Invoice actions that change a Draft: make, edit, remove a day, or throw it away.
import { PAYMENT_DAYS, addDays, buildDraft, formatDate, isRealDate, recalc } from "./invoice.js";
import { parseHours } from "./logic.js";
import { normalizeSettings, validateSettings } from "./settings.js";

export const FIRST_YEAR = 2027;
export const LOCKED = "A sent invoice is locked. Make a replacement instead.";

export function createDraftOps({ state, save, makeId, now, findCustomer }) {
  const find = (id) => state.invoices.find((invoice) => invoice.id === id);

  function needDraft(id) {
    const invoice = find(id);
    if (!invoice) throw new Error("That invoice is not there any more.");
    if (invoice.status === "draft") return invoice;
    throw new Error(invoice.status === "approved" ? "This invoice is approved. Tap Needs changes to edit it." : LOCKED);
  }

  function setEntries(ids, invoiceId) {
    const wanted = new Set(ids);
    for (const entry of state.entries) if (wanted.has(entry.id)) entry.invoiceId = invoiceId;
  }

  const getSettings = () => normalizeSettings(state.settings);

  function saveSettings(patch) {
    state.settings = validateSettings({ ...getSettings(), ...patch });
    save();
    return getSettings();
  }

  function listInvoices() {
    return [...state.invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number.localeCompare(a.number));
  }

  // The days are taken as they are now, so make the invoice after Jamie's corrections have arrived.
  function createDraft({ customerId, from, to, date }) {
    const customer = findCustomer(customerId);
    if (!customer) throw new Error("Choose a customer.");
    const invoice = buildDraft({
      customer, entries: state.entries, from, to, date,
      existingNumbers: state.invoices.map((i) => i.number), firstYear: FIRST_YEAR, makeId, now,
    });
    state.invoices.push(invoice);
    setEntries(invoice.lines.map((line) => line.entryId), invoice.id);
    save();
    return invoice;
  }

  // Checks every value first, so one bad hour changes nothing.
  function updateDraft(id, { lines = [], note, date } = {}) {
    const invoice = needDraft(id);
    const changes = [];
    for (const patch of lines) {
      const line = invoice.lines.find((l) => l.id === patch.id);
      if (!line) continue;
      const hours = patch.hours === undefined ? line.hours : parseHours(patch.hours);
      if (hours === null) throw new Error(`Enter the hours for ${formatDate(line.date)}, for example 5.5.`);
      const description = patch.description === undefined ? line.description : String(patch.description).trim() || "Labour";
      changes.push([line, hours, description]);
    }
    if (date !== undefined && !isRealDate(date)) throw new Error("Choose the invoice date.");
    for (const [line, hours, description] of changes) {
      if (hours !== line.hours || description !== line.description) line.edited = true;
      line.hours = hours;
      line.description = description;
    }
    if (note !== undefined) invoice.note = String(note).trim();
    if (date !== undefined) {
      invoice.date = date;
      invoice.dueDate = addDays(date, PAYMENT_DAYS);
    }
    recalc(invoice);
    save();
    return invoice;
  }

  function removeLine(id, lineId) {
    const invoice = needDraft(id);
    const line = invoice.lines.find((l) => l.id === lineId);
    if (!line) return invoice;
    if (invoice.lines.length === 1) throw new Error("An invoice needs at least one day. Discard the draft instead.");
    invoice.lines = invoice.lines.filter((l) => l !== line);
    setEntries([line.entryId], "");
    recalc(invoice);
    save();
    return invoice;
  }

  // Throwing away a replacement puts the original back as sent.
  function discardDraft(id) {
    const invoice = needDraft(id);
    state.invoices.splice(state.invoices.indexOf(invoice), 1);
    const original = invoice.replaces ? find(invoice.replaces) : null;
    if (original && original.status === "replaced") {
      original.status = "sent";
      delete original.replacedBy;
      setEntries(original.lines.map((line) => line.entryId), original.id);
    } else {
      setEntries(invoice.lines.map((line) => line.entryId), "");
    }
    save();
  }

  return { find, setEntries, getSettings, saveSettings, listInvoices, createDraft, updateDraft, removeLine, discardDraft };
}
