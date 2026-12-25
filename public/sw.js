// StaffScout's service worker: shows reminders. It keeps no copies of pages or data, so nothing
// private stays on a shared phone, and there is no fetch handler on purpose.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let note = {};
  try {
    note = e.data?.json() ?? {};
  } catch {}
  e.waitUntil(self.registration.showNotification(note.title || "StaffScout", {
    body: note.body || "You have something new.",
    icon: "/brand/icon-192.png",
    tag: "daily", // replaces yesterday's instead of stacking up
    data: { url: note.url },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // Only ever a page of this site.
  const path = String(e.notification.data?.url ?? "");
  const url = new URL(/^\/(?!\/)/.test(path) ? path : "/dashboard", self.location.origin);
  e.waitUntil((async () => {
    if (url.origin !== self.location.origin) return;
    const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))[0];
    if (!open) return self.clients.openWindow(url.href);
    await open.focus();
    return open.navigate(url.href).catch(() => self.clients.openWindow(url.href));
  })());
});
