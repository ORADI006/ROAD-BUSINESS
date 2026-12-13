(() => {
  const $ = id => document.getElementById(id);
  const refreshIcons = () => { if (window.lucide?.createIcons) window.lucide.createIcons({attrs:{'stroke-width':2}}); };
  function applyTheme(theme){document.documentElement.dataset.theme=theme;try{localStorage.setItem('rb-admin-theme',theme)}catch{}const button=$('themeToggle');if(button){button.innerHTML=theme==='dark'?'<i data-lucide="sun"></i>':'<i data-lucide="moon"></i>';button.setAttribute('aria-label',theme==='dark'?'Activer le mode clair':'Activer le mode sombre');button.title=theme==='dark'?'Activer le mode clair':'Activer le mode sombre';refreshIcons();}}

  const SUPABASE_URL = 'https://wlilhuabdhbeqzfsnzsx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Y4j8-gqM25IVAg5dYTUOgQ_sgsPrpuc';
  const slots = [['hero','Accueil — image principale'],['about','À propos — présentation'],['material_sand','Matériaux — Sable'],['material_gravel','Matériaux — Gravier'],['material_stone','Matériaux — Moellon'],['vehicle_1','Véhicules — Photo 1'],['vehicle_2','Véhicules — Photo 2'],['vehicle_3','Véhicules — Photo 3']];
  let currentAdmin=null, media=[], admins=[], filter='all', toastTimer=null, activeMessageContact=null, messageRefreshTimer=null;
  let messagesRefreshing=false,lastRenderedMessagesKey='',lastRenderedContactsKey='';
  const permissionOptions=[['media.manage','Gérer la bibliothèque média']];
  const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const slotName = slot => slots.find(item=>item[0]===slot)?.[1] || 'Bibliothèque';
  async function api(url,options={}) {
    const response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});
    let data={};try{data=await response.json()}catch{}
    if(!response.ok)throw new Error(data.error||'Une erreur est survenue.');
    return data;
  }
  function notify(message,error=false){const toast=$('toast');toast.textContent=message;toast.className='toast show'+(error?' error':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),3600)}
  function message(id,text,error=false){$(id).textContent=text;$(id).className='form-message'+(error?' error':'')}
  function showAuth(){ $('authView').hidden=false;$('appView').hidden=true; }
  function showApp(admin){
    if(currentAdmin?.id!==admin.id)activeMessageContact=null;
    currentAdmin=admin;applyChatPreferences();$('authView').hidden=true;$('appView').hidden=false;
    $('accountEmail').textContent=admin.email;$('accountRole').textContent=admin.role==='super_admin'?'SUPER ADMIN':'ADMINISTRATEUR';
    $('accountInitials').textContent=admin.email.slice(0,2).toUpperCase();$('welcomeName').textContent=admin.email.split('@')[0];
    const isSuper=admin.role==='super_admin';const canMedia=isSuper||(admin.permissions||[]).includes('media.manage');$('mediaNav').hidden=!canMedia;$('adminsNav').hidden=!isSuper;$('adminQuickCard').hidden=!isSuper;$('messagesNav').hidden=false;$('contactInfoNav').hidden=!isSuper;$('hoursNav').hidden=!isSuper;
    if(!isSuper && $('view-admins').classList.contains('active'))navigate('overview');
    if(canMedia)loadMedia();else $('mediaGrid').innerHTML='<div class="empty-state">Aucune autorisation accordée. Contactez le Super Admin.</div>';if(isSuper){loadHours();loadContactInfo();loadAdmins();}else $('overviewAdminCount').textContent='—';
    initMessaging();
  }
  function navigate(view){
    if(['admins','hours','contact-info'].includes(view)&&currentAdmin?.role!=='super_admin')view='overview';
    if(view==='media'&&currentAdmin?.role!=='super_admin'&&!(currentAdmin?.permissions||[]).includes('media.manage'))view='overview';
    document.querySelectorAll('.view-panel').forEach(p=>p.classList.toggle('active',p.id==='view-'+view));
    document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $('pageTitle').textContent=({overview:'Vue d’ensemble',media:'Bibliothèque média',hours:'Horaires d’ouverture','contact-info':'Coordonnées publiques',admins:'Administrateurs',messages:'Messagerie'})[view];
    if(view==='messages')refreshMessages(true);
  }
  document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.view)));
  $('themeToggle')?.addEventListener('click',()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));

  document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.go)));
  async function checkSession(){
    try{const data=await api('/api/auth/me');showApp(data.admin);return}
    catch{}
    showAuth();
    try{const status=await api('/api/auth/status');$('loginForm').hidden=!!status.setupRequired;$('bootstrapForm').hidden=!status.setupRequired}
    catch{ $('loginForm').hidden=false;$('bootstrapForm').hidden=true;message('loginMessage','Le service est en cours de préparation. Réessayez dans quelques instants.',true); }
  }
  $('loginForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;message('loginMessage','Connexion en cours…');
    try{const data=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email:$('email').value.trim(),password:$('password').value})});message('loginMessage','Connexion réussie.');showApp(data.admin);notify('Bienvenue dans votre espace ROAD BUSINESS.')}
    catch(err){message('loginMessage',err.message,true)}finally{button.disabled=false}
  });
  $('bootstrapForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;message('setupMessage','Initialisation en cours…');
    try{const data=await api('/api/auth/bootstrap',{method:'POST',body:JSON.stringify({email:$('setupEmail').value.trim(),password:$('setupPassword').value,setupKey:$('setupKey').value})});showApp(data.admin);notify('Compte Super Admin créé.')}
    catch(err){message('setupMessage',err.message,true)}finally{button.disabled=false}
  });
  $('logoutBtn').addEventListener('click',async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'})}catch{}currentAdmin=null;showAuth();$('loginForm').reset();notify('Vous êtes déconnecté.')});
  function formatSize(bytes){if(bytes<1024)return bytes+' o';if(bytes<1048576)return (bytes/1024).toFixed(0)+' Ko';return (bytes/1048576).toFixed(1)+' Mo'}
  async function loadMedia(){
    try{const data=await api('/api/media');media=data.media||[];$('mediaCount').textContent=media.length;$('overviewMediaCount').textContent=media.length;renderMedia()}
    catch(err){$('mediaGrid').innerHTML='<div class="empty-state error">'+escapeHtml(err.message)+'</div>'}
  }
  function renderMedia(){
    const query=$('searchMedia').value.trim().toLowerCase();
    const items=media.filter(item=>(filter==='all'||(filter==='assigned'?!!item.slot:!item.slot))&&(String(item.file_name).toLowerCase().includes(query)||slotName(item.slot).toLowerCase().includes(query)));
    if(!items.length){$('mediaGrid').innerHTML='<div class="empty-state">Aucun média dans cette sélection.</div>';return}
    $('mediaGrid').innerHTML=items.map(item=>{
      const preview=item.mime_type.startsWith('video/')?'<video src="'+escapeHtml(item.public_url)+'" muted playsinline preload="metadata"></video>':'<img src="'+escapeHtml(item.public_url)+'" alt="'+escapeHtml(item.file_name)+'" loading="lazy">';
      const options='<option value="">Bibliothèque — non affecté</option>'+slots.map(([key,label])=>'<option value="'+key+'" '+(item.slot===key?'selected':'')+'>'+escapeHtml(label)+'</option>').join('');
      const replaceControl=item.slot?'<div class="media-replace-control"><button type="button" class="replace-media-btn" data-replace="'+item.slot+'" style="width:100%;margin-top:10px;padding:10px 12px;border:1px solid rgba(37,99,235,.24);border-radius:12px;background:rgba(37,99,235,.08);color:#2563eb;font-weight:700;cursor:pointer"><i data-lucide=\"refresh-cw\" aria-hidden=\"true\"></i> Remplacer la photo</button><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-replace-input="'+item.slot+'" hidden></div>':'';
      return '<article class="media-card"><div class="media-preview">'+preview+'<span class="type-tag">'+(item.mime_type.startsWith('video/')?'VIDÉO':'IMAGE')+'</span></div><div class="media-info"><strong title="'+escapeHtml(item.file_name)+'">'+escapeHtml(item.file_name)+'</strong><small>'+formatSize(Number(item.file_size))+' · '+new Date(item.created_at).toLocaleDateString('fr-FR')+'</small><label class="slot-label">Emplacement<select class="slot-select" data-id="'+item.id+'">'+options+'</select></label>'+replaceControl+'<div class="media-actions"><a href="'+escapeHtml(item.public_url)+'" target="_blank" rel="noopener">Aperçu ↗</a><button class="delete-btn" data-delete="'+item.id+'">Supprimer</button></div></div></article>';
    }).join('');
    refreshIcons();
    document.querySelectorAll('.slot-select').forEach(select=>select.addEventListener('change',()=>assignSlot(select.dataset.id,select.value)));
    document.querySelectorAll('[data-delete]').forEach(button=>button.addEventListener('click',()=>deleteMedia(button.dataset.delete)));
    document.querySelectorAll('[data-replace]').forEach(button=>button.addEventListener('click',()=>document.querySelector('[data-replace-input="'+button.dataset.replace+'"]').click()));
    document.querySelectorAll('[data-replace-input]').forEach(input=>input.addEventListener('change',()=>{const file=input.files[0];if(file)replaceSitePhoto(input.dataset.replace,file)}));
  }
  $('searchMedia').addEventListener('input',renderMedia);
  document.querySelectorAll('.filter-btn').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.filter-btn').forEach(b=>b.classList.toggle('active',b===button));filter=button.dataset.filter;renderMedia()}));
  $('mediaFile').addEventListener('change',()=>{const file=$('mediaFile').files[0];$('fileName').textContent=file?file.name+' · '+formatSize(file.size):'Aucun fichier sélectionné';if(file&&!$('mediaLabel').value)$('mediaLabel').value=file.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ')});
  $('uploadForm').addEventListener('submit',async e=>{
    e.preventDefault();const file=$('mediaFile').files[0];if(!file)return;
    if(file.size>15*1024*1024){message('uploadMessage','Le fichier dépasse 15 Mo.',true);return}
    const slot=$('mediaSlot').value;if(slot&&!file.type.startsWith('image/')){message('uploadMessage','Seules les images peuvent occuper une rubrique photo.',true);return}
    const button=e.currentTarget.querySelector('button');button.disabled=true;message('uploadMessage','Préparation du téléversement…');
    try{
      const signed=await api('/api/media',{method:'POST',body:JSON.stringify({action:'sign',fileName:file.name,mimeType:file.type,fileSize:file.size})});
      const uploadUrl=signed.signedURL.startsWith('http')?signed.signedURL:SUPABASE_URL+'/storage/v1'+signed.signedURL;
      const upload=await fetch(uploadUrl,{method:'PUT',headers:{apikey:SUPABASE_KEY,'Content-Type':file.type,'x-upsert':'false'},body:file});
      if(!upload.ok)throw new Error('Le fichier n’a pas pu être envoyé au stockage.');
      await api('/api/media',{method:'POST',body:JSON.stringify({action:'save',path:signed.path,fileName:file.name,label:$('mediaLabel').value.trim(),mimeType:file.type,fileSize:file.size,slot})});
      e.currentTarget.reset();$('fileName').textContent='Aucun fichier sélectionné';$('mediaLabel').value='';message('uploadMessage','Média ajouté avec succès.');notify('Votre média est disponible dans la bibliothèque.');await loadMedia();
    }catch(err){message('uploadMessage',err.message,true)}finally{button.disabled=false}
  });
  async function replaceSitePhoto(slot,file){
    if(!file.type.startsWith('image/')){notify('Choisis un fichier image.',true);return}
    if(file.size>15*1024*1024){notify('Le fichier dépasse 15 Mo.',true);return}
    const label=slotName(slot);
    try{
      notify('Remplacement de '+label+' en cours…');
      const signed=await api('/api/media',{method:'POST',body:JSON.stringify({action:'sign',fileName:file.name,mimeType:file.type,fileSize:file.size})});
      const uploadUrl=signed.signedURL.startsWith('http')?signed.signedURL:SUPABASE_URL+'/storage/v1'+signed.signedURL;
      const upload=await fetch(uploadUrl,{method:'PUT',headers:{apikey:SUPABASE_KEY,'Content-Type':file.type,'x-upsert':'false'},body:file});
      if(!upload.ok)throw new Error('Le nouveau fichier n’a pas pu être envoyé au stockage.');
      await api('/api/media',{method:'POST',body:JSON.stringify({action:'save',path:signed.path,fileName:file.name,label,mimeType:file.type,fileSize:file.size,slot})});
      notify('Photo remplacée. Le site public sera mis à jour automatiquement.');
      await loadMedia();
    }catch(err){notify(err.message,true)}
  }
  async function assignSlot(id,slot){
    try{
      const result=await api('/api/media',{method:'PATCH',body:JSON.stringify({id,slot})});
      notify(slot?(result.replaced?'Nouvelle photo affectée. L’ancienne photo est conservée dans la bibliothèque.':'Emplacement mis à jour.'):'Média retiré de la rubrique.');
      await loadMedia();
    }catch(err){notify(err.message,true);renderMedia()}
  }
  async function deleteMedia(id){
    const item=media.find(x=>x.id===id);if(!item||!confirm('Supprimer définitivement « '+item.file_name+' » ?'))return;
    try{await api('/api/media',{method:'DELETE',body:JSON.stringify({id})});notify('Média supprimé.');await loadMedia()}catch(err){notify(err.message,true)}
  }


  let contactInfo={};
  async function loadContactInfo(){
    try{
      const data=await api('/api/contact-info');contactInfo=data.contact||{};
      $('contactPhone').value=contactInfo.phone||'';
      $('contactPhoneLink').value=contactInfo.phone_link||'';
      $('contactWhatsapp').value=contactInfo.whatsapp||'';
      $('contactWhatsappLink').value=contactInfo.whatsapp_link||'';
      $('contactEmail').value=contactInfo.email||'';
      $('contactAddress').value=contactInfo.address||'';
      $('contactMapsUrl').value=contactInfo.maps_url||'';
    }catch(err){message('contactInfoMessage',err.message,true)}
  }
  $('contactInfoForm').addEventListener('submit',async event=>{
    event.preventDefault();const button=$('saveContactInfoBtn');button.disabled=true;message('contactInfoMessage','Enregistrement en cours…');
    const contact={
      phone:$('contactPhone').value.trim(),phone_link:$('contactPhoneLink').value.trim(),
      whatsapp:$('contactWhatsapp').value.trim(),whatsapp_link:$('contactWhatsappLink').value.trim(),
      email:$('contactEmail').value.trim(),address:$('contactAddress').value.trim(),maps_url:$('contactMapsUrl').value.trim()
    };
    try{const data=await api('/api/contact-info',{method:'PUT',body:JSON.stringify({contact})});contactInfo=data.contact;message('contactInfoMessage','Coordonnées mises à jour. Le site public est actualisé.');notify('Coordonnées publiques enregistrées.')}
    catch(err){message('contactInfoMessage',err.message,true);notify(err.message,true)}
    finally{button.disabled=false}
  });

  const dayNames=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
  let openingHours=[];
  async function loadHours(){
    try{
      const data=await api('/api/hours');
      openingHours=Array.isArray(data.hours)?data.hours:[];
      renderHours();
    }catch(err){
      $('hoursEditor').innerHTML='<div class="empty-state error">'+escapeHtml(err.message)+'</div>';
    }
  }
  function renderHours(){
    if(!openingHours.length){$('hoursEditor').innerHTML='<div class="empty-state">Aucun horaire disponible.</div>';return}
    $('hoursEditor').innerHTML=openingHours.map((item,index)=>`
      <div class="hours-row" data-day-index="${index}">
        <div class="hours-day"><b>${item.day}</b><small>${index===6?'Fin de semaine':'Jour ouvrable'}</small></div>
        <label class="hours-closed"><input type="checkbox" class="hours-closed-toggle" ${item.closed?'checked':''}> <span>Fermé</span></label>
        <label class="hours-time"><span>Ouverture</span><input type="time" class="hours-open" value="${item.open||'07:00'}" ${item.closed?'disabled':''}></label>
        <label class="hours-time"><span>Fermeture</span><input type="time" class="hours-close" value="${item.close||'18:00'}" ${item.closed?'disabled':''}></label>
      </div>`).join('');
  }
  $('hoursEditor').addEventListener('change',event=>{
    if(!event.target.classList.contains('hours-closed-toggle'))return;
    const row=event.target.closest('.hours-row');
    row.querySelectorAll('input[type="time"]').forEach(input=>input.disabled=event.target.checked);
  });
  $('hoursForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const button=$('saveHoursBtn');button.disabled=true;message('hoursMessage','Enregistrement en cours…');
    const hours=[...$('hoursEditor').querySelectorAll('.hours-row')].map((row,index)=>({
      day:dayNames[index],
      closed:row.querySelector('.hours-closed-toggle').checked,
      open:row.querySelector('.hours-open').value,
      close:row.querySelector('.hours-close').value
    }));
    try{
      const data=await api('/api/hours',{method:'PUT',body:JSON.stringify({hours})});
      openingHours=data.hours;renderHours();
      message('hoursMessage','Horaires mis à jour avec succès. Le site public est actualisé.');
      notify('Horaires d’ouverture enregistrés.');
    }catch(err){message('hoursMessage',err.message,true);notify(err.message,true)}
    finally{button.disabled=false}
  });
  async function loadAdmins(){
    try{const data=await api('/api/admins');admins=data.admins||[];$('overviewAdminCount').textContent=admins.length;$('adminCount').textContent=admins.length+' compte'+(admins.length>1?'s':'');renderAdmins()}
    catch(err){$('adminsList').innerHTML='<div class="empty-state error">'+escapeHtml(err.message)+'</div>'}
  }
  function renderAdmins(){
    $('adminsList').innerHTML=admins.map(admin=>{
      const isSuper=admin.role==='super_admin';
      const permissionEditor=isSuper?'':('<div class="permission-editor"><b>Autorisations accordées</b>'+permissionOptions.map(([key,label])=>'<label><input type="checkbox" data-permission-admin="'+admin.id+'" value="'+key+'" '+((admin.permissions||[]).includes(key)?'checked':'')+'> '+escapeHtml(label)+'</label>') .join('')+'<small>Sans case cochée, cet administrateur ne peut gérer aucun module.</small></div>');
      return '<article class="admin-row admin-row-permissions"><div class="admin-identity"><span class="admin-avatar">'+escapeHtml(admin.email.slice(0,2).toUpperCase())+'</span><span><b>'+escapeHtml(admin.email)+'</b><small>Ajouté le '+new Date(admin.created_at).toLocaleDateString('fr-FR')+'</small></span></div><div class="admin-row-actions"><span class="admin-role '+(isSuper?'super':'')+'">'+(isSuper?'SUPER ADMIN':'ADMINISTRATEUR')+'</span>'+(isSuper?'':'<button class="remove-admin" data-remove="'+admin.id+'">Retirer</button>')+'</div>'+permissionEditor+'</article>';
    }).join('')||'<div class="empty-state">Aucun compte administrateur.</div>';
    refreshIcons();
    document.querySelectorAll('[data-remove]').forEach(button=>button.addEventListener('click',()=>removeAdmin(button.dataset.remove)));
    document.querySelectorAll('[data-permission-admin]').forEach(input=>input.addEventListener('change',async()=>{
      const id=input.dataset.permissionAdmin,selected=[...document.querySelectorAll('[data-permission-admin="'+id+'"]:checked')].map(el=>el.value);
      input.disabled=true;
      try{await api('/api/admins',{method:'PATCH',body:JSON.stringify({id,permissions:selected})});const target=admins.find(a=>a.id===id);if(target)target.permissions=selected;notify('Autorisations mises à jour.')}
      catch(err){input.checked=!input.checked;notify(err.message,true)}
      finally{input.disabled=false}
    }));
  }
  $('createAdminForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;message('adminMessage','Création du compte…');$('credentialReveal').hidden=true;
    try{const data=await api('/api/admins',{method:'POST',body:JSON.stringify({email:$('newAdminEmail').value.trim()})});$('generatedPassword').textContent=data.temporaryPassword;$('credentialReveal').hidden=false;$('newAdminEmail').value='';message('adminMessage','Accès créé. Copiez le mot de passe temporaire.');notify('Compte administrateur créé.');await loadAdmins()}
    catch(err){message('adminMessage',err.message,true)}finally{button.disabled=false}
  });
  $('copyPassword').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('generatedPassword').textContent);notify('Mot de passe copié.')}catch{notify('Copie impossible sur cet appareil.',true)}});
  async function removeAdmin(id){const admin=admins.find(x=>x.id===id);if(!admin||!confirm('Retirer l’accès de '+admin.email+' ?'))return;try{await api('/api/admins',{method:'DELETE',body:JSON.stringify({id})});notify('Accès administrateur retiré.');await loadAdmins()}catch(err){notify(err.message,true)}}


  // Messagerie interne et notifications push de l'équipe.
  let messageContacts=[], unreadMessages={}, knownMessageIds=new Set(), messageHistoryInitialized=false, messageSoundEnabled=true, chatAccentColor='#168b68', messageAudioContext=null;
  function applyChatPreferences(){
    try{messageSoundEnabled=localStorage.getItem('rb-message-sound')!=='off';chatAccentColor=localStorage.getItem('rb-chat-accent:'+((currentAdmin&&currentAdmin.id)||'guest'))||'#168b68';}catch{}
    const sound=$('messageSoundToggle'), color=$('chatColorPicker');
    if(sound)sound.checked=messageSoundEnabled;
    if(color)color.value=chatAccentColor;
    $('view-messages').style.setProperty('--chat-accent',chatAccentColor);
    $('view-messages').style.setProperty('--chat-accent-soft',chatAccentColor+'20');
  }
  function unlockMessageAudio(){
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)return;
      if(!messageAudioContext)messageAudioContext=new AudioContextClass();
      if(messageAudioContext.state==='suspended')messageAudioContext.resume();
    }catch{}
  }
  function playMessageSound(){
    if(!messageSoundEnabled)return;
    try{
      unlockMessageAudio();
      if(!messageAudioContext)return;
      const ctx=messageAudioContext, oscillator=ctx.createOscillator(), gain=ctx.createGain(), now=ctx.currentTime;
      oscillator.type='sine';oscillator.frequency.setValueAtTime(740,now);oscillator.frequency.exponentialRampToValueAtTime(520,now+.12);
      gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.13,now+.018);gain.gain.exponentialRampToValueAtTime(.0001,now+.2);
      oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(now);oscillator.stop(now+.21);
    }catch{}
  }
  document.addEventListener('pointerdown',unlockMessageAudio,{once:true});
  document.addEventListener('keydown',unlockMessageAudio,{once:true});
  $('messageSoundToggle').addEventListener('change',event=>{
    messageSoundEnabled=event.target.checked;
    try{localStorage.setItem('rb-message-sound',messageSoundEnabled?'on':'off')}catch{}
    if(messageSoundEnabled){unlockMessageAudio();playMessageSound();}
    notify(messageSoundEnabled?'Son des messages activé.':'Son des messages désactivé.');
  });
  $('chatColorPicker').addEventListener('input',event=>{
    chatAccentColor=event.target.value;
    $('view-messages').style.setProperty('--chat-accent',chatAccentColor);
    $('view-messages').style.setProperty('--chat-accent-soft',chatAccentColor+'20');
    try{localStorage.setItem('rb-chat-accent:'+((currentAdmin&&currentAdmin.id)||'guest'),chatAccentColor)}catch{}
  });
  applyChatPreferences();
  async function initMessaging(){
    if(messageRefreshTimer)clearInterval(messageRefreshTimer);
    await refreshMessages();
    messageRefreshTimer=setInterval(()=>{if(currentAdmin && $('view-messages').classList.contains('active'))refreshMessages(true);},7000);
    if(!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) $('enablePushBtn').textContent='Notifications non prises en charge';
  }
  async function refreshMessages(silent=false){
    if(!currentAdmin||messagesRefreshing)return;
    messagesRefreshing=true;
    try{
      const query=activeMessageContact?'?with='+encodeURIComponent(activeMessageContact):'';
      const requestedContact=activeMessageContact;
      const data=await api('/api/messages'+query);
      messageContacts=data.contacts||[];unreadMessages=data.unread||{};
      if(!activeMessageContact && messageContacts.length) activeMessageContact=messageContacts[0].id;
      let viewData=data;
      if(!requestedContact && activeMessageContact && messageContacts.some(c=>c.id===activeMessageContact)){
        viewData=await api('/api/messages?with='+encodeURIComponent(activeMessageContact));
        messageContacts=viewData.contacts||messageContacts;unreadMessages=viewData.unread||unreadMessages;
      }
      renderMessageView(viewData,silent);
      const total=Object.values(unreadMessages).reduce((sum,n)=>sum+n,0);
      $('messageUnreadBadge').textContent=total>99?'99+':String(total);
      $('messageUnreadBadge').hidden=!total;
    }catch(error){if(!silent)message('messagesHint',error.message,true);}
    finally{messagesRefreshing=false;}
  }
  function renderMessageView(data,silent=false){
    const contacts=data.contacts||messageContacts;
    const messages=data.messages||[];
    const incoming=messages.filter(item=>item.recipient_id===currentAdmin.id&&!knownMessageIds.has(item.id));
    if(messageHistoryInitialized&&silent&&incoming.length&&document.visibilityState==='visible')playMessageSound();
    messages.forEach(item=>knownMessageIds.add(item.id));
    messageHistoryInitialized=true;

    const contactsKey=JSON.stringify(contacts.map(contact=>[contact.id,contact.email,contact.role,unreadMessages[contact.id]||0]));
    if(contactsKey!==lastRenderedContactsKey){
      $('messageContacts').innerHTML=contacts.map(contact=>{
        const unread=unreadMessages[contact.id]||0;
        return '<button type="button" class="message-contact '+(contact.id===activeMessageContact?'active':'')+'" data-message-contact="'+contact.id+'"><span class="conversation-avatar">'+escapeHtml(contact.email.slice(0,2).toUpperCase())+'</span><span class="message-contact-copy"><b>'+escapeHtml(contact.email)+'</b><small>'+(contact.role==='super_admin'?'Super Admin':'Administrateur')+'</small></span>'+(unread?'<span class="message-unread">'+unread+'</span>':'')+'</button>';
      }).join('')||'<div class="empty-state">Aucun autre administrateur enregistré.</div>';
      document.querySelectorAll('[data-message-contact]').forEach(button=>button.addEventListener('click',async()=>{activeMessageContact=button.dataset.messageContact;lastRenderedMessagesKey='';lastRenderedContactsKey='';await refreshMessages();}));
      lastRenderedContactsKey=contactsKey;
    }
    const contact=contacts.find(item=>item.id===activeMessageContact);
    $('conversationName').textContent=contact?contact.email:'Sélectionnez un administrateur';
    $('conversationAvatar').textContent=contact?contact.email.slice(0,2).toUpperCase():'RB';
    $('conversationStatus').textContent=contact?'Conversation privée':'Messagerie interne sécurisée';
    $('messageBody').disabled=!contact;$('sendMessageBtn').disabled=!contact;
    $('attachmentBtn').disabled=!contact;$('recordVoiceBtn').disabled=!contact;

    const messagesKey=activeMessageContact+':'+JSON.stringify(messages.map(item=>[item.id,item.body,item.created_at,item.read_at,item.message_type,item.attachment_name,item.attachment_size]));
    if(messagesKey!==lastRenderedMessagesKey){
      const list=$('conversationMessages');
      const wasNearBottom=list.scrollHeight-list.scrollTop-list.clientHeight<100;
      list.innerHTML=messages.map(item=>{
        const mine=item.sender_id===currentAdmin.id;
        const stamp=new Date(item.created_at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});
        let attachment='';
        if(item.message_type==='voice'&&item.attachment_path){
          attachment='<div class="chat-attachment chat-voice"><audio controls preload="none" src="/api/messages?file='+encodeURIComponent(item.id)+'"></audio><small>Message vocal · '+escapeHtml(item.attachment_name||'Audio')+' · '+formatSize(Number(item.attachment_size)||0)+'</small></div>';
        }else if(item.message_type==='file'&&item.attachment_path){
          attachment='<a class="chat-attachment chat-file" href="/api/messages?file='+encodeURIComponent(item.id)+'" target="_blank" rel="noopener"><i data-lucide="file-down"></i><span><b>'+escapeHtml(item.attachment_name||'Pièce jointe')+'</b><small>'+escapeHtml(item.attachment_mime||'Fichier')+' · '+formatSize(Number(item.attachment_size)||0)+'</small></span></a>';
        }
        const textBody=item.body?'<p>'+escapeHtml(item.body).replace(/\n/g,'<br>')+'</p>':'';
        return '<article class="chat-bubble '+(mine?'mine':'theirs')+'">'+textBody+attachment+'<div class="chat-message-meta"><small>'+(mine?'Vous':'')+' · '+stamp+(mine&&item.read_at?' · Lu':'')+'</small>'+(mine?'<button type="button" class="delete-chat-message" data-delete-message="'+escapeHtml(item.id)+'" title="Supprimer mon message" aria-label="Supprimer mon message"><i data-lucide="trash-2"></i></button>':'')+'</div></article>';
      }).join('')||'<div class="empty-state">Aucun message. Envoyez le premier message à cet administrateur.</div>';
      document.querySelectorAll('[data-delete-message]').forEach(button=>button.addEventListener('click',()=>deleteChatMessage(button.dataset.deleteMessage)));
      if(wasNearBottom||!lastRenderedMessagesKey||incoming.length)list.scrollTop=list.scrollHeight;
      lastRenderedMessagesKey=messagesKey;
      refreshIcons();
    }
  }
  async function deleteChatMessage(id){
    if(!confirm('Supprimer définitivement ce message et sa pièce jointe éventuelle ?'))return;
    try{
      await api('/api/messages',{method:'DELETE',body:JSON.stringify({id})});
      notify('Message et pièce jointe supprimés.');await refreshMessages(true);
    }catch(error){notify(error.message,true);}
  }
  async function uploadChatAttachment(file,messageType='file'){
    if(!activeMessageContact)throw new Error('Sélectionnez un administrateur.');
    if(!file||!file.size)throw new Error('Fichier vide ou invalide.');
    if(file.size>25*1024*1024)throw new Error('La limite est de 25 Mo par fichier.');
    const extension=(file.name.split('.').pop()||'').toLowerCase();
    const mimeByExtension={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',zip:'application/zip',txt:'text/plain',csv:'text/csv',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif'};
    const mime=(file.type||mimeByExtension[extension]||'').toLowerCase().split(';')[0];
    const allowed=['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/zip','application/x-zip-compressed','text/plain','text/csv','image/jpeg','image/png','image/webp','image/gif','audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/wav','audio/x-m4a'];
    if(!allowed.includes(mime))throw new Error('Format non pris en charge. Utilisez PDF, Office, ZIP, image ou audio.');
    const signed=await api('/api/messages',{method:'POST',body:JSON.stringify({action:'sign-upload',recipientId:activeMessageContact,messageType,fileName:file.name,mimeType:mime,fileSize:file.size})});
    if(!signed.signedURL)throw new Error('Supabase n’a pas fourni de lien de téléversement sécurisé.');
    let uploadUrl=signed.signedURL.startsWith('http')?signed.signedURL:SUPABASE_URL+'/storage/v1'+(signed.signedURL.startsWith('/')?signed.signedURL:'/'+signed.signedURL);
    if(signed.token&&!/[?&]token=/.test(uploadUrl)){uploadUrl+=(uploadUrl.includes('?')?'&':'?')+'token='+encodeURIComponent(signed.token);}
    const upload=await fetch(uploadUrl,{method:'PUT',headers:{apikey:SUPABASE_KEY,'Content-Type':mime,'x-upsert':'false'},body:file});
    if(!upload.ok){let detail='';try{const failure=await upload.json();detail=failure.message||failure.error||'';}catch{}throw new Error(detail||('Le téléversement sécurisé a échoué (HTTP '+upload.status+').'));}
    try{
      const result=await api('/api/messages',{method:'POST',body:JSON.stringify({
        recipientId:activeMessageContact,messageType,attachmentPath:signed.path,
        attachmentName:file.name,attachmentMime:mime,attachmentSize:file.size,
        body:''
      })});
      await refreshMessages(true);
      if(!result.pushSent)message('messagesHint','Pièce jointe envoyée. Le destinataire sera averti à sa prochaine connexion ou via ses notifications activées.');
      else message('messagesHint','Pièce jointe envoyée et notification transmise.');
    }catch(error){
      await api('/api/messages',{method:'POST',body:JSON.stringify({action:'delete-upload',path:signed.path})}).catch(()=>{});
      throw error;
    }
  }
  $('attachmentBtn').addEventListener('click',()=>$('attachmentInput').click());
  $('attachmentInput').addEventListener('change',async event=>{
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    const button=$('attachmentBtn');button.disabled=true;message('messagesHint','Envoi de '+file.name+'…');
    try{await uploadChatAttachment(file,'file');notify('Fichier envoyé à votre administrateur.');}
    catch(error){message('messagesHint',error.message,true);notify(error.message,true);}
    finally{button.disabled=!activeMessageContact;}
  });
  let voiceRecorder=null,voiceStream=null,voiceChunks=[],voiceStopRequested=false,voiceTimer=null,voiceStarting=false;
  async function startVoiceRecording(){
    if(voiceRecorder||voiceStarting||!activeMessageContact)return;
    voiceStarting=true;voiceStopRequested=false;
    try{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('L’enregistrement vocal n’est pas pris en charge par ce navigateur.');
      voiceStream=await navigator.mediaDevices.getUserMedia({audio:true});
      const choices=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'];
      const mimeType=choices.find(type=>MediaRecorder.isTypeSupported(type))||'';
      voiceRecorder=new MediaRecorder(voiceStream,mimeType?{mimeType}:undefined);
      voiceChunks=[];
      voiceRecorder.addEventListener('dataavailable',event=>{if(event.data?.size)voiceChunks.push(event.data);});
      voiceRecorder.addEventListener('stop',async()=>{
        clearTimeout(voiceTimer);voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;
        const recorder=voiceRecorder;voiceRecorder=null;
        const blob=new Blob(voiceChunks,{type:recorder.mimeType||'audio/webm'});voiceChunks=[];
        $('recordingStatus').hidden=true;$('recordVoiceBtn').classList.remove('recording');$('recordVoiceBtn').innerHTML='<i data-lucide="mic"></i>';$('recordVoiceBtn').disabled=!activeMessageContact;refreshIcons();
        if(!blob.size)return;
        if(blob.size>25*1024*1024){notify('Le vocal dépasse la limite de 25 Mo.',true);return;}
        const ext=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':'webm';
        const file=new File([blob],'vocal-'+Date.now()+'.'+ext,{type:(blob.type||'audio/webm').split(';')[0]});
        try{await uploadChatAttachment(file,'voice');notify('Message vocal envoyé.');}
        catch(error){message('messagesHint',error.message,true);notify(error.message,true);}
      });
      voiceRecorder.start(500);
      $('recordingStatus').hidden=false;$('recordingStatus').textContent='Enregistrement en cours… relâchez pour envoyer';
      $('recordVoiceBtn').classList.add('recording');$('recordVoiceBtn').innerHTML='<i data-lucide="mic-off"></i>';$('recordVoiceBtn').disabled=false;refreshIcons();
      voiceTimer=setTimeout(stopVoiceRecording,120000);
      if(voiceStopRequested)stopVoiceRecording();
    }catch(error){voiceStream?.getTracks().forEach(track=>track.stop());voiceStream=null;voiceRecorder=null;notify(error.message,true);}
    finally{voiceStarting=false;}
  }
  function stopVoiceRecording(){
    if(voiceStarting&&!voiceRecorder){voiceStopRequested=true;return;}
    if(voiceRecorder&&voiceRecorder.state!=='inactive')voiceRecorder.stop();
  }
  const voiceButton=$('recordVoiceBtn');
  voiceButton.addEventListener('pointerdown',event=>{
    if(voiceButton.disabled)return;
    event.preventDefault();voiceButton.setPointerCapture?.(event.pointerId);startVoiceRecording();
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(name=>voiceButton.addEventListener(name,stopVoiceRecording));
  voiceButton.addEventListener('keydown',event=>{if(event.code==='Space'&&!event.repeat){event.preventDefault();startVoiceRecording();}});
  voiceButton.addEventListener('keyup',event=>{if(event.code==='Space'){event.preventDefault();stopVoiceRecording();}});
  $('messageForm').addEventListener('submit',async event=>{
    event.preventDefault();const body=$('messageBody').value.trim();if(!body||!activeMessageContact)return;
    const button=$('sendMessageBtn');button.disabled=true;
    try{
      const result=await api('/api/messages',{method:'POST',body:JSON.stringify({recipientId:activeMessageContact,body,messageType:'text'})});
      $('messageBody').value='';await refreshMessages(true);
      if(!result.pushConfigured)message('messagesHint','Message envoyé. Les notifications push nécessitent encore la configuration VAPID côté serveur.');
      else if(!result.pushSent)message('messagesHint','Message envoyé. Le destinataire n’a pas encore activé les notifications sur son appareil.');
      else message('messagesHint','Message envoyé et notification transmise.');
    }catch(error){message('messagesHint',error.message,true);}
    finally{button.disabled=!activeMessageContact;}
  });
  function base64UrlToUint8Array(value){
    const padding='='.repeat((4-value.length%4)%4);
    const raw=atob((value+padding).replace(/-/g,'+').replace(/_/g,'/'));
    return Uint8Array.from([...raw].map(char=>char.charCodeAt(0)));
  }
  $('enablePushBtn').addEventListener('click',async()=>{
    const button=$('enablePushBtn');button.disabled=true;
    try{
      if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window))throw new Error('Les notifications push ne sont pas prises en charge par ce navigateur.');
      const permission=await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Autorisez les notifications dans les paramètres du téléphone.');
      const config=await api('/api/push');
      if(!config.publicKey)throw new Error('La clé VAPID du serveur doit être configurée avant l’activation.');
      const registration=await navigator.serviceWorker.ready;
      const applicationServerKey=base64UrlToUint8Array(config.publicKey);
      let subscription=await registration.pushManager.getSubscription();
      if(subscription){
        const existingKey=subscription.options?.applicationServerKey;
        const sameKey=existingKey&&new Uint8Array(existingKey).length===applicationServerKey.length&&new Uint8Array(existingKey).every((value,index)=>value===applicationServerKey[index]);
        if(!sameKey){await subscription.unsubscribe();subscription=null;}
      }
      if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
      await api('/api/push',{method:'POST',body:JSON.stringify({subscription:subscription.toJSON()})});
      button.textContent='Notifications activées';message('messagesHint','Cet appareil recevra les notifications Road Business Admin.');
      notify('Notifications activées sur cet appareil.');
    }catch(error){message('messagesHint',error.message,true);notify(error.message,true);}
    finally{button.disabled=false;refreshIcons();}
  });
  // Application mobile installable (PWA) — l'authentification reste obligatoire.
  let deferredInstallPrompt=null;
  const installButtons=[...document.querySelectorAll('[data-install-app]')];
  const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
  function refreshInstallButtons(){
    const available=!isStandalone();
    installButtons.forEach(button=>{button.hidden=!available;});
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    deferredInstallPrompt=event;
    refreshInstallButtons();
    refreshIcons();
  });
  window.addEventListener('appinstalled',()=>{
    deferredInstallPrompt=null;
    refreshInstallButtons();
    notify('Road Business Admin a été installé sur cet appareil.');
  });
  installButtons.forEach(button=>button.addEventListener('click',async()=>{
    if(!deferredInstallPrompt){
      notify('Sur iPhone : ouvrez le menu Partager de Safari puis choisissez « Sur l’écran d’accueil ». Sur Android : ouvrez le menu du navigateur puis « Installer l’application ».');
      return;
    }
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt=null;
    refreshInstallButtons();
  }));
  if('serviceWorker' in navigator){
    window.addEventListener('load',()=>navigator.serviceWorker.register('/admin-sw.js',{scope:'/'}).catch(()=>{}));
  }

  // Vérifie régulièrement la version publiée pour actualiser les applications PWA ouvertes.
  let knownReleaseVersion=null, releaseCheckInProgress=false;
  async function checkPublishedVersion(){
    if(releaseCheckInProgress||document.visibilityState==='hidden')return;
    releaseCheckInProgress=true;
    try{
      const response=await fetch('/api/version',{cache:'no-store',credentials:'same-origin'});
      if(!response.ok)return;
      const data=await response.json();
      if(!data.version)return;
      if(knownReleaseVersion===null)knownReleaseVersion=data.version;
      else if(data.version!==knownReleaseVersion){
        knownReleaseVersion=data.version;
        window.location.reload();
      }
    }catch{}finally{releaseCheckInProgress=false;}
  }
  checkPublishedVersion();
  setInterval(checkPublishedVersion,120000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkPublishedVersion();});

  applyTheme(document.documentElement.dataset.theme||'light');
  refreshIcons();
  checkSession();
})();