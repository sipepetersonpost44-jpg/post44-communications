// Request/serve approved graphic files from a single private Google Drive folder through Apps Script.
import { json, checkKey, forbidden } from '../lib/common.mjs';
import { script, viaScript } from '../lib/sheetdb.mjs';
const mimeTypes=['image/png','image/jpeg','image/webp'];
const limit=4*1024*1024;
const fileId=/^[A-Za-z0-9_-]{10,160}$/;
export default async (req)=>{
  const auth=checkKey(req);if(!auth.ok)return json(auth.status,auth.body);
  if(!viaScript())return json(503,{status:'not-configured',message:'Connect the Comms Queue Apps Script to the approved Drive folder.'});
  try{
    if(req.method==='GET'){
      const id=new URL(req.url).searchParams.get('id');
      if(id&&!fileId.test(id))return json(400,{status:'error',message:'Invalid graphic ID.'});
      const result=await script(id?'assetGet':'assetList',id?{id}:{});
      if(id){
        if(!result||!mimeTypes.includes(result.mime)||typeof result.base64!=='string'||result.base64.length>Math.ceil(limit/3)*4+4)return json(400,{status:'error',message:'Graphic unavailable or larger than 4 MB.'});
        const data=Buffer.from(result.base64,'base64');
        if(data.length>limit)return json(400,{status:'error',message:'Graphic too large.'});
        return new Response(data,{headers:{'content-type':result.mime,'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
      }
      return json(200,{status:'ok',files:Array.isArray(result)?result:[]});
    }
    if(req.method==='POST'){
      if(!['admin','editor'].includes(auth.role))return forbidden();
      const {name,mime,base64}=await req.json();
      if(!mimeTypes.includes(mime)||typeof base64!=='string'||!base64||base64.length>Math.ceil(limit/3)*4+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)||typeof name!=='string'||!name.trim())return json(400,{status:'error',message:'Use a PNG, JPG or WebP under 4 MB.'});
      const result=await script('assetUpload',{name:name.replace(/[^\w.() -]/g,'_').slice(0,120),mime,base64});
      return json(200,{status:'ok',file:result});
    }
    return json(405,{status:'error',message:'Use GET or POST.'});
  }catch{
    return json(503,{status:'not-configured',message:'The shared graphics folder is unavailable. Check DRIVE_FOLDER_ID and re-deploy the updated Apps Script with Drive permission.'});
  }
};
export const config={path:'/api/assets'};
