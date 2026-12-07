const { json, readBody, db, requireAdmin, requireOrigin } = require('../lib/server-auth');

function validateContact(value) {
  if (!value || typeof value !== 'object') return null;
  const fields=['phone','phone_link','whatsapp','whatsapp_link','email','address','maps_url'];
  const clean={};
  for(const field of fields){
    if(typeof value[field]!=='string'||!value[field].trim())return null;
    clean[field]=value[field].trim();
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email))return null;
  if(!/^https:\/\//i.test(clean.maps_url))return null;
  if(!/^\+?[0-9\s().-]{6,40}$/.test(clean.phone_link))return null;
  if(!/^\d{8,20}$/.test(clean.whatsapp_link.replace(/\D/g,'')))return null;
  return clean;
}

module.exports = async (req,res) => {
  try {
    if(req.method==='GET'){
      const rows=await db('site_settings?select=value&key=eq.contact_info&limit=1');
      return json(res,200,{contact:rows?.[0]?.value||{}});
    }
    if(req.method!=='PUT')return json(res,405,{error:'Méthode non autorisée.'});
    const admin=await requireAdmin(req,res);if(!admin)return;
    if(admin.role!=='super_admin')return json(res,403,{error:'Seul le Super Admin peut modifier les coordonnées publiques.'});
    if(!requireOrigin(req,res))return;
    const body=await readBody(req),contact=validateContact(body.contact);
    if(!contact)return json(res,400,{error:'Vérifiez les coordonnées, le numéro WhatsApp, l’adresse e-mail et le lien Google Maps.'});
    const rows=await db('site_settings?key=eq.contact_info',{
      method:'PATCH',headers:{Prefer:'return=representation'},
      body:JSON.stringify({value:contact,updated_at:new Date().toISOString()})
    });
    if(!rows?.length)return json(res,404,{error:'Configuration des coordonnées introuvable.'});
    return json(res,200,{contact:rows[0].value,ok:true});
  }catch(error){return json(res,500,{error:error.message||'Enregistrement des coordonnées impossible.'});}
};
