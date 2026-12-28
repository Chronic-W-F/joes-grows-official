const $=id=>document.getElementById(id);
let draft=null,live=null,rev=0,user=null,dirty=false,busy=false;
const src=n=>n?.startsWith('@asset-')?'/api/catalog?action=asset&name='+encodeURIComponent(n):'/images/'+n;
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function btn(text,fn,cls='secondary'){const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;}
function note(t){$('notice').textContent=t;}
function edited(){dirty=true;summary();}
function field(label,value,change,type='text'){const wrap=el('label',label);const input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;if(type==='number'){input.min='.01';input.max='9999';input.step='.01';}input.value=value??'';input.oninput=()=>{change(type==='number'?Number(input.value):input.value);edited();};wrap.append(input);return wrap;}
function select(label,value,opts,change){const wrap=el('label',label),i=el('select');for(const o of opts){const v=el('option',o.label);v.value=o.value;i.append(v);}i.value=value;i.onchange=()=>{change(i.value);edited();};wrap.append(i);return wrap;}
function check(label,v,change){const l=el('label'),i=el('input');i.type='checkbox';i.checked=!!v;i.onchange=()=>{change(i.checked);edited();};l.append(i,document.createTextNode(label));return l;}
async function api(action,data){const r=await fetch('/api/catalog?action='+action,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});let b;try{b=await r.json()}catch{throw Error('Website request failed. Please try again.');}if(!r.ok)throw Error(b.error||'Request failed');return b;}
function load(b){draft=b.draft;live=b.live;rev=b.revision;user=b.user;dirty=false;$('manager').hidden=false;$('login').hidden=true;$('who').textContent='Signed in as '+(user==='joe'?'Joe':'Dave');render();note('Catalog loaded. Your changes stay private until you publish.');}
async function reload(confirmLose=false){if(confirmLose&&dirty&&!confirm('Discard unsaved changes and reload?'))return;try{load(await api('admin'))}catch(e){$('manager').hidden=true;$('login').hidden=false;note('Please sign in with your password or initial access code.');}}
$('loginForm').onsubmit=async e=>{e.preventDefault();try{await api('login',{user:$('account').value,code:$('code').value});$('code').value='';await reload()}catch(e){note(e.message)}};
$('logout').onclick=async()=>{if(dirty&&!confirm('Sign out and discard unsaved changes?'))return;await api('logout',{});draft=null;location.reload();};
$('reload').onclick=()=>reload(true);
$('passwordForm').onsubmit=async e=>{
 e.preventDefault();
 const current=$('currentPassword').value,next=$('newPassword').value,confirm=$('confirmPassword').value,status=$('passwordStatus');
 if(next!==confirm){status.textContent='New passwords do not match.';return;}
 $('changePassword').disabled=true;status.textContent='Changing your password…';
 try{await api('change-password',{current,next,confirm});e.target.reset();status.textContent='Password changed. Your old code no longer works. Use your new password next time.';note('Password changed successfully. Your catalog is unchanged.');}
 catch(err){status.textContent=err.message;}
 finally{$('changePassword').disabled=false;}
};

