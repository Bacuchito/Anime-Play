/* Service worker de retirada.
   La app ya no cachea nada: el armazón viejo servía HTML caducado y dejaba
   la pantalla en blanco cuando el build cambiaba. Este trabajador borra las
   copias, se desregistra y recarga las pestañas abiertas. */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch (e) {}
    try {
      await self.registration.unregister();
    } catch (e) {}
    try {
      const clientes = await self.clients.matchAll({ type: 'window' });
      clientes.forEach((c) => c.navigate(c.url));
    } catch (e) {}
  })());
});
