// Hands the invoice PDF to the phone's share menu so Richard can pick his email app.
// On a computer, which has no file sharing, it saves the PDF and opens the email program instead.

export function pdfBytes(text) {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

// Must be called straight from a tap. iPhones refuse to share if anything slow runs first.
export async function shareDocument({
  bytes, name, title, text, to = "",
  nav = globalThis.navigator, doc = globalThis.document, urlApi = globalThis.URL,
  openUrl = (url) => { globalThis.location.href = url; },
}) {
  const file = new File([bytes], name, { type: "application/pdf" });
  if (nav?.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text });
      return { method: "share" };
    } catch (error) {
      if (error?.name === "AbortError") return { method: "cancelled" };
      throw error;
    }
  }
  if (urlApi?.createObjectURL && doc) {
    const link = doc.createElement("a");
    link.href = urlApi.createObjectURL(file);
    link.download = name;
    doc.body.append(link);
    link.click();
    link.remove();
  }
  const mailto = `mailto:${to}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
  openUrl(mailto);
  return { method: "download", mailto };
}
