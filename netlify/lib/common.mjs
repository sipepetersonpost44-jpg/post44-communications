// Shared helpers. Role credentials are server-only; the legacy workspace key is the administrator key.
import { timingSafeEqual } from 'node:crypto';
export const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
export const env=k => (typeof Netlify!=='undefined' ? Netlify.env.get(k) : process.env[k] || '')?.trim() || '';
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length && timingSafeEqual(x,y);};
export function checkKey(req) {
  const keys=[['admin',env('WORKSPACE_KEY')],['editor',env('WORKSPACE_EDITOR_KEY')],['reviewer',env('WORKSPACE_REVIEWER_KEY')]].filter(([,k])=>k.length>=16);
  if(!keys.length)return {ok:false,status:503,body:{status:'not-configured',message:'Workspace keys have not been set on the server.'}};
  const got=(req.headers.get('x-workspace-key')||'').trim();
  const role=keys.find(([,k])=>equal(got,k))?.[0];
  if(!role)return {ok:false,status:401,body:{status:'unauthorised',message:'Workspace key missing or wrong.'}};
  return {ok:true,role,configuredRoles:keys.map(([r])=>r)};
}
export const forbidden=()=>json(403,{status:'forbidden',message:'Your workspace role does not permit that action.'});
export const maySave=(role,key)=>role==='admin'||(role==='editor'&&/^(event|social|editorial):/.test(key))||(role==='reviewer'&&/^review:/.test(key));
export const mayQueue=(role,status)=>role==='admin'||(role==='editor'&&status==='Needs review')||(role==='reviewer'&&status==='APPROVED - FACEBOOK');
export const mayHandoff=(role)=>role==='admin'||role==='reviewer';
// Both the verified deploy context and opt-in have to agree. Missing context fails closed.
export const liveHandoff=context=>context?.deploy?.context==='production' && env('HANDOFF_MODE')==='live';
