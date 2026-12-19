import { json, checkKey, liveHandoff } from '../lib/common.mjs';
export default async (req,context)=>{
  if(req.method!=='GET')return json(405,{status:'error',message:'Use GET.'});
  const auth=checkKey(req);
  return auth.ok?json(200,{status:'ok',role:auth.role,configuredRoles:auth.configuredRoles,handoffMode:liveHandoff(context)?'live':'test'}):json(auth.status,auth.body);
};
export const config={path:'/api/access'};
