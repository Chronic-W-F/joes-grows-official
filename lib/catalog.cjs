const seed=require('./catalog-seed.json');
const clone=x=>JSON.parse(JSON.stringify(x));
const initial=()=>({revision:0,draft:clone(seed),live:clone(seed)});
const string=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
const image=x=>typeof x==='string'&&(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,179}\.(png|webp|jpg|jpeg)$/i.test(x)||/^@asset-[a-f0-9]{64}\.jpg$/.test(x));
const price=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0.01&&x<=9999&&Math.abs(x*100-Math.round(x*100))<1e-6;
const validLinkUrl=x=>{if(typeof x!=='string'||x.length>2048||!/^https:\/\//i.test(x)||/[\s\\]/.test(x))return false;try{const u=new URL(x);return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}};
const uniq=a=>new Set(a).size===a.length;
function validate(x){
 if(!x||!Array.isArray(x.sections)||x.sections.length>30||!Array.isArray(x.products)||x.products.length>150||!Array.isArray(x.requests)||x.requests.length>100)throw Error('Too many records or invalid catalog.');
 const ids=x.sections.map(s=>s.id);
 const links=x.links===undefined?[]:x.links;
 if(!uniq(ids)||!x.sections.every(s=>/^[a-z][a-z0-9-]{0,40}$/.test(s.id)&&string(s.name,80)&&typeof s.enabled==='boolean'&&(s.kind===undefined||s.kind==='links')))throw Error('Invalid or duplicate section.');
 if(!uniq(x.products.map(p=>p.code)))throw Error('Duplicate product code.');
 for(const p of x.products){
 if(!/^[A-Z0-9-]{1,40}$/.test(p.code)||!ids.includes(p.section)||x.sections.find(s=>s.id===p.section)?.kind==='links'||!string(p.name,150)||typeof p.description!=='string'||p.description.length>1500||!price(p.price)||!['free','apparel','buttons','sticker','wraps'].includes(p.shippingTier)||typeof p.enabled!=='boolean'||!image(p.image))throw Error('Invalid product: '+p.code);
 if(p.gallery&&(!Array.isArray(p.gallery)||p.gallery.length>40||!p.gallery.every(image)))throw Error('Invalid gallery.');
 const groups=p.optionGroups||[];
 if(!Array.isArray(groups)||groups.length>6||!uniq(groups.map(g=>g.label))||!groups.every(g=>string(g.label,60)&&Array.isArray(g.options)&&g.options.length>0&&g.options.length<=70&&uniq(g.options)&&g.options.every(v=>string(v,120))))throw Error('Invalid product options.');
 const opts=groups.flatMap(g=>g.options),first=groups[0]?.options||[];
 if(p.priceByOption&&Object.entries(p.priceByOption).some(([k,v])=>!first.includes(k)||!price(v)))throw Error('Invalid option price.');
 if(p.imageByOption&&Object.entries(p.imageByOption).some(([k,v])=>!opts.includes(k)||!image(v)))throw Error('Invalid option image.');
 if(p.imageOptionIndex!==undefined&&(!Number.isInteger(p.imageOptionIndex)||p.imageOptionIndex<0||p.imageOptionIndex>=groups.length))throw Error('Invalid image option group.');
 if(p.designPicker&&(!groups[p.imageOptionIndex||0]||!p.imageByOption))throw Error('Invalid photo picker.');
 if(p.wrapBundle){const original=seed.products.find(p=>p.wrapBundle);if(p.code!==original.code||JSON.stringify(groups)!==JSON.stringify(original.optionGroups))throw Error('Wrap pack options are managed by the developer.');}
 if(p.priceDisplay!==undefined&&(typeof p.priceDisplay!=='string'||p.priceDisplay.length>150))throw Error('Invalid price label.');
 if(p.optionHelp!==undefined&&(typeof p.optionHelp!=='string'||p.optionHelp.length>500))throw Error('Invalid help text.');
 }
 if(!Array.isArray(links)||links.length>100||!uniq(links.map(l=>l?.id)))throw Error('Invalid or duplicate custom links.');
 for(const l of links){
  if(!l||!/^link-[a-z0-9-]{1,40}$/.test(l.id)||!ids.includes(l.section)||!string(l.name,150)||typeof l.description!=='string'||l.description.length>1500||!string(l.button,60)||typeof l.enabled!=='boolean'||!(l.image===''||image(l.image))||!(validLinkUrl(l.url)||(!l.enabled&&l.url==='')))throw Error('Invalid custom link. Enter a complete HTTPS address before enabling it.');
 }
 if(!x.requests.every(r=>string(r.text,1500)&&typeof r.date==='string'&&typeof r.by==='string'))throw Error('Invalid change request.');
 if(JSON.stringify(x).length>700000)throw Error('Catalog too large.');
 return x;
}
function visible(x){const sections=x.sections.filter(s=>s.enabled&&(s.kind!=='links'||(x.links||[]).some(l=>l.section===s.id&&l.enabled&&validLinkUrl(l.url))));return {sections,products:x.products.filter(p=>p.enabled&&sections.some(s=>s.id===p.section)),links:(x.links||[]).filter(l=>l.enabled&&validLinkUrl(l.url)&&sections.some(s=>s.id===l.section)).map(({id,section,name,description,button,url,image})=>({id,section,name,description,button,url,image}))};}
function hasAsset(x,name){return x.products.some(p=>p.image===name||p.gallery?.includes(name)||Object.values(p.imageByOption||{}).includes(name))||(x.links||[]).some(l=>l.image===name);}
module.exports={initial,validate,visible,hasAsset,clone};
