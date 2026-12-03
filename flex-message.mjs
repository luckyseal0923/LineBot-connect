// A deliberately narrow, validated card schema. No user-supplied LINE actions,
// callback destinations, recipient IDs or access tokens are accepted here.
const allowed = new Set(['title', 'summary', 'date', 'tags', 'url']);
function bounded(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
export function validateShareText(text) {
  if (!bounded(text,1000)) return false;
  try {return encodeURIComponent(text).length<=900;} catch {return false;}
}
export function validateCard(card) {
  if (!card || typeof card !== 'object' || Array.isArray(card) || Object.keys(card).some(k => !allowed.has(k))) return false;
  if (!bounded(card.title, 120) || !bounded(card.summary, 600)) return false;
  if (card.date !== undefined && !bounded(card.date, 40)) return false;
  if (card.tags !== undefined && (!Array.isArray(card.tags) || card.tags.length > 8 || card.tags.some(t => !bounded(t, 40)))) return false;
  if (card.url !== undefined) {
    if (typeof card.url !== 'string' || card.url.length > 1000) return false;
    try { const u = new URL(card.url); if (u.protocol !== 'https:' || u.username || u.password) return false; } catch { return false; }
  }
  return true;
}

// Postback tokens must be generated and bound to the delivery by the server;
// they are never accepted directly from a caller as LINE actions.
export function buildCard(card, { postbacks = [], shareText } = {}) {
  if (!validateCard(card)) throw new TypeError('Invalid card');
  if (!Array.isArray(postbacks) || postbacks.length > 2 || postbacks.some(p =>
    !p || !bounded(p.label, 20) || !/^lbc1:[A-Za-z0-9_-]{43}$/.test(p.data))) throw new TypeError('Invalid postbacks');
  if (shareText !== undefined && !validateShareText(shareText)) throw new TypeError('Invalid share text');
  const body = [
    {type:'text',text:card.title,weight:'bold',size:'lg',wrap:true},
    {type:'text',text:card.summary,size:'sm',wrap:true,margin:'md'},
    ...(card.date ? [{type:'text',text:card.date,size:'xs',margin:'md',color:'#666666',wrap:true}] : []),
    ...(card.tags?.length ? [{type:'text',text:card.tags.join(' · '),size:'xs',margin:'sm',wrap:true}] : [])
  ];
  const contents = {type:'bubble',body:{type:'box',layout:'vertical',contents:body}};
  const actions = [
    ...(card.url ? [{type:'button',action:{type:'uri',label:'開啟來源',uri:card.url}}] : []),
    ...postbacks.map(p => ({type:'button',action:{type:'postback',label:p.label,data:p.data}})),
    ...(shareText ? [{type:'button',action:{type:'uri',label:'分享',uri:'https://line.me/R/share?text='+encodeURIComponent(shareText)}}] : [])
  ];
  if (actions.length) contents.footer = {type:'box',layout:'vertical',contents:actions};
  return {type:'flex',altText:card.title,contents};
}
