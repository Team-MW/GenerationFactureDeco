// Présence minimale exigée par certains navigateurs pour proposer « Installer l'application ».
// Aucune mise en cache : l'application lit toujours les données à jour sur le serveur.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

// Rappels de pointage (app/api/rappels) : la notification arrive même application fermée.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/pointage";
  event.waitUntil(
    self.registration.showNotification(data.title || "DECOSHOP", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: "rappel-pointage",
      renotify: true,
      data: { url },
    }),
  );
});

// Appui sur la notification : ouvre la page Pointage (ou y ramène l'application déjà ouverte).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/pointage", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          return client.focus().then((focused) => (focused && "navigate" in focused ? focused.navigate(url) : focused));
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
