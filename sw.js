// Keeps the app opening with no signal. Change CACHE when any file in the list changes.
const CACHE = "worklog-shell-v22";
const FILES = [
  "./",
  "index.html",
  "guide.html",
  "guide-flow.png",
  "guide-status.png",
  "styles.css",
  "app.js",
  "logic.js",
  "store.js",
  "sync.js",
  "settings.js",
  "invoice.js",
  "invoice-text.js",
  "invoice-preview.js",
  "times.js",
  "invoice-drafts.js",
  "invoice-status.js",
  "pdf.js",
  "pdf-file.js",
  "pdf-text.js",
  "share.js",
  "ui-common.js",
  "ui-invoices.js",
  "ui-invoice-detail.js",
  "ui-invoice-actions.js",
  "ui-invoice-share.js",
  "ui-settings.js",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's 10-minute copy, so the new cache never holds old files.
  const fresh = (file) =>
    fetch(new Request(file, { cache: "reload" })).then((response) => {
      if (!response.ok) throw new Error(`Could not load ${file}`);
      return caches.open(CACHE).then((cache) => cache.put(file, response));
    });
  event.waitUntil(Promise.all(FILES.map(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  // Only our own files come from the cache. Calls to Google always go to the network.
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
