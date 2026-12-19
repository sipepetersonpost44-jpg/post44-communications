// Resize, compress and strip metadata without cropping the artwork or changing the original.
export const IMAGE_PROFILES={email:{label:'Email · JPEG (1200 px max)',max:1200,mime:'image/jpeg',ext:'jpg',quality:0.88},web:{label:'Website · WebP (1600 px max)',max:1600,mime:'image/webp',ext:'webp',quality:0.88},graphics:{label:'High quality graphic · PNG (1600 px max)',max:1600,mime:'image/png',ext:'png'}};
export function fitDimensions(width,height,max){
  if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(max)||width<=0||height<=0||max<=0)throw Error('Invalid image dimensions');
  const scale=Math.min(1,max/Math.max(width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
export function sizeLabel(bytes){return bytes>=1048576?(bytes/1048576).toFixed(1)+' MB':Math.max(1,Math.round(bytes/1024))+' KB';}
export function reduction(before,after){return before>0?Math.round((1-after/before)*100):0;}
export async function optimizeImage(source,profileName='email'){
  if(!source||!/^image\/(png|jpeg|webp)$/.test(source.type)||source.size>12*1024*1024)throw Error('Choose a PNG, JPEG or WebP under 12 MB.');
  const profile=IMAGE_PROFILES[profileName];if(!profile)throw Error('Choose an image format.');
  const url=URL.createObjectURL(source);
  try{
    const im=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('This image cannot be opened.'));i.src=url;});
    const original={width:im.naturalWidth,height:im.naturalHeight};
    const {width,height}=fitDimensions(original.width,original.height,profile.max);
    const cv=document.createElement('canvas');cv.width=width;cv.height=height;
    const ctx=cv.getContext('2d');
    ctx.imageSmoothingQuality='high';
    if(profile.mime==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);}
    ctx.drawImage(im,0,0,width,height);
    const blob=await new Promise((resolve,reject)=>cv.toBlob(b=>b?resolve(b):reject(Error('Could not encode image')),profile.mime,profile.quality));
    if(blob.type!==profile.mime)throw Error('This browser does not support the selected image format.');
    // Avoid increasing size when the source is already compliant.
    const output=source.type===profile.mime&&width===original.width&&height===original.height&&source.size<blob.size?source:blob;
    return {blob:output,width,height,originalWidth:original.width,originalHeight:original.height,originalBytes:source.size,bytes:output.size,profile:profileName,ext:profile.ext};
  }finally{URL.revokeObjectURL(url);}
}
