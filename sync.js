// Sends days to the Google Sheet and reads back Jamie's corrections.
// A day is "backed up" only once the sheet has said it has it. If anything fails, the day stays waiting and is retried.

export function createSync({ store, getUrl, fetchFn = (...args) => fetch(...args), onChange = () => {}, timeoutMs = 15000 }) {
  let running = null;
  let again = false;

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

  async function request(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(url, { ...options, signal: controller.signal });
      if (!response.ok) throw new Error(`The sheet answered ${response.status}.`);
      const data = await response.json();
      if (!data || data.ok !== true) throw new Error(data?.error || "The sheet did not accept that.");
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function push(url) {
    const pending = store.pendingEntries();
    if (!pending.length) return;
    const data = await request(url, {
      method: "POST",
      // text/plain keeps this a "simple" request, so the browser does not need Google's permission first.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ entries: pending.map(rowFor) }),
      redirect: "follow",
    });
    store.markSent(Array.isArray(data.saved) ? data.saved : []);
  }

  async function pull(url) {
    const data = await request(`${url}${url.includes("?") ? "&" : "?"}action=list`, { method: "GET", redirect: "follow" });
    store.applyCorrections(data.rows);
  }

  async function runOnce() {
    const url = getUrl();
    if (!url) return { status: "not-connected" };
    try {
      await push(url);
    } catch (error) {
      return { status: "waiting", error: error.message };
    }
    try {
      await pull(url);
    } catch (error) {
      return { status: "backed-up", error: error.message };
    }
    return { status: "backed-up" };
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

  return { run };
}
