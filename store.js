import { isValidEmail, parseHours } from "./logic.js";
import { createDraftOps } from "./invoice-drafts.js";
import { createStatusOps } from "./invoice-status.js";

const STORAGE_KEY = "worklog.v1";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function defaultId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function emptyState() {
  return { customers: [], entries: [], invoices: [], settings: {} };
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

  // Jamie's corrections in the sheet win. Only date, hours and note are taken, and only for days already backed up.
  function applyCorrections(rows) {
    let changed = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
      const entry = state.entries.find((e) => e.id === row?.id);
      if (!entry || !entry.sentAt) continue;
      const hours = parseHours(row.hours);
      const date = DATE_PATTERN.test(row.date || "") ? row.date : entry.date;
      const note = String(row.note ?? "").trim();
      const nextHours = hours ?? entry.hours;
      if (nextHours === entry.hours && date === entry.date && note === entry.note) continue;
      entry.hours = nextHours;
      entry.date = date;
      entry.note = note;
      entry.corrected = true;
      changed += 1;
    }
    if (changed) save();
    return changed;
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

  const drafts = createDraftOps({ state, save, makeId, now, findCustomer });
  const status = createStatusOps({ state, save, makeId, now, find: drafts.find, setEntries: drafts.setEntries });

  return {
    listCustomers: () => [...state.customers].sort((a, b) => a.name.localeCompare(b.name)),
    getCustomer: findCustomer,
    defaultCustomerId,
    defaultBreakMinutes,
    addCustomer,
    addSite,
    addEntry,
    listEntries,
    pendingEntries,
    markSent,
    applyCorrections,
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
