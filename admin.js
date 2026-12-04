(() => {
  const $ = id => document.getElementById(id);
  const SUPABASE_URL = 'https://wlilhuabdhbeqzfsnzsx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Y4j8-gqM25IVAg5dYTUOgQ_sgsPrpuc';
  const slots = [['hero','Accueil — image principale'],['about','À propos — présentation'],['material_sand','Matériaux — Sable'],['material_gravel','Matériaux — Gravier'],['material_stone','Matériaux — Moellon'],['vehicle_1','Véhicules — Photo 1'],['vehicle_2','Véhicules — Photo 2'],['vehicle_3','Véhicules — Photo 3']];
  let currentAdmin=null, media=[], admins=[], filter='all', toastTimer=null;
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
    currentAdmin=admin;$('authView').hidden=true;$('appView').hidden=false;
    $('accountEmail').textContent=admin.email;$('accountRole').textContent=admin.role==='super_admin'?'SUPER ADMIN':'ADMINISTRATEUR';
    $('accountInitials').textContent=admin.email.slice(0,2).toUpperCase();$('welcomeName').textContent=admin.email.split('@')[0];
    const isSuper=admin.role==='super_admin';$('adminsNav').hidden=!isSuper;$('adminQuickCard').hidden=!isSuper;
    if(!isSuper && $('view-admins').classList.contains('active'))navigate('overview');
    loadMedia();if(isSuper)loadAdmins();else $('overviewAdminCount').textContent='—';
  }
  function navigate(view){
    if(view==='admins'&&currentAdmin?.role!=='super_admin')view='overview';
    document.querySelectorAll('.view-panel').forEach(p=>p.classList.toggle('active',p.id==='view-'+view));
    document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
    $('pageTitle').textContent=({overview:'Vue d’ensemble',media:'Bibliothèque média',admins:'Administrateurs'})[view];
  }
  document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.view)));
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
      return '<article class="media-card"><div class="media-preview">'+preview+'<span class="type-tag">'+(item.mime_type.startsWith('video/')?'VIDÉO':'IMAGE')+'</span></div><div class="media-info"><strong title="'+escapeHtml(item.file_name)+'">'+escapeHtml(item.file_name)+'</strong><small>'+formatSize(Number(item.file_size))+' · '+new Date(item.created_at).toLocaleDateString('fr-FR')+'</small><label class="slot-label">Emplacement<select class="slot-select" data-id="'+item.id+'">'+options+'</select></label><div class="media-actions"><a href="'+escapeHtml(item.public_url)+'" target="_blank" rel="noopener">Aperçu ↗</a><button class="delete-btn" data-delete="'+item.id+'">Supprimer</button></div></div></article>';
    }).join('');
    document.querySelectorAll('.slot-select').forEach(select=>select.addEventListener('change',()=>assignSlot(select.dataset.id,select.value)));
    document.querySelectorAll('[data-delete]').forEach(button=>button.addEventListener('click',()=>deleteMedia(button.dataset.delete)));
  }
  $('searchMedia').addEventListener('input',renderMedia);
  document.querySelectorAll('.filter-btn').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.filter-btn').forEach(b=>b.classList.toggle('active',b===button));filter=button.dataset.filter;renderMedia()}));
  const importCurrentMediaButton=document.createElement('button');
  importCurrentMediaButton.type='button';
  importCurrentMediaButton.className='primary-btn';
  importCurrentMediaButton.textContent='Importer les 8 visuels actuels du site ↗';
  importCurrentMediaButton.style.marginBottom='18px';
  $('view-media').querySelector('.page-intro').insertAdjacentElement('afterend',importCurrentMediaButton);
  importCurrentMediaButton.addEventListener('click',async()=>{
    if(!confirm('Importer les 8 images actuellement utilisées sur le site et les associer à leurs emplacements ? Les visuels déjà affectés à ces 8 rubriques seront remplacés dans la bibliothèque.'))return;
    importCurrentMediaButton.disabled=true;
    importCurrentMediaButton.textContent='Importation des images en cours…';
    try{
      const result=await api('/api/media',{method:'POST',body:JSON.stringify({action:'import_existing'})});
      await loadMedia();
      notify(result.imported+' visuels du site ajoutés à la bibliothèque.');
    }catch(err){notify(err.message,true)}
    finally{importCurrentMediaButton.disabled=false;importCurrentMediaButton.textContent='Importer les 8 visuels actuels du site ↗'}
  });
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
  async function assignSlot(id,slot){
    try{await api('/api/media',{method:'PATCH',body:JSON.stringify({id,slot})});notify(slot?'Emplacement mis à jour.':'Média retiré de la rubrique.');await loadMedia()}
    catch(err){notify(err.message,true);renderMedia()}
  }
  async function deleteMedia(id){
    const item=media.find(x=>x.id===id);if(!item||!confirm('Supprimer définitivement « '+item.file_name+' » ?'))return;
    try{await api('/api/media',{method:'DELETE',body:JSON.stringify({id})});notify('Média supprimé.');await loadMedia()}catch(err){notify(err.message,true)}
  }
  async function loadAdmins(){
    try{const data=await api('/api/admins');admins=data.admins||[];$('overviewAdminCount').textContent=admins.length;$('adminCount').textContent=admins.length+' compte'+(admins.length>1?'s':'');renderAdmins()}
    catch(err){$('adminsList').innerHTML='<div class="empty-state error">'+escapeHtml(err.message)+'</div>'}
  }
  function renderAdmins(){
    $('adminsList').innerHTML=admins.map(admin=>'<article class="admin-row"><div class="admin-identity"><span class="admin-avatar">'+escapeHtml(admin.email.slice(0,2).toUpperCase())+'</span><span><b>'+escapeHtml(admin.email)+'</b><small>Ajouté le '+new Date(admin.created_at).toLocaleDateString('fr-FR')+'</small></span></div><div class="admin-row-actions"><span class="admin-role '+(admin.role==='super_admin'?'super':'')+'">'+(admin.role==='super_admin'?'SUPER ADMIN':'ADMIN')+'</span>'+(admin.role==='super_admin'?'':'<button class="remove-admin" data-remove="'+admin.id+'">Retirer</button>')+'</div></article>').join('')||'<div class="empty-state">Aucun compte administrateur.</div>';
    document.querySelectorAll('[data-remove]').forEach(button=>button.addEventListener('click',()=>removeAdmin(button.dataset.remove)));
  }
  $('createAdminForm').addEventListener('submit',async e=>{
    e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;message('adminMessage','Création du compte…');$('credentialReveal').hidden=true;
    try{const data=await api('/api/admins',{method:'POST',body:JSON.stringify({email:$('newAdminEmail').value.trim()})});$('generatedPassword').textContent=data.temporaryPassword;$('credentialReveal').hidden=false;$('newAdminEmail').value='';message('adminMessage','Accès créé. Copiez le mot de passe temporaire.');notify('Compte administrateur créé.');await loadAdmins()}
    catch(err){message('adminMessage',err.message,true)}finally{button.disabled=false}
  });
  $('copyPassword').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('generatedPassword').textContent);notify('Mot de passe copié.')}catch{notify('Copie impossible sur cet appareil.',true)}});
  async function removeAdmin(id){const admin=admins.find(x=>x.id===id);if(!admin||!confirm('Retirer l’accès de '+admin.email+' ?'))return;try{await api('/api/admins',{method:'DELETE',body:JSON.stringify({id})});notify('Accès administrateur retiré.');await loadAdmins()}catch(err){notify(err.message,true)}}
  checkSession();
})();