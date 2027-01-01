// The Settings tab: the details that go on every invoice, kept on this phone only.
import { parseBackupInput } from "./logic.js";
import { $, showMessage } from "./ui-common.js";

const FIELDS = ["businessName", "businessAddress", "businessEmail", "paymentLines", "contactLine", "jamieEmail"];

// `sheet` reads, saves and clears the Google Sheet address. onSheetChanged runs after it changes.
export function initSettings({ store, sheet, sync, onSaved, onSheetChanged, onCleared }) {
  const message = $("settings-message");
  const sheetMessage = $("sheet-message");
  const input = (key) => $(`set-${key}`);

  function load() {
    const settings = store.getSettings();
    for (const key of FIELDS) input(key).value = settings[key];
  }

  $("settings-save").addEventListener("click", () => {
    try {
      store.saveSettings(Object.fromEntries(FIELDS.map((key) => [key, input(key).value])));
      load();
      showMessage(message, "Saved.");
      onSaved();
    } catch (error) {
      showMessage(message, error.message, true);
    }
  });

  // Shows only the end of the address. The whole address works like a password, so it is never displayed.
  function showSheetStatus() {
    const url = sheet.get();
    $("sheet-status").textContent = url
      ? `Connected. Days back up to the sheet. The link ends in …${url.split("/").slice(-2)[0].slice(-6)}`
      : "Not connected. Days are only kept on this phone.";
  }

  $("sheet-connect").addEventListener("click", async () => {
    const url = parseBackupInput($("set-sheetLink").value);
    if (!url) return showMessage(sheetMessage, "That is not the backup link. Paste the whole link Jamie sent.", true);
    showMessage(sheetMessage, "Checking the link…");
    const result = await sync.check(url);
    if (!result.ok) {
      // Nothing is saved, so the phone never claims a link that does not work.
      return showMessage(sheetMessage, `Not connected. ${result.error}`, true);
    }
    const changed = sheet.get() && sheet.get() !== url;
    sheet.set(url);
    // A different sheet has none of the old days, so send the unsent ones there again.
    const resent = changed ? store.resetBackup() : 0;
    $("set-sheetLink").value = "";
    showSheetStatus();
    const old = result.version < 3 ? " The script is an older version: ask Jamie to update it so invoices and removed days are saved." : "";
    showMessage(sheetMessage, `Connected and working.${resent ? ` ${resent} ${resent === 1 ? "day" : "days"} will be sent to the new sheet.` : ""}${old}`, old !== "");
    onSheetChanged();
  });

  $("start-fresh").addEventListener("click", () => {
    const freshMessage = $("fresh-message");
    if (!window.confirm("Delete every day that is not on an invoice yet? This cannot be undone. Days on invoices stay.")) return;
    const count = store.removeUninvoiced();
    showMessage(freshMessage, count ? `Deleted ${count} ${count === 1 ? "day" : "days"}.` : "There were no unbilled days to delete.");
    onSheetChanged();
  });

  $("clear-all").addEventListener("click", () => {
    const message = $("clear-message");
    const ok = window.confirm(
      "Delete ALL days and ALL invoices on this phone?\n\nInvoice numbering will start again at 2027-001.\nYour settings, customers and backup link stay.\nNothing is changed in Google.\n\nThis cannot be undone.",
    );
    if (!ok) return;
    const result = store.clearAllData();
    showMessage(message, `Deleted ${result.days} ${result.days === 1 ? "day" : "days"} and ${result.invoices} ${result.invoices === 1 ? "invoice" : "invoices"}. The next invoice will be 2027-001.`);
    onSheetChanged();
    if (onCleared) onCleared();
  });

  $("sheet-disconnect").addEventListener("click", () => {
    if (!sheet.get()) return showMessage(sheetMessage, "Nothing to disconnect.");
    if (!window.confirm("Stop backing up to the sheet? Days already in the sheet stay there.")) return;
    sheet.clear();
    showSheetStatus();
    showMessage(sheetMessage, "Disconnected.");
    onSheetChanged();
  });

  const loadAll = () => {
    load();
    showSheetStatus();
  };
  loadAll();
  return { load: loadAll };
}
