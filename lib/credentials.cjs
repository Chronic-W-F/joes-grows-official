const {createHash,createHmac,randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const {get,put,list,del}=require('@vercel/blob');
const {safeEqual}=require('./access.cjs');
const derive=promisify(scrypt),opts={access:'private'},params={N:32768,r:8,p:3,maxmem:64*1024*1024};
const supported=user=>user==='dave'||user==='joe';
const seed=user=>supported(user)?process.env['JG_'+user.toUpperCase()+'_HASH']:null;
const base=user=>{const h=seed(user);if(!h)throw Error('Account unavailable');return 'catalog/auth/v1/'+user+'/'+h.slice(0,32)+'/';};
const path=(user,n)=>base(user)+String(n).padStart(12,'0')+'.json';
async function files(user){let cursor,items=[];do{const r=await list({prefix:base(user),cursor,limit:100});items.push(...r.blobs.filter(b=>/\/\d{12}\.json$/.test(b.pathname)));cursor=r.hasMore?r.cursor:null;}while(cursor);return items.sort((a,b)=>b.pathname.localeCompare(a.pathname));}
async function credential(user){
 if(!seed(user))return null;
 const rows=await files(user);
 if(!rows.length)return {revision:0,version:seed(user).slice(0,16),bootstrap:true};
 const b=await get(rows[0].pathname,{...opts,useCache:false});
 if(!b||b.statusCode!==200)throw Error('Password unavailable');
 const c=await new Response(b.stream).json();
 if(!Number.isInteger(c.revision)||!/^\w{32}$/.test(c.version)||!(/^[a-f0-9]{48}$/).test(c.salt)||!(/^[a-f0-9]{128}$/).test(c.digest))throw Error('Password record invalid');
 return c;
}
async function verify(user,password,c){
 if(typeof password!=='string'||password.length===0||Buffer.byteLength(password)>256||!c)return false;
 if(c.bootstrap)return safeEqual(createHash('sha256').update(password).digest('hex'),seed(user));
 const key=await derive(password,Buffer.from(c.salt,'hex'),64,params);
 return timingSafeEqual(key,Buffer.from(c.digest,'hex'));
}
function validPassword(password,user){
 if(typeof password!=='string'||password.length<8||Buffer.byteLength(password)>256)return false;
 if(/^(.)\1+$/.test(password)||new Set(password.toLowerCase()).size<7)return false;
 const l=password.toLowerCase().replace(/[^a-z0-9]/g,'');
 return !['password','letmein','123456','joesgrows','chronicworm','qwerty'].includes(l)&&l!==user;
}
async function change(user,current,next){
 if(!validPassword(next,user))throw Object.assign(Error('Choose a strong password of at least 8 characters; avoid common passwords and repeated characters.'),{name:'PasswordValidation'});
 if(await verify(user,next,current))throw Object.assign(Error('Choose a different password.'),{name:'PasswordValidation'});
 const salt=randomBytes(24),version=randomBytes(16).toString('hex'),revision=current.revision+1;
 const digest=(await derive(next,salt,64,params)).toString('hex');
 const c={revision,version,salt:salt.toString('hex'),digest};
 try{await put(path(user,revision),JSON.stringify(c),{...opts,contentType:'application/json',addRandomSuffix:false,allowOverwrite:false});}
 catch(e){const latest=await credential(user);if(latest.version!==current.version)throw Object.assign(Error('Password changed elsewhere. Sign in again.'),{name:'PasswordConflict'});throw e;}
 // Remove retired password hashes after the new version is durable.
 try{const rows=await files(user);const older=rows.filter(r=>r.pathname<path(user,revision));if(older.length)await del(older.map(r=>r.url));}catch{console.warn('Retired password cleanup delayed');}
 return c;
}
async function reserve(prefix,max){
 for(let i=0;i<max;i++){
   const result=await list({prefix,limit:max});
   const used=new Set(result.blobs.map(b=>b.pathname));
   let slot=-1;for(let j=0;j<max;j++){if(!used.has(prefix+j)){slot=j;break;}}
   if(slot<0)return false;
   try{await put(prefix+slot,'1',{...opts,addRandomSuffix:false,allowOverwrite:false,contentType:'text/plain',ttlDays:1});return true;}
   catch(e){const again=await list({prefix,limit:max});if(!again.blobs.some(b=>b.pathname===prefix+slot))throw e;}
 }
 return false;
}
async function limited(req,user){
 const window=Math.floor(Date.now()/900000);
 const client=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0].trim();
 const id=createHmac('sha256',process.env.JG_SESSION_SECRET).update(client).digest('hex').slice(0,24);
 const p='catalog/auth/limits/'+user+'/'+window+'/';
 return !(await reserve(p+'ip-'+id+'/',8))||!(await reserve(p+'account/',25));
}
module.exports={supported,credential,verify,change,validPassword,limited};
