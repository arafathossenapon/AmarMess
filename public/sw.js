self.addEventListener("push", event => {
  if (!event.data) return;
  const { body, workspace, category } = event.data.json();
  event.waitUntil(self.registration.showNotification("AmarMess", {
    body, icon: "/amarmess-192.png", data: { workspace, category },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const { workspace, category } = event.notification.data;
  const url = new URL("/", self.location.origin);
  url.searchParams.set("workspace", workspace);
  url.hash = "active-month-details?category=" + encodeURIComponent(category);
  event.waitUntil(self.clients.openWindow(url.href));
});
