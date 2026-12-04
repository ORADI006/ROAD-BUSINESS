(() => {
  const SUPABASE_URL = 'https://wlilhuabdhbeqzfsnzsx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Y4j8-gqM25IVAg5dYTUOgQ_sgsPrpuc';
  const BUCKET = 'road-business-media';
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const $ = (id) => document.getElementById(id);
  const loginView = $('loginView'), appView = $('appView');
  const slots = [
    ['hero','Accueil — image principale'],['about','À propos — photo de présentation'],
    ['material_sand','Matériaux — Sable'],['material_gravel','Matériaux — Gravier'],
    ['material_stone','Matériaux — Moellon'],['vehicle_1','Véhicules — Photo 1'],
    ['vehicle_2','Véhicules — Photo 2'],['vehicle_3','Véhicules — Photo 3']
  ];
  let media = [], filter = 'all', toastTimer;
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const slotName = (slot) => slots.find(item => item[0] === slot)?.[1] || 'Bibliothèque';
  function notify(message, error = false) {
    const toast = $('toast'); toast.textContent = message; toast.className = 'toast show' + (error ? ' error' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 3600);
  }
  function setMessage(id, message, error = false) { $(id).textContent = message; $(id).className = 'message' + (error ? ' error' : ' success'); }
  function showApp(user) {
    loginView.hidden = true; appView.hidden = false; $('userEmail').textContent = user.email || 'Administrateur';
    loadMedia();
  }
  async function checkSession() {
    const { data: { session } } = await client.auth.getSession();
    if (!session) return;
    const { data: { user } } = await client.auth.getUser();
    if (user?.app_metadata?.role !== 'admin') {
      await client.auth.signOut(); setMessage('loginMessage','Ce compte ne possède pas les droits administrateur.',true); return;
    }
    showApp(user);
  }
  $('loginForm').addEventListener('submit', async event => {
    event.preventDefault(); setMessage('loginMessage','Connexion en cours…');
    const { data, error } = await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});
    if (error) { setMessage('loginMessage','Connexion impossible. Vérifiez vos identifiants.',true); return; }
    if (data.user?.app_metadata?.role !== 'admin') {
      await client.auth.signOut(); setMessage('loginMessage','Accès refusé : ce compte n’est pas administrateur.',true); return;
    }
    setMessage('loginMessage','Connexion réussie.'); showApp(data.user);
  });
  $('logoutBtn').addEventListener('click', async () => { await client.auth.signOut(); appView.hidden = true; loginView.hidden = false; });
  $('mediaFile').addEventListener('change', () => {
    const file = $('mediaFile').files[0]; $('fileName').textContent = file ? file.name + ' · ' + formatSize(file.size) : 'Aucun fichier sélectionné';
    if (file && !$('mediaLabel').value) $('mediaLabel').value = file.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' ');
  });
  $('uploadForm').addEventListener('submit', async event => {
    event.preventDefault();
    const file = $('mediaFile').files[0]; if (!file) return;
    if (file.size > 15 * 1024 * 1024) { setMessage('uploadMessage','Le fichier dépasse la limite de 15 Mo.',true); return; }
    const allowed = ['image/jpeg','image/png','image/webp','image/gif','image/svg+xml','video/mp4','video/webm'];
    if (!allowed.includes(file.type)) { setMessage('uploadMessage','Format de fichier non pris en charge.',true); return; }
    const slot = $('mediaSlot').value;
    if (slot && !file.type.startsWith('image/')) { setMessage('uploadMessage','Seules les images peuvent être affectées à une rubrique photo.',true); return; }
    const button = $('uploadForm').querySelector('button'); button.disabled = true; button.textContent = 'Téléversement…';
    const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g,'-').replace(/-+/g,'-').slice(-90);
    const path = Date.now() + '-' + crypto.randomUUID() + '-' + safeName;
    try {
      const { error: uploadError } = await client.storage.from(BUCKET).upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});
      if (uploadError) throw uploadError;
      const { data: urlData } = client.storage.from(BUCKET).getPublicUrl(path);
      const payload = {slot:slot || null,storage_path:path,public_url:urlData.publicUrl,file_name:$('mediaLabel').value.trim() || file.name,mime_type:file.type,file_size:file.size};
      let previousPath = null;
      if (slot) {
        const { data: previous } = await client.from('site_media').select('id,storage_path').eq('slot',slot).maybeSingle();
        previousPath = previous?.storage_path || null;
      }
      const { error: insertError } = await client.from('site_media').upsert(payload,{onConflict:'slot'});
      if (insertError) { await client.storage.from(BUCKET).remove([path]); throw insertError; }
      if (previousPath && previousPath !== path) await client.storage.from(BUCKET).remove([previousPath]);
      $('uploadForm').reset(); $('fileName').textContent = 'Aucun fichier sélectionné'; $('mediaLabel').value = '';
      setMessage('uploadMessage','Média ajouté avec succès.'); notify('Média ajouté à la bibliothèque.'); await loadMedia();
    } catch (error) {
      setMessage('uploadMessage', error.message?.includes('row-level security') ? 'Droits insuffisants. Vérifiez le rôle admin et le script SQL.' : 'Échec du téléversement : ' + (error.message || 'erreur inconnue'), true);
    } finally { button.disabled = false; button.innerHTML = 'Téléverser le média <span>↑</span>'; }
  });
  function formatSize(bytes) { if (bytes < 1024) return bytes+' o'; if (bytes < 1048576) return (bytes/1024).toFixed(0)+' Ko'; return (bytes/1048576).toFixed(1)+' Mo'; }
  async function loadMedia() {
    $('mediaGrid').innerHTML = '<div class="empty-state">Chargement…</div>';
    const { data, error } = await client.from('site_media').select('*').order('created_at',{ascending:false});
    if (error) { $('mediaGrid').innerHTML = '<div class="empty-state error">Impossible de charger les médias. Exécutez le script supabase-media.sql et vérifiez les droits administrateur.</div>'; return; }
    media = data || []; $('mediaCount').textContent = media.length; renderMedia();
  }
  function renderMedia() {
    const query = $('searchMedia').value.trim().toLowerCase();
    const items = media.filter(item => (filter === 'all' || (filter === 'assigned' ? !!item.slot : !item.slot)) && (item.file_name.toLowerCase().includes(query) || slotName(item.slot).toLowerCase().includes(query)));
    if (!items.length) { $('mediaGrid').innerHTML = '<div class="empty-state">Aucun média dans cette sélection.</div>'; return; }
    $('mediaGrid').innerHTML = items.map(item => {
      const preview = item.mime_type.startsWith('video/')
        ? '<video src="'+escapeHtml(item.public_url)+'" muted playsinline></video>'
        : '<img src="'+escapeHtml(item.public_url)+'" alt="'+escapeHtml(item.file_name)+'" loading="lazy">';
      const options = '<option value="">Bibliothèque (non affecté)</option>' + slots.map(([key,label]) => '<option value="'+key+'" '+(item.slot===key?'selected':'')+'>'+escapeHtml(label)+'</option>').join('');
      return '<article class="media-card" data-id="'+item.id+'"><div class="media-preview">'+preview+'<span class="type-tag">'+(item.mime_type.startsWith('video/')?'VIDÉO':'IMAGE')+'</span></div><div class="media-info"><strong title="'+escapeHtml(item.file_name)+'">'+escapeHtml(item.file_name)+'</strong><small>'+formatSize(item.file_size)+' · '+new Date(item.created_at).toLocaleDateString('fr-FR')+'</small><label class="slot-label">Emplacement<select class="slot-select" data-id="'+item.id+'">'+options+'</select></label><div class="media-actions"><a href="'+escapeHtml(item.public_url)+'" target="_blank" rel="noopener">Aperçu ↗</a><button type="button" class="delete-btn" data-delete="'+item.id+'">Supprimer</button></div></div></article>';
    }).join('');
    $('mediaGrid').querySelectorAll('.slot-select').forEach(select => select.addEventListener('change', () => assignSlot(select.dataset.id,select.value)));
    $('mediaGrid').querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => deleteMedia(button.dataset.delete)));
  }
  async function assignSlot(id, slot) {
    const item = media.find(entry => entry.id === id); if (!item) return;
    if (slot && !item.mime_type.startsWith('image/')) { notify('Une vidéo ne peut pas remplacer une photo.',true); renderMedia(); return; }
    let displaced = null;
    if (slot) {
      const { data } = await client.from('site_media').select('id').eq('slot',slot).neq('id',id).maybeSingle();
      displaced = data;
    }
    if (displaced) {
      const { error: clearError } = await client.from('site_media').update({slot:null}).eq('id',displaced.id);
      if (clearError) { notify('Impossible de libérer cet emplacement.',true); renderMedia(); return; }
    }
    const { error } = await client.from('site_media').update({slot:slot || null}).eq('id',id);
    if (error) {
      if (displaced) await client.from('site_media').update({slot}).eq('id',displaced.id);
      notify('Impossible de modifier cet emplacement.',true); renderMedia(); return;
    }
    notify(slot ? 'Image affectée : '+slotName(slot) : 'Image retirée de la rubrique.'); await loadMedia();
  }
  async function deleteMedia(id) {
    const item = media.find(entry => entry.id === id); if (!item) return;
    if (!confirm('Supprimer définitivement « '+item.file_name+' » ? Cette action est irréversible.')) return;
    const { error: rowError } = await client.from('site_media').delete().eq('id',id);
    if (rowError) { notify('Suppression impossible.',true); return; }
    const { error: storageError } = await client.storage.from(BUCKET).remove([item.storage_path]);
    if (storageError) notify('Référence supprimée, mais le fichier de stockage doit être supprimé manuellement.',true);
    else notify('Média supprimé.');
    await loadMedia();
  }
  $('searchMedia').addEventListener('input',renderMedia);
  document.querySelectorAll('.filter-btn').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach(item => item.classList.toggle('active',item===button)); filter=button.dataset.filter; renderMedia();
  }));
  client.auth.onAuthStateChange((_event,session) => { if (!session && !appView.hidden) { appView.hidden=true; loginView.hidden=false; } });
  checkSession();
})();