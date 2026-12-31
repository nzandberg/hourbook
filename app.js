import { formatDay, formatHours, parseSetupLink, stepHours, todayISO } from "./logic.js";
import { createStore } from "./store.js";
import { createSync } from "./sync.js";
import { timesHint, workedHours } from "./times.js";
import { initInvoices } from "./ui-invoices.js";
import { initSettings } from "./ui-settings.js";

const SHEET_KEY = "worklog.sheetUrl";
const store = createStore(window.localStorage);
const $ = (id) => document.getElementById(id);

// Jamie's setup link carries the sheet address after "#sheet=". Keep it once, then tidy the address bar.
const linkedUrl = parseSetupLink(window.location.hash);
if (linkedUrl) {
  window.localStorage.setItem(SHEET_KEY, linkedUrl);
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

const sheet = {
  get: () => window.localStorage.getItem(SHEET_KEY) || "",
  set: (url) => window.localStorage.setItem(SHEET_KEY, url),
  clear: () => window.localStorage.removeItem(SHEET_KEY),
};

const sync = createSync({
  store,
  getUrl: () => sheet.get(),
  onChange: () => {
    renderEntries();
    renderBackupStatus();
  },
});

const invoices = initInvoices({ store, sync, onChange: () => { renderEntries(); renderBackupStatus(); } });
const settings = initSettings({
  store,
  sheet,
  onSaved: () => invoices.refresh(),
  onSheetChanged: () => {
    renderBackupStatus();
    sync.run();
  },
});

// Three tabs. Only one shows at a time.
function showTab(name) {
  for (const tab of document.querySelectorAll(".tab")) {
    const on = tab.dataset.tab === name;
    tab.classList.toggle("active", on);
    tab.setAttribute("aria-pressed", String(on));
    $(`tab-${tab.dataset.tab}`).hidden = !on;
  }
  if (name === "invoices") invoices.refresh();
  if (name === "settings") settings.load();
}
for (const tab of document.querySelectorAll(".tab")) tab.addEventListener("click", () => showTab(tab.dataset.tab));

const els = {
  form: $("entry-form"),
  customer: $("customer"),
  site: $("site"),
  siteField: $("site-field"),
  newSiteButton: $("new-site-button"),
  customerPanel: $("customer-panel"),
  sitePanel: $("site-panel"),
  date: $("date"),
  from: $("from"),
  to: $("to"),
  timesHint: $("times-hint"),
  break: $("break"),
  hours: $("hours"),
  note: $("note"),
  message: $("message"),
  entries: $("entries"),
  empty: $("empty"),
  backup: $("backup-status"),
};

function renderBackupStatus() {
  const connected = Boolean(sheet.get());
  const waiting = store.pendingEntries().length;
  els.backup.className = "";
  if (!connected) {
    els.backup.textContent = "Not backed up yet. Ask Jamie for the setup link.";
    els.backup.className = "warn";
  } else if (waiting) {
    els.backup.textContent = `${waiting} ${waiting === 1 ? "day" : "days"} waiting to back up. It sends when you have signal.`;
    els.backup.className = "warn";
  } else {
    els.backup.textContent = "All days are backed up.";
    els.backup.className = "ok";
  }
}

function say(text, isError = false) {
  els.message.textContent = text;
  els.message.className = isError ? "error" : "ok";
}

function option(value, text) {
  const node = document.createElement("option");
  node.value = value;
  node.textContent = text;
  return node;
}

function renderCustomers(selectId) {
  const customers = store.listCustomers();
  els.customer.replaceChildren(option("", customers.length ? "Choose a customer…" : "No customers yet"));
  for (const customer of customers) els.customer.append(option(customer.id, customer.name));
  // Start on the customer from the most recently saved day, or the one just added.
  els.customer.value = selectId || store.defaultCustomerId();
  renderSites();
}

function renderSites(selectId) {
  const customer = store.getCustomer(els.customer.value);
  els.newSiteButton.hidden = !customer;
  const hasSites = Boolean(customer && customer.sites.length);
  els.siteField.hidden = !hasSites;
  els.site.replaceChildren(option("", "No site"));
  if (hasSites) for (const site of customer.sites) els.site.append(option(site.id, site.address));
  if (selectId) els.site.value = selectId;
}

function renderEntries() {
  const entries = store.listEntries();
  els.empty.hidden = entries.length > 0;
  els.entries.replaceChildren(
    ...entries.map((entry) => {
      const customer = store.getCustomer(entry.customerId);
      const site = customer?.sites.find((s) => s.id === entry.siteId);
      const li = document.createElement("li");

      const top = document.createElement("div");
      top.className = "entry-top";
      const day = document.createElement("strong");
      day.textContent = formatDay(entry.date);
      const hours = document.createElement("span");
      hours.textContent = `${formatHours(entry.hours)} h`;
      top.append(day, hours);

      const who = document.createElement("div");
      who.textContent = [customer?.name ?? "Unknown customer", site?.address].filter(Boolean).join(" · ");

      const state = document.createElement("div");
      state.className = entry.sentAt ? "state done" : "state wait";
      state.textContent = entry.sentAt ? (entry.corrected ? "Backed up · corrected by Jamie" : "Backed up") : "Waiting to back up";

      li.append(top, who, state);
      if (entry.note) {
        const note = document.createElement("div");
        note.className = "note";
        note.textContent = entry.note;
        li.append(note);
      }
      return li;
    }),
  );
}

function showPanel(panel, visible) {
  panel.hidden = !visible;
}

// Customer panel
$("new-customer-button").addEventListener("click", () => {
  showPanel(els.customerPanel, true);
  $("customer-name").focus();
});
$("customer-cancel").addEventListener("click", () => showPanel(els.customerPanel, false));
$("customer-save").addEventListener("click", () => {
  try {
    const customer = store.addCustomer({
      name: $("customer-name").value,
      email: $("customer-email").value,
      rate: $("customer-rate").value,
    });
    for (const id of ["customer-name", "customer-email", "customer-rate"]) $(id).value = "";
    showPanel(els.customerPanel, false);
    renderCustomers(customer.id);
    say(`Added ${customer.name}.`);
  } catch (error) {
    say(error.message, true);
  }
});

// Site panel
$("new-site-button").addEventListener("click", () => {
  showPanel(els.sitePanel, true);
  $("site-address").focus();
});
$("site-cancel").addEventListener("click", () => showPanel(els.sitePanel, false));
$("site-save").addEventListener("click", () => {
  try {
    const site = store.addSite(els.customer.value, $("site-address").value);
    $("site-address").value = "";
    showPanel(els.sitePanel, false);
    renderSites(site.id);
    say("Site added.");
  } catch (error) {
    say(error.message, true);
  }
});

els.customer.addEventListener("change", () => renderSites());

// From and To. Choosing From fills To with the same time, so you only change the end. The hours follow both times.
// Phones differ: some send "input" while a time is picked, others only "change". Both are handled.
let toIsAutomatic = false;

function updateFromTimes() {
  const lunch = Number(els.break.value) || 0;
  els.timesHint.textContent = timesHint(els.from.value, els.to.value, lunch);
  const hours = workedHours(els.from.value, els.to.value, lunch);
  if (hours !== null) els.hours.value = String(hours);
}
function onFromChanged() {
  if (els.from.value && (!els.to.value || toIsAutomatic)) {
    els.to.value = els.from.value;
    toIsAutomatic = true;
  }
  updateFromTimes();
}
function onToChanged() {
  toIsAutomatic = false;
  updateFromTimes();
}
for (const type of ["input", "change"]) {
  els.from.addEventListener(type, onFromChanged);
  els.to.addEventListener(type, onToChanged);
  els.break.addEventListener(type, updateFromTimes);
}
$("hours-up").addEventListener("click", () => (els.hours.value = String(stepHours(els.hours.value, 0.5))));
$("hours-down").addEventListener("click", () => {
  const next = stepHours(els.hours.value, -0.5);
  els.hours.value = next > 0 ? String(next) : "";
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const entry = store.addEntry({
      customerId: els.customer.value,
      siteId: els.site.value,
      date: els.date.value,
      from: els.from.value,
      to: els.to.value,
      breakMinutes: els.break.value,
      hours: els.hours.value,
      note: els.note.value,
    });
    for (const field of [els.from, els.to, els.hours, els.note]) field.value = "";
    els.break.value = String(store.defaultBreakMinutes());
    toIsAutomatic = false;
    els.timesHint.textContent = "";
    renderEntries();
    renderBackupStatus();
    say(`Saved ${formatHours(entry.hours)} hours for ${store.getCustomer(entry.customerId).name}.`);
    sync.run();
  } catch (error) {
    say(error.message, true);
  }
});

els.date.value = todayISO();
els.break.value = String(store.defaultBreakMinutes());
renderCustomers();
renderEntries();
renderBackupStatus();

// Try to back up whenever the app opens, comes back to the front, or the signal returns.
sync.run();
window.addEventListener("online", () => sync.run());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") sync.run();
});

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register("sw.js").catch(() => {});
  // When a new version takes over, reload once so it shows straight away.
  // Skipped on the very first install, and while something is half typed in.
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded || els.hours.value || els.note.value) return;
    reloaded = true;
    window.location.reload();
  });
}
