const {createHmac, timingSafeEqual, randomBytes} = require('node:crypto');
const token = () => randomBytes(32).toString('base64url');
const safeEqual = (a,b) => {
  const x=Buffer.from(typeof a==='string'?a:''), y=Buffer.from(typeof b==='string'?b:'');
  return x.length===y.length&&x.length>0&&timingSafeEqual(x,y);
};
function sign(value, secret) {
  const encoded=Buffer.from(JSON.stringify(value)).toString('base64url');
  return encoded+'.'+createHmac('sha256',secret).update(encoded).digest('base64url');
}
function read(raw,secret,kind,now=Date.now()) {
  if (!secret||typeof raw!=='string'||raw.length>4096) return null;
  try {
    const [part,tag,extra]=raw.split('.');
    if(!part||!tag||extra!==undefined||!safeEqual(tag,createHmac('sha256',secret).update(part).digest('base64url')))return null;
    const value=JSON.parse(Buffer.from(part,'base64url').toString());
    return value.kind===kind&&Number.isSafeInteger(value.exp)&&value.exp>now?value:null;
  }catch{return null;}
}
function approved(email,list) {
  return typeof email==='string'&&!!email&&String(list||'').split(',').some(x=>x.trim().toLowerCase()===email.toLowerCase());
}
function session(req, env=process.env) {
  const value=read(cookie(req,'jg_session'),env.JG_SESSION_SECRET,'session');
  return value&&approved(value.email,env.JG_EDITORS)?value:null;
}
function cookie(req,name) {
  return String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
}
function setCookie(name,value,age) {
  return name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
}
module.exports={sign,read,approved,session,cookie,token,setCookie,safeEqual};
