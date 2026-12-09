self.addEventListener("push", event => {
  if (!event.data) return;
  const { title, body, workspace, category } = event.data.json();
  event.waitUntil(self.registration.showNotification(title || "AmarMess", {
    body, icon: "/amarmess-192.png", data: { workspace, category },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const { workspace, category } = event.notification.data ?? {};
  const url = new URL("/", self.location.origin);
  if (workspace && category) {
    url.searchParams.set("workspace", workspace);
    url.hash = "active-month-details?category=" + encodeURIComponent(category);
  } else {
    url.hash = "notifications";
  }
  event.waitUntil(self.clients.openWindow(url.href));
});