function move(a,i,dir){let n=i+dir;if(n<0||n>=a.length)return;[a[i],a[n]]=[a[n],a[i]];edited();render();}
function unique(prefix){return prefix+'-'+crypto.randomUUID().slice(0,8)}
$('addSection').onclick=()=>{draft.sections.push({id:unique('section'),name:'New section',enabled:false});edited();render();};
$('addProduct').onclick=()=>{if(!draft.sections.length)return note('Create a section first.');draft.products.push({code:unique('JG').toUpperCase(),name:'New product',description:'',price:1,shippingTier:'apparel',image:'',section:draft.sections[0].id,enabled:false,optionGroups:[]});edited();render();$('products').lastElementChild.open=true;$('products').lastElementChild.scrollIntoView({block:'start'});};
function renderSections(){const host=$('sections');host.replaceChildren();draft.sections.forEach((s,i)=>{const row=el('div',undefined,'sectionrow');row.append(field('Section name',s.name,v=>s.name=v),check('Visible',s.enabled,v=>s.enabled=v),btn('↑',()=>move(draft.sections,i,-1)),btn('↓',()=>move(draft.sections,i,1)));host.append(row);});}
async function jpeg(file){if(!file||!file.type.startsWith('image/'))throw Error('Choose an image file.');const img=await createImageBitmap(file);const canvas=document.createElement('canvas');const scale=Math.min(1,1200/Math.max(img.width,img.height));canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();let quality=.83,data=canvas.toDataURL('image/jpeg',quality);while(data.length>780000&&quality>.2){quality-=.1;data=canvas.toDataURL('image/jpeg',quality);}if(data.length>780000)throw Error('Image is too large. Try a smaller file.');return data.split(',')[1];}
function upload(label,set){const l=el('label',label),i=el('input');i.type='file';i.accept='image/*';i.onchange=async()=>{try{if(!i.files[0])return; i.disabled=true;note('Uploading image…');const b=await api('upload',{jpeg:await jpeg(i.files[0])});set(b.name);edited();note('Image uploaded. Save or publish when ready.');}catch(e){note(e.message)}finally{i.disabled=false;i.value='';}};l.append(i);return l;}
function thumb(n){const i=el('img',undefined,'imgThumb');if(n)i.src=src(n);i.alt='Product photo';i.onerror=()=>i.removeAttribute('src');return i;}
function renderProducts(){const host=$('products');host.replaceChildren();draft.products.forEach((p,idx)=>{
 const card=el('details',undefined,'product');const sum=el('summary');const image=thumb(p.image),text=el('div');text.append(el('h3',p.name),el('span',p.code+' · $'+p.price.toFixed(2)+' · '+(p.enabled?'Enabled':'Hidden'),'pill'));sum.append(image,text);card.append(sum);
 const fields=el('div',undefined,'fields');
 fields.append(field('Product name',p.name,v=>{p.name=v;text.firstChild.textContent=v}),field('Base price ($)',p.price,v=>{p.price=v;delete p.priceDisplay},'number'),select('Section',p.section,draft.sections.map(s=>({label:s.name,value:s.id})),v=>p.section=v),select('Delivery preset',p.shippingTier,[['FREE shipping','free'],['$10 flat','apparel'],['$10 buttons','buttons'],['$1 sticker','sticker'],['$3 wraps','wraps']].map(x=>({label:x[0],value:x[1]})),v=>p.shippingTier=v),check('Enabled / available',p.enabled,v=>p.enabled=v),field('Description',p.description,v=>p.description=v,'textarea'));card.append(fields);
 const main=el('div',undefined,'imgline');main.append(thumb(p.image),upload('Replace main photo',name=>{p.image=name;main.firstChild.src=src(name);image.src=src(name)}));card.append(main);
 const gallery=el('div');function renderGallery(){gallery.replaceChildren(el('h3','Gallery photos'));(p.gallery||[]).forEach((n,i)=>{let row=el('div',undefined,'imgline');row.append(thumb(n),upload('Replace',name=>{p.gallery[i]=name;renderGallery()}),btn('Remove',()=>{p.gallery.splice(i,1);edited();renderGallery()}));gallery.append(row)});gallery.append(upload('Add gallery photo',name=>{(p.gallery??=[]).push(name);renderGallery()}));}renderGallery();card.append(gallery);
 const options=el('div');function renderOptions(){options.replaceChildren(el('h3','Options / designs'));const wrapProtected=!!p.wrapBundle;if(wrapProtected)options.append(el('p','Wrap bundle choices are fixed to preserve checkout rules. Prices and photos remain editable.'));
 (p.optionGroups||[]).forEach((g,gi)=>{const block=el('div',undefined,'variant');block.append(el('h3',g.label));
 if(!wrapProtected)block.append(field('Option group label',g.label,v=>g.label=v));
 g.options.forEach((o,oi)=>{const row=el('div',undefined,'option');
 if(wrapProtected)row.append(el('p',o));else row.append(field('Choice name',o,v=>{const old=g.options[oi];g.options[oi]=v;if(p.priceByOption&&Object.hasOwn(p.priceByOption,old)){p.priceByOption[v]=p.priceByOption[old];delete p.priceByOption[old];}if(p.imageByOption&&Object.hasOwn(p.imageByOption,old)){p.imageByOption[v]=p.imageByOption[old];delete p.imageByOption[old];}}));
 if(gi===0){const f=field('Override $',p.priceByOption?.[o]??'',v=>{const name=g.options[oi];if(v>0)(p.priceByOption??={})[name]=v;else if(p.priceByOption)delete p.priceByOption[name];delete p.priceDisplay},'number');f.querySelector('input').placeholder='Base price';row.append(f);}
 if(gi===(p.imageOptionIndex||0)||p.imageByOption?.[o]){let photo=el('div');if(p.imageByOption?.[o])photo.append(thumb(p.imageByOption[o]));photo.append(upload('Choice photo',name=>{(p.imageByOption??={})[g.options[oi]]=name;renderOptions()}));row.append(photo);}
 if(!wrapProtected)row.append(btn('Remove',()=>{const name=g.options[oi];g.options.splice(oi,1);if(p.priceByOption)delete p.priceByOption[name];if(p.imageByOption)delete p.imageByOption[name];if(!g.options.length){p.optionGroups.splice(gi,1);delete p.designPicker;delete p.imageOptionIndex;}edited();renderOptions()},'danger'));block.append(row);});
 if(!wrapProtected)block.append(btn('+ Choice',()=>{g.options.push('New option '+(g.options.length+1));edited();renderOptions()}));options.append(block);});
 if(!wrapProtected)options.append(btn('+ Option group',()=>{(p.optionGroups??=[]).push({label:'New group '+((p.optionGroups||[]).length+1),options:['New option']});edited();renderOptions()}));}
 renderOptions();card.append(options);host.append(card);
 });}
function summary(){if(!draft)return;const enabled=draft.sections.filter(s=>s.enabled);$('summary').replaceChildren(...enabled.map(s=>el('div',s.name+' · '+draft.products.filter(p=>p.enabled&&p.section===s.id).length+' available product(s)','summary-line')));$('save').disabled=busy;$('publish').disabled=busy;$('restore').disabled=busy;}
function render(){renderSections();renderProducts();$('requests').replaceChildren(...draft.requests.map(r=>el('p',r.date.slice(0,10)+' · '+r.by+': '+r.text)));summary();}
$('addRequest').onclick=()=>{const t=$('request').value.trim();if(!t)return;draft.requests.push({text:t,date:new Date().toISOString(),by:user});$('request').value='';edited();render();note('Request added. Save draft to keep it.');};
async function write(action){if(busy)return;if(action==='publish'&&!confirm('Publish these changes to the storefront?'))return;if(action==='restore'&&!confirm('Restore the draft to the current live catalog?'))return;busy=true;summary();try{const data=await api(action,{revision:rev,draft});load(data);note(action==='publish'?'Published! Refresh the storefront to see your changes.':action==='restore'?'Draft restored from live version.':'Draft saved. Customers cannot see the changes yet.');}catch(e){note(e.message)}finally{busy=false;summary()}}
$('save').onclick=()=>write('save');$('publish').onclick=()=>write('publish');$('restore').onclick=()=>write('restore');
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
reload();
