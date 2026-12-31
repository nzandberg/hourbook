// The Settings tab: the details that go on every invoice, kept on this phone only.
import { parseBackupInput } from "./logic.js";
import { $, showMessage } from "./ui-common.js";

const FIELDS = ["businessName", "businessAddress", "businessEmail", "paymentLines", "contactLine", "jamieEmail"];

// `sheet` reads, saves and clears the Google Sheet address. onSheetChanged runs after it changes.
export function initSettings({ store, sheet, onSaved, onSheetChanged }) {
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

  $("sheet-connect").addEventListener("click", () => {
    const url = parseBackupInput($("set-sheetLink").value);
    if (!url) return showMessage(sheetMessage, "That is not the backup link. Paste the whole link Jamie sent.", true);
    sheet.set(url);
    $("set-sheetLink").value = "";
    showSheetStatus();
    showMessage(sheetMessage, "Connected. Your days will back up now.");
    onSheetChanged();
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
