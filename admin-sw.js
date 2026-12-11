self.addEventListener('install',event=>{self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil(self.clients.claim());});
/* No cache: les pages d'administration et les sessions restent toujours chargées depuis le serveur. */
