const {get,put,list,del}=require('@vercel/blob');
const {createHash,timingSafeEqual,randomBytes}=require('node:crypto');
const {initial,validate,visible,hasAsset,clone}=require('../lib/catalog.cjs');
const {sign,read,cookie,setCookie,safeEqual}=require('../lib/access.cjs');
const key='catalog/v1/state.json', opts={access:'private'};
const secret=()=>process.env.JG_SESSION_SECRET;
function auth(req){const s=read(cookie(req,'jg_session'),secret(),'jg');return s&&['dave','joe'].includes(s.user)&&s.version===process.env['JG_'+s.user.toUpperCase()+'_HASH']?.slice(0,16)?s:null}
function sameOrigin(req){try{return new URL(req.headers.origin).host===req.headers.host}catch{return false}}
const prefix='catalog/v2/revisions/';
const revisionPath=n=>prefix+String(n).padStart(12,'0')+'.json';
async function revisionFiles(){let cursor,all=[];do{const r=await list({prefix,cursor,limit:100});all.push(...r.blobs.filter(b=>/^catalog\/v2\/revisions\/\d{12}\.json$/.test(b.pathname)));cursor=r.hasMore?r.cursor:null;}while(cursor);return all.sort((a,b)=>b.pathname.localeCompare(a.pathname));}
async function state(){
 const files=await revisionFiles();
 const path=files[0]?.pathname||key;
 const b=await get(path,{...opts,useCache:false});
 if(!b||b.statusCode!==200){if(files.length)throw Error('Revision unavailable');return {data:initial(),etag:null};}
 return {data:await new Response(b.stream).json(),etag:b.blob.etag};
}
async function save(data,etag){
 const path=revisionPath(data.revision);
 try{await put(path,JSON.stringify(data),{...opts,contentType:'application/json',addRandomSuffix:false,allowOverwrite:false});}
 catch(e){const current=await state();if(current.data.revision>=data.revision)throw Object.assign(Error('Concurrent revision'),{name:'BlobPreconditionFailedError'});throw e;}
 try{const files=await revisionFiles();if(files.length>20)await del(files.slice(20).map(b=>b.url));}catch(e){console.warn('Catalog revision cleanup delayed');}
}
const send=(res,status,data)=>res.status(status).json(data);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const action=req.query.action||'public';
 if(!process.env.BLOB_READ_WRITE_TOKEN||!secret())return send(res,503,{error:'Management not configured'});
 if(req.method!=='GET'&&!sameOrigin(req))return send(res,403,{error:'Invalid origin'});
 try{
 if(action==='login'&&req.method==='POST'){
   const user=String(req.body?.user||'').toLowerCase(),code=String(req.body?.code||'');
   const hash=process.env['JG_'+user.toUpperCase()+'_HASH'];
   if(!['dave','joe'].includes(user)||!hash||code.length>128||!safeEqual(createHash('sha256').update(code).digest('hex'),hash))return send(res,401,{error:'Invalid account or access code'});
   res.setHeader('Set-Cookie',setCookie('jg_session',sign({kind:'jg',user,version:hash.slice(0,16),exp:Date.now()+8*3600000},secret()),28800));
   return send(res,200,{user});
 }
 if(action==='logout'&&req.method==='POST'){res.setHeader('Set-Cookie',setCookie('jg_session','',0));return send(res,200,{ok:true});}
 const s=auth(req);
 if(action==='public'&&req.method==='GET'){const {data}=await state();return send(res,200,visible(data.live));}
 if(action==='asset'&&req.method==='GET'){
   const name=String(req.query.name||'');if(!/^@asset-[a-f0-9]{64}\.jpg$/.test(name))return send(res,404,{error:'Not found'});
   const {data}=await state();if(!s&&!hasAsset(visible(data.live),name))return send(res,404,{error:'Not found'});
   const b=await get('catalog/assets/'+name.slice(1),opts);if(!b||b.statusCode!==200)return send(res,404,{error:'Not found'});
   res.setHeader('Content-Type','image/jpeg');res.setHeader('Cache-Control',s?'no-store':'public,max-age=300');return res.send(Buffer.from(await new Response(b.stream).arrayBuffer()));
 }
 if(!s)return send(res,401,{error:'Sign in to manage the catalog'});
 if(action==='admin'&&req.method==='GET'){const {data}=await state();return send(res,200,{...data,user:s.user});}
 if(action==='upload'&&req.method==='POST'){
   const b=Buffer.from(String(req.body?.jpeg||''),'base64');
   if(b.length<10||b.length>600000||b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)return send(res,400,{error:'Upload a compressed JPEG under 600 KB'});
   const name='@asset-'+createHash('sha256').update(b).digest('hex')+'.jpg';
   await put('catalog/assets/'+name.slice(1),b,{...opts,contentType:'image/jpeg',addRandomSuffix:false,allowOverwrite:true});return send(res,200,{name});
 }
 if(['save','publish','restore'].includes(action)&&req.method==='POST'){
   const {data,etag}=await state();if(data.revision!==req.body?.revision)return send(res,409,{error:'Another editor changed the catalog. Reload before saving.'});
   if(action==='restore'){data.draft=clone(data.live);}
   else data.draft=validate(req.body.draft);
   if(action==='publish'){data.live=clone(data.draft);}
   data.revision+=1;await save(data,etag);return send(res,200,{...data,user:s.user});
 }
 return send(res,405,{error:'Unsupported action'});
 }catch(e){console.error('catalog action error',action,e?.name,String(e?.message||'').slice(0,160));return send(res,e?.name==='BlobPreconditionFailedError'?409:400,{error:e?.name==='BlobPreconditionFailedError'?'Catalog changed; reload and retry.':e?.message?.startsWith('Invalid')||e?.message?.startsWith('Wrap pack')?e.message:'Catalog request failed. Try again.'});}
};
