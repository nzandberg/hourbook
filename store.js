import { isValidEmail, parseHours } from "./logic.js";
import { createDraftOps } from "./invoice-drafts.js";
import { createStatusOps } from "./invoice-status.js";
import { describe as describeEntry, recalc } from "./invoice.js";

const STORAGE_KEY = "worklog.v1";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function defaultId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyState() {
  return { customers: [], entries: [], invoices: [], settings: {}, deletedPending: [], sheetUrl: "" };
}

// Keeps Customers (with their Sites) and Entries in the given storage. Every change is saved straight away.
export function createStore(storage, makeId = defaultId, now = () => new Date().toISOString()) {
  let state = load();

  function load() {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return emptyState();
      const parsed = JSON.parse(raw);
      return {
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        settings: parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {},
        deletedPending: Array.isArray(parsed.deletedPending) ? parsed.deletedPending : [],
        sheetUrl: typeof parsed.sheetUrl === "string" ? parsed.sheetUrl : "",
      };
    } catch {
      return emptyState();
    }
  }

  function save() {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function findCustomer(customerId) {
    return state.customers.find((customer) => customer.id === customerId);
  }

  function addCustomer({ name, email, rate }) {
    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("Enter the customer's name.");
    if (!isValidEmail(email)) throw new Error("Enter the customer's billing email.");
    const hourlyRate = Number(String(rate ?? "").trim().replace(",", "."));
    if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) throw new Error("Enter the hourly rate, for example 55.");
    if (state.customers.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error("That customer is already in the list.");
    }
    const customer = { id: makeId(), name: cleanName, email: String(email).trim(), rate: hourlyRate, sites: [] };
    state.customers.push(customer);
    save();
    return customer;
  }

  // Changes a customer's details. Days already logged keep the rate they were logged at.
  function updateCustomer(customerId, { name, email, rate }) {
    const customer = findCustomer(customerId);
    if (!customer) throw new Error("Choose a customer first.");
    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("Enter the customer's name.");
    if (!isValidEmail(email)) throw new Error("Enter the customer's billing email.");
    const hourlyRate = Number(String(rate ?? "").trim().replace(",", "."));
    if (!Number.isFinite(hourlyRate) || hourlyRate <= 0) throw new Error("Enter the hourly rate, for example 55.");
    if (state.customers.some((c) => c.id !== customerId && c.name.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error("That customer is already in the list.");
    }
    Object.assign(customer, { name: cleanName, email: String(email).trim(), rate: hourlyRate });
    save();
    return customer;
  }

  // Only a customer with no days and no invoices can be removed.
  function removeCustomer(customerId) {
    const customer = findCustomer(customerId);
    if (!customer) throw new Error("Choose a customer first.");
    if (state.entries.some((e) => e.customerId === customerId) || state.invoices.some((i) => i.customerId === customerId)) {
      throw new Error(`${customer.name} has days or invoices, so it can't be removed.`);
    }
    state.customers = state.customers.filter((c) => c.id !== customerId);
    save();
  }

  function addSite(customerId, address) {
    const customer = findCustomer(customerId);
    if (!customer) throw new Error("Choose a customer first.");
    const cleanAddress = String(address || "").trim();
    if (!cleanAddress) throw new Error("Enter the site address.");
    if (customer.sites.some((s) => s.address.toLowerCase() === cleanAddress.toLowerCase())) {
      throw new Error("That site is already in the list.");
    }
    const site = { id: makeId(), address: cleanAddress };
    customer.sites.push(site);
    save();
    return site;
  }

  function addEntry({ customerId, siteId = "", date, from = "", to = "", breakMinutes = 0, hours, note = "" }) {
    const customer = findCustomer(customerId);
    if (!customer) throw new Error("Choose a customer.");
    if (!DATE_PATTERN.test(date || "")) throw new Error("Choose the date.");
    if (siteId && !customer.sites.some((s) => s.id === siteId)) throw new Error("That site belongs to another customer.");
    if ((from && !to) || (!from && to)) throw new Error("Enter both From and To, or leave both empty.");
    const lunch = Number(breakMinutes || 0);
    if (!Number.isInteger(lunch) || lunch < 0 || lunch > 600) throw new Error("Choose the break length.");
    const worked = parseHours(hours);
    if (worked === null) throw new Error("Enter the hours worked, for example 5.5.");
    const entry = {
      id: makeId(),
      customerId,
      siteId: siteId || "",
      date,
      from: from || "",
      to: to || "",
      breakMinutes: lunch,
      hours: worked,
      rate: customer.rate,
      note: String(note || "").trim(),
      createdAt: now(),
      sentAt: "",
    };
    state.entries.push(entry);
    save();
    return entry;
  }

  // Newest day first. Two entries on the same day: the later one saved comes first.
  function listEntries() {
    return [...state.entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  // Entries that are not in the Google Sheet yet, oldest first.
  function pendingEntries() {
    return state.entries.filter((entry) => !entry.sentAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  function markSent(ids) {
    const wanted = new Set(ids);
    let changed = 0;
    for (const entry of state.entries) {
      if (wanted.has(entry.id) && !entry.sentAt) {
        entry.sentAt = now();
        changed += 1;
      }
    }
    if (changed) save();
    return changed;
  }

  // While an invoice is still a draft, Jamie's changes to a day flow into its line. A line Richard edited himself is left alone.
  function refreshDraftLines(entry) {
    const invoice = state.invoices.find((i) => i.id === entry.invoiceId);
    if (!invoice || invoice.status !== "draft") return;
    for (const line of invoice.lines) {
      if (line.entryId !== entry.id || line.edited) continue;
      line.hours = entry.hours;
      line.date = entry.date;
      line.description = describeEntry(entry);
    }
    recalc(invoice);
  }

  // The sheet's own address, so the review email can link to it.
  const getSheetUrl = () => state.sheetUrl || "";
  function setSheetUrl(url) {
    if (typeof url === "string" && url !== state.sheetUrl) {
      state.sheetUrl = url;
      save();
    }
  }

  // Drafts that have gone to Jamie and are not in the sheet's Invoices tab yet.
  const pendingReviews = () => state.invoices.filter((i) => (i.status === "draft" || i.status === "approved") && i.reviewSent && !i.reviewBackedUpAt);
  function confirmReviews(ids) {
    const done = new Set(ids);
    for (const invoice of state.invoices) if (done.has(invoice.id)) invoice.reviewBackedUpAt = now();
    if (done.size) save();
  }

  // The invoice number that belongs in each backed-up day's Invoice column.
  const numberFor = (entry) => state.invoices.find((i) => i.id === entry.invoiceId)?.number || "";
  const pendingEntryInvoices = () =>
    state.entries.filter((e) => e.sentAt && numberFor(e) !== (e.sheetInvoice || "")).map((e) => ({ id: e.id, number: numberFor(e) }));
  function confirmEntryInvoices(marks) {
    for (const mark of marks) {
      const entry = state.entries.find((e) => e.id === mark.id);
      if (entry) entry.sheetInvoice = mark.number;
    }
    if (marks.length) save();
  }

  // Jamie's corrections in the sheet win. Only date, hours and note are taken, and only for days already backed up.
  // A row whose Status says Deleted removes that day here, unless it is already on an invoice.
  function applyCorrections(rows) {
    let changed = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      const entry = state.entries.find((e) => e.id === row?.id);
      if (!entry || !entry.sentAt) continue;
      if (String(row.status ?? "").trim().toLowerCase() === "deleted") {
        if (!entry.invoiceId) {
          state.entries = state.entries.filter((e) => e !== entry);
          changed += 1;
        }
        continue;
      }
      const hours = parseHours(row.hours);
      const date = DATE_PATTERN.test(row.date || "") ? row.date : entry.date;
      const note = String(row.note ?? "").trim();
      const nextHours = hours ?? entry.hours;
      if (nextHours === entry.hours && date === entry.date && note === entry.note) continue;
      entry.hours = nextHours;
      entry.date = date;
      entry.note = note;
      entry.corrected = true;
      refreshDraftLines(entry);
      changed += 1;
    }
    if (changed) save();
    return changed;
  }

  // Removing a day. A day on an invoice cannot be removed, so no invoice ever loses a line behind its back.
  function removeEntry(id) {
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) throw new Error("That day is not there any more.");
    if (entry.invoiceId) {
      const invoice = state.invoices.find((i) => i.id === entry.invoiceId);
      const number = invoice ? ` ${invoice.number}` : "";
      throw new Error(
        invoice?.status === "draft"
          ? `That day is on draft invoice${number}. Take it off the draft first.`
          : `That day is on invoice${number}, which cannot change. Make a replacement invoice instead.`,
      );
    }
    state.entries = state.entries.filter((e) => e !== entry);
    state.deletedPending.push(entry.id);
    save();
    return entry;
  }

  // "Start fresh": removes every day that is not on an invoice. Returns how many.
  function removeUninvoiced() {
    const gone = state.entries.filter((e) => !e.invoiceId);
    if (!gone.length) return 0;
    state.entries = state.entries.filter((e) => e.invoiceId);
    state.deletedPending.push(...gone.map((e) => e.id));
    save();
    return gone.length;
  }

  const pendingDeletes = () => [...state.deletedPending];

  function confirmDeleted(ids) {
    const done = new Set(ids);
    const before = state.deletedPending.length;
    state.deletedPending = state.deletedPending.filter((id) => !done.has(id));
    if (state.deletedPending.length !== before) save();
  }

  // Locked invoices that are not yet saved to Google Drive.
  const pendingInvoices = () => state.invoices.filter((i) => (i.status === "sent" || i.status === "replaced") && !i.backedUpAt);

  function markInvoicesBackedUp(ids) {
    const done = new Set(ids);
    let changed = 0;
    for (const invoice of state.invoices) {
      if (done.has(invoice.id) && !invoice.backedUpAt) {
        invoice.backedUpAt = now();
        changed += 1;
      }
    }
    if (changed) save();
    return changed;
  }

  // The backup link changed. Send again every day that is not on a sent invoice, and every sent invoice,
  // to the new place. Days on sent invoices are left alone: the invoice is what matters once it is sent.
  function resetBackup() {
    const sentInvoice = (entry) => ["sent", "replaced"].includes(state.invoices.find((i) => i.id === entry.invoiceId)?.status);
    let days = 0;
    for (const entry of state.entries) {
      if (entry.sentAt && !sentInvoice(entry)) {
        entry.sentAt = "";
        days += 1;
      }
    }
    for (const invoice of state.invoices) {
      delete invoice.backedUpAt;
      delete invoice.sheetMark;
      delete invoice.reviewBackedUpAt;
    }
    for (const entry of state.entries) delete entry.sheetInvoice;
    save();
    return days;
  }

  // The days to show on the Record tab: not the ones on a paid or archived invoice, which are finished.
  function listVisibleEntries() {
    const hidden = new Set(
      state.invoices.filter((i) => i.closed === "paid" || i.closed === "archived").map((i) => i.id),
    );
    return listEntries().filter((e) => !hidden.has(e.invoiceId));
  }

  // What the sheet's Status column says about each invoice. Paid hides it, Void hides it and frees its days.
  // A row that is not in the sheet never means anything. Clearing Paid brings the invoice back.
  function applyInvoiceStatuses(rows) {
    let changed = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      const invoice = state.invoices.find((i) => i.id === row?.id);
      if (!invoice) continue;
      const word = String(row.status ?? "").trim().toLowerCase();
      // A draft that has gone to Jamie is approved by picking Approved in the sheet.
      if (invoice.status === "draft" && invoice.reviewSent) {
        if (word === "approved" && !invoice.clearApproval) {
          invoice.status = "approved";
          invoice.approvedAt = now();
          invoice.approvedBy = "Jamie";
          changed += 1;
        }
        continue;
      }
      if (invoice.status !== "sent") continue;
      if (word === "void" && invoice.closed !== "void") {
        invoice.closed = "void";
        invoice.closedAt = now();
        drafts.setEntries(invoice.lines.map((line) => line.entryId), "");
        changed += 1;
      } else if (word === "paid" && invoice.closed !== "paid" && invoice.closed !== "void") {
        invoice.closed = "paid";
        invoice.closedAt = now();
        changed += 1;
      } else if (word === "" && invoice.closed === "paid") {
        delete invoice.closed;
        delete invoice.closedAt;
        changed += 1;
      }
    }
    if (changed) save();
    return changed;
  }

  // Archived by Richard goes in the sheet's Status column so Jamie can see it. Un-archiving clears it again.
  const wantedMark = (invoice) => (invoice.closed === "archived" ? "Archived by Richard" : "");
  const pendingInvoiceMarks = () =>
    state.invoices
      .filter((i) => i.backedUpAt && i.status === "sent" && wantedMark(i) !== (i.sheetMark || ""))
      .map((i) => ({ id: i.id, status: wantedMark(i) }))
      .concat(state.invoices.filter((i) => i.clearApproval && i.reviewBackedUpAt).map((i) => ({ id: i.id, status: "" })));

  function confirmInvoiceMarks(marks) {
    for (const mark of marks) {
      const invoice = state.invoices.find((i) => i.id === mark.id);
      if (invoice) {
        invoice.sheetMark = mark.status;
        if (mark.status === "") delete invoice.clearApproval;
      }
    }
    if (marks.length) save();
  }

  // For go-live: removes every day and invoice on this phone. Settings, customers and the backup link stay.
  // Nothing is sent to the sheet, so numbering starts again at 2027-001.
  function clearAllData() {
    const result = { days: state.entries.length, invoices: state.invoices.length };
    state.entries = [];
    state.invoices = [];
    state.deletedPending = [];
    save();
    return result;
  }

  // The customer on the most recently saved day. With no days yet, the customer added last.
  function defaultCustomerId() {
    let latest = null;
    for (const entry of state.entries) {
      if (findCustomer(entry.customerId) && (!latest || entry.createdAt >= latest.createdAt)) latest = entry;
    }
    if (latest) return latest.customerId;
    return state.customers.length ? state.customers[state.customers.length - 1].id : "";
  }

  // The break from the most recently saved day that had times, so a usual lunch is already chosen.
  function defaultBreakMinutes() {
    let latest = null;
    for (const entry of state.entries) {
      if (entry.from && entry.to && (!latest || entry.createdAt >= latest.createdAt)) latest = entry;
    }
    return latest?.breakMinutes || 0;
  }

  function requestReview(id) {
    const invoice = state.invoices.find((i) => i.id === id);
    if (invoice && invoice.status === "draft" && !invoice.reviewSent) {
      invoice.reviewSent = true;
      save();
    }
  }

  const drafts = createDraftOps({ state, save, makeId, now, findCustomer });
  const status = createStatusOps({ state, save, makeId, now, find: drafts.find, setEntries: drafts.setEntries });

  return {
    listCustomers: () => [...state.customers].sort((a, b) => a.name.localeCompare(b.name)),
    getCustomer: findCustomer,
    defaultCustomerId,
    defaultBreakMinutes,
    addCustomer,
    updateCustomer,
    removeCustomer,
    addSite,
    addEntry,
    listEntries,
    pendingEntries,
    listVisibleEntries,
    applyInvoiceStatuses,
    pendingInvoiceMarks,
    confirmInvoiceMarks,
    clearAllData,
    markSent,
    removeEntry,
    removeUninvoiced,
    pendingDeletes,
    confirmDeleted,
    pendingInvoices,
    markInvoicesBackedUp,
    resetBackup,
    applyCorrections,
    getSheetUrl,
    setSheetUrl,
    pendingReviews,
    confirmReviews,
    pendingEntryInvoices,
    confirmEntryInvoices,
    requestReview,
    getSettings: drafts.getSettings,
    saveSettings: drafts.saveSettings,
    listInvoices: drafts.listInvoices,
    getInvoice: drafts.find,
    createDraft: drafts.createDraft,
    updateDraft: drafts.updateDraft,
    removeLine: drafts.removeLine,
    discardDraft: drafts.discardDraft,
    ...status,
  };
}
