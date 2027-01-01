// Builds the PDF and email for an invoice and hands them to the phone's share menu.
import { customerEmail, reviewEmail } from "./invoice-text.js";
import { buildPdf } from "./pdf.js";
import { pdfSettings } from "./settings.js";
import { pdfBytes, shareDocument } from "./share.js";
import { showMessage } from "./ui-common.js";

// Must start straight from the tap, so the phone allows its share menu.
export async function shareInvoice({ store, invoiceId, kind, message, beforeShare = () => {}, onReview = () => {}, share = shareDocument }) {
  try {
    beforeShare();
    if (kind === "review") store.requestReview(invoiceId);
    const invoice = store.getInvoice(invoiceId);
    const settings = { ...store.getSettings(), sheetUrl: store.getSheetUrl() };
    const mail = kind === "review" ? reviewEmail(invoice, settings) : customerEmail(invoice, settings);
    const to = kind === "review" ? settings.jamieEmail : invoice.customerEmail;
    const sharing = share({
      bytes: pdfBytes(buildPdf(invoice, pdfSettings(settings))),
      name: `Invoice ${invoice.number}.pdf`,
      title: mail.subject,
      text: mail.text,
      to,
    });
    // Start the share directly from the tap, then queue the review row for backup.
    if (kind === "review") onReview();
    const result = await sharing;
    if (result.method === "cancelled") return showMessage(message, "Nothing was sent.");
    const who = kind === "review" ? "Jamie" : invoice.customerName;
    showMessage(
      message,
      result.method === "share" ? `Choose your email app and send it to ${who}.` : `The PDF was saved. Attach it to the email to ${who}.`,
    );
  } catch (error) {
    showMessage(message, error.message, true);
  }
}
