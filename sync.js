// Sends days to the Google Sheet, tells it which days were removed, saves locked invoices to Google Drive,
// and reads back Jamie's corrections.
// A day is "backed up" only once the sheet has said it has it. If anything fails, it stays waiting and is retried.

// `makePdf(invoice)` returns the invoice as a PDF string. Without it, invoices are not sent.
export function createSync({ store, getUrl, makePdf = null, fetchFn = (...args) => fetch(...args), onChange = () => {}, timeoutMs = 15000 }) {
  let running = null;
  let again = false;
  let last = null;

  function rowFor(entry) {
    const customer = store.getCustomer(entry.customerId);
    const site = customer?.sites.find((s) => s.id === entry.siteId);
    return {
      id: entry.id,
      date: entry.date,
      customer: customer?.name ?? "",
      site: site?.address ?? "",
      from: entry.from,
      to: entry.to,
      hours: entry.hours,
      note: entry.note,
      saved: entry.createdAt,
    };
  }

  function invoiceRow(invoice) {
    return {
      id: invoice.id,
      number: invoice.number,
      date: invoice.date,
      customer: invoice.customerName,
      hours: invoice.hours,
      total: invoice.totalCents / 100,
      status: invoice.status,
      sentOn: invoice.sentOn || "",
      name: `Invoice ${invoice.number}.pdf`,
      pdf: btoa(makePdf(invoice)),
    };
  }

  const reviewRow = (invoice) => ({ id: invoice.id, number: invoice.number, date: invoice.date, customer: invoice.customerName, hours: invoice.hours, total: invoice.totalCents / 100 });

  async function request(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`The sheet answered ${response.status}.`);
      let data;
      try {
        data = await response.json();
      } catch {
        // Google answers with a sign-in page when the script is not set to "Anyone".
        throw new Error("Google asked for a sign-in, so the script is not set to Who has access: Anyone.");
      }
      if (!data || data.ok !== true) throw new Error(data?.error || "The sheet did not accept that.");
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  // Asks the script who it is, so Connect can say whether the link really works.
  async function check(url) {
    try {
      const data = await request(url, { method: "GET", redirect: "follow" });
      if (data.app !== "worklog") return { ok: false, error: "That address answered, but it is not the Worklog script." };
      return { ok: true, version: Number(data.version) || 1 };
    } catch (error) {
      const text = error.name === "AbortError" ? "Google did not answer in time. Check the signal and try again." : error.message;
      return { ok: false, error: text };
    }
  }

  async function push(url) {
    const entries = store.pendingEntries();
    const deleted = store.pendingDeletes();
    const invoices = makePdf ? store.pendingInvoices() : [];
    const marks = store.pendingInvoiceMarks();
    const reviews = store.pendingReviews();
    const entryInvoices = store.pendingEntryInvoices();
    if (!entries.length && !deleted.length && !invoices.length && !marks.length && !reviews.length && !entryInvoices.length) return {};
    const data = await request(url, {
      method: "POST",
      // text/plain keeps this a "simple" request, so the browser does not need Google's permission first.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ entries: entries.map(rowFor), deleted, invoices: invoices.map(invoiceRow), invoiceMarks: marks, reviews: reviews.map(reviewRow), entryInvoices }),
      redirect: "follow",
    });
    store.markSent(Array.isArray(data.saved) ? data.saved : []);
    if (Array.isArray(data.deleted)) store.confirmDeleted(data.deleted);
    if (Array.isArray(data.invoices)) store.markInvoicesBackedUp(data.invoices);
    // The script confirms marks by invoice id, so match them back to what was sent (the id and the word).
    if (Array.isArray(data.marked)) store.confirmInvoiceMarks(marks.filter((m) => data.marked.includes(m.id)));
    if (Array.isArray(data.reviewed)) store.confirmReviews(data.reviewed);
    if (Array.isArray(data.numbered)) store.confirmEntryInvoices(entryInvoices.filter((m) => data.numbered.includes(m.id)));
    // An old script ignores removed days, invoices and marks, and never says so.
    if (((deleted.length || invoices.length) && data.deleted === undefined) || (marks.length && data.marked === undefined) ||
        (reviews.length && data.reviewed === undefined) || (entryInvoices.length && data.numbered === undefined)) {
      return { warning: "The Google script is out of date, so some changes were not saved. Ask Jamie to update it." };
    }
    if (data.invoiceError) return { warning: `Invoices could not be saved to Google Drive: ${data.invoiceError}` };
    return {};
  }

  async function pull(url) {
    const data = await request(`${url}${url.includes("?") ? "&" : "?"}action=list`, { method: "GET", redirect: "follow" });
    store.applyCorrections(data.rows);
    store.setSheetUrl(data.sheetUrl);
    // Paid or Void typed in the sheet. An older script sends no invoice list, so nothing happens.
    if (Array.isArray(data.invoices)) store.applyInvoiceStatuses(data.invoices);
  }

  async function runOnce() {
    const url = getUrl();
    if (!url) return { status: "not-connected" };
    let warning = "";
    try {
      warning = (await push(url)).warning || "";
    } catch (error) {
      return { status: "waiting", error: error.name === "AbortError" ? "Google did not answer in time." : error.message };
    }
    try {
      await pull(url);
    } catch (error) {
      return { status: "backed-up", error: error.message, warning };
    }
    return warning ? { status: "backed-up", warning } : { status: "backed-up" };
  }

  // Only one run at a time. A call while one is running asks for one more run straight after it,
  // so a day saved mid-backup is never left waiting. Both callers get the same promise.
  function run() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        let result;
        do {
          again = false;
          result = await runOnce();
          last = result;
        } while (again);
        return result;
      } finally {
        // Runs in the same step as the check above, so a call can never slip in between
        // "no more to send" and "not running", which would leave a saved day waiting.
        running = null;
        onChange();
      }
    })();
    return running;
  }

  return { run, check, last: () => last };
}
