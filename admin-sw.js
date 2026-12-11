self.addEventListener('install',event=>{self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil(self.clients.claim());});
/* Pas de cache : les sessions et les pages d’administration restent chargées depuis le serveur. */
self.addEventListener('push',event=>{
  let data={title:'Road Business Admin',body:'Vous avez reçu un nouveau message.',url:'/admin.html'};
  try{if(event.data)data={...data,...event.data.json()};}catch{}
  event.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:'/icons/road-business-admin.svg',badge:'/icons/road-business-admin.svg',tag:data.tag||'rb-admin-message',data:{url:data.url||'/admin.html'},renotify:true,silent:false,vibrate:[180,90,180]}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||'/admin.html',self.location.origin).href;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
    for(const client of clients){if(client.url.startsWith(self.location.origin)){client.focus();client.navigate(target);return;}}
    return self.clients.openWindow(target);
  }));
});
