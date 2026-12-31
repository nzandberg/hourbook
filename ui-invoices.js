// The Invoices tab: make an invoice for everything not yet invoiced, and open any invoice.
import { addDays, formatAmount, uninvoicedRange } from "./invoice.js";
import { previewText } from "./invoice-preview.js";
import { todayISO } from "./logic.js";
import { $, h, option, showMessage } from "./ui-common.js";
import { renderInvoiceDetail, statusLabel } from "./ui-invoice-detail.js";

export function initInvoices({ store, sync, onChange }) {
  const message = $("inv-message");
  let openId = "";

  // Starts on the customer from the most recently saved day.
  function fillCustomers() {
    const customers = store.listCustomers();
    $("inv-customer").replaceChildren(option("", customers.length ? "Choose a customer…" : "Add a customer on the Record tab first"));
    for (const customer of customers) $("inv-customer").append(option(customer.id, customer.name));
    $("inv-customer").value = store.defaultCustomerId();
  }

  // From the oldest day not yet invoiced to today. With nothing waiting, the last two weeks.
  function fillDates() {
    const today = todayISO();
    const range = uninvoicedRange(store.listEntries(), $("inv-customer").value, today);
    $("inv-from").value = range ? range.from : addDays(today, -13);
    $("inv-to").value = range ? range.to : today;
    $("inv-date").value = today;
  }

  function renderPreview() {
    $("inv-preview").textContent = previewText({
      entries: store.listEntries(),
      customer: store.getCustomer($("inv-customer").value),
      from: $("inv-from").value,
      to: $("inv-to").value,
    });
  }

  $("inv-customer").addEventListener("change", () => {
    fillDates();
    renderPreview();
  });
  for (const id of ["inv-from", "inv-to"]) {
    for (const type of ["input", "change"]) $(id).addEventListener(type, renderPreview);
  }

  function renderList() {
    const invoices = store.listInvoices();
    $("inv-empty").hidden = invoices.length > 0;
    $("inv-list").replaceChildren(
      ...invoices.map((invoice) =>
        h("li", {}, h("button", { type: "button", className: "inv-item", onclick: () => open(invoice.id) },
          h("span", { className: "entry-top" }, h("strong", {}, invoice.number), h("span", {}, `$${formatAmount(invoice.totalCents)}`)),
          h("span", {}, invoice.customerName), h("span", { className: `badge ${invoice.status}` }, statusLabel(invoice.status))))),
    );
  }

  function show(listVisible) {
    $("inv-list-view").hidden = !listVisible;
    $("inv-detail").hidden = listVisible;
  }

  function open(id) {
    const invoice = store.getInvoice(id);
    if (!invoice) return refresh();
    openId = id;
    show(false);
    renderInvoiceDetail({
      store, invoice, box: $("inv-detail"),
      onBack: () => { openId = ""; refresh(); },
      onChange: (result) => {
        onChange();
        if (result === "gone") { openId = ""; refresh(); } else open(typeof result === "object" && result?.id ? result.id : id);
      },
    });
  }

  function refresh() {
    fillCustomers();
    fillDates();
    renderPreview();
    renderList();
    if (openId && store.getInvoice(openId)) open(openId);
    else { openId = ""; show(true); }
  }

  $("inv-make").addEventListener("click", async () => {
    const button = $("inv-make");
    button.disabled = true;
    showMessage(message, "Checking for corrections from Jamie…");
    try {
      await sync.run();
      const draft = store.createDraft({ customerId: $("inv-customer").value, from: $("inv-from").value, to: $("inv-to").value, date: $("inv-date").value });
      const waiting = store.pendingEntries().length;
      showMessage(message, waiting ? `${waiting} ${waiting === 1 ? "day is" : "days are"} not backed up yet, so Jamie's corrections may be missing.` : "");
      onChange();
      renderList();
      open(draft.id);
    } catch (error) {
      showMessage(message, error.message, true);
      message.scrollIntoView?.({ block: "center" });
    } finally {
      button.disabled = false;
    }
  });

  return { refresh };
}
