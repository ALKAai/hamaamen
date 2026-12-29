/* מעטפת האפליקציה העצמאית: התחברות, שמירה מול Supabase, עבודה בלי חיבור */
(()=>{
const URL_='https://zlxydfuskhgcsjkeblrl.supabase.co',KEY='sb_publishable_65ao2LIwxmp7jzH-qzaKlw_Fs_ZHI0b';
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}},put=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
let ses=get('hm-session',null),cache=get('hm-cache',{}),queue=get('hm-queue',{}),subs=[],busy=null,refreshing=null,go;
const ready=new Promise(r=>go=r);
const now=()=>Date.now()/1000;
async function auth(path,body,token){
  const r=await fetch(URL_+'/auth/v1/'+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body||{})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.msg||j.error_description||'auth'),{status:r.status,code:j.error_code||j.code});return j;
}
const keep=j=>{ses={at:j.access_token,rt:j.refresh_token,exp:now()+(j.expires_in||3600)};put('hm-session',ses)};
async function token(force){
  if(!ses)throw new Error('no session');
  if(!force&&ses.exp-now()>60)return ses.at;
  refreshing=refreshing||auth('token?grant_type=refresh_token',{refresh_token:ses.rt}).then(keep).finally(()=>refreshing=null);
  try{await refreshing}catch(e){if(e.status>=400&&e.status<500&&e.status!==429){ses=null;localStorage.removeItem('hm-session');login('צריך להתחבר מחדש.')}throw e}
  return ses.at;
}
async function rest(q,opt={},again){
  const t=await token(again);
  const r=await fetch(URL_+'/rest/v1/docs'+q,{...opt,headers:{apikey:KEY,Authorization:'Bearer '+t,'Content-Type':'application/json',...opt.headers}});
  if(r.status===401&&!again)return rest(q,opt,true);
  if(!r.ok)throw Object.assign(new Error('rest '+r.status),{status:r.status});return r;
}
/* צילומי אוכל: תיקייה פרטית, קישור זמני ל-7 ימים */
async function store(path,opt){
  const r=await fetch(URL_+'/storage/v1/'+path,{...opt,headers:{apikey:KEY,Authorization:'Bearer '+await token(),...opt.headers}});
  if(!r.ok)throw Object.assign(new Error('storage '+r.status),{status:r.status});return r.json();
}
async function photo(blob){
  const f=new Date().toISOString().slice(0,10)+'-'+crypto.randomUUID()+'.jpg';
  await store('object/food/'+f,{method:'POST',headers:{'Content-Type':'image/jpeg'},body:blob});
  const j=await store('object/sign/food/'+f,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"expiresIn":604800}'});
  return{file:f,url:URL_+'/storage/v1'+j.signedURL};
}
const delPhoto=f=>store('object/food',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:[f]})});
const saveQ=()=>{put('hm-queue',queue);put('hm-cache',cache)};
function emit(){for(const s of subs){const pre=s.c+'/',docs=Object.keys(cache).filter(k=>k.startsWith(pre)).map(k=>({id:k.slice(pre.length),data:()=>cache[k]}));s.fn({docs,metadata:{fromCache:!fresh}})}}
let fresh=false;
async function flush(){
  for(const p of Object.keys(queue)){const v=queue[p];
    if(v===null)await rest('?path=eq.'+encodeURIComponent(p),{method:'DELETE'});
    else await rest('?on_conflict=path',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({path:p,data:v})});
    if(queue[p]===v){delete queue[p];saveQ()}
  }
}
function sync(){
  if(busy)return busy;
  return busy=(async()=>{
    try{
      await flush();
      const rows=await(await rest('?select=path,data')).json();
      const c={};rows.forEach(r=>c[r.path]=r.data);for(const p in queue){if(queue[p]===null)delete c[p];else c[p]=queue[p]}
      cache=c;fresh=true;saveQ();emit();note('');
    }catch(e){note(ses?'אין חיבור כרגע. הכול נשמר במכשיר ויעלה כשהחיבור יחזור.':'')}
    finally{busy=null}
  })();
}
function note(t){let e=document.getElementById('netNote');if(!e){if(!t)return;e=document.createElement('div');e.id='netNote';e.className='local';e.setAttribute('role','status');document.body.prepend(e)}e.textContent=t;e.hidden=!t}
const db={
  doc:p=>({
    set:async d=>{cache[p]=d;queue[p]=d;saveQ();push()},
    delete:async()=>{delete cache[p];queue[p]=null;saveQ();push()}
  }),
  collection:c=>({onSnapshot:fn=>{subs.push({c,fn});if(fresh||Object.keys(cache).length)setTimeout(emit);sync()}})
};
const push=()=>flush().then(()=>note('')).catch(()=>note('אין חיבור כרגע. הכול נשמר במכשיר ויעלה כשהחיבור יחזור.'));
addEventListener('online',()=>ses&&sync());
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ses&&subs.length)sync()});

/* ---------- מסך התחברות ---------- */
const MSG={invalid_credentials:'המייל או הסיסמה לא נכונים.',email_not_confirmed:'צריך לאשר קודם את המייל. שלחנו הודעה עם קישור.',user_already_exists:'כבר יש חשבון עם המייל הזה. אפשר להתחבר.',weak_password:'הסיסמה קצרה או פשוטה מדי. לפחות 8 תווים.',over_email_send_rate_limit:'נשלחו יותר מדי מיילים. לנסות שוב בעוד שעה.',email_address_not_authorized:'אי אפשר לשלוח מייל לכתובת הזאת.'};
function login(msg='',mode='in'){
  let o=document.getElementById('login');if(!o){o=document.createElement('div');o.id='login';o.className='overlay';o.style.zIndex=40;document.body.append(o)}
  const up=mode==='up',np=mode==='new';
  o.innerHTML=`<div class="wrap" style="max-width:440px"><div class="big" style="font-size:96px">המאמן</div>
  <h1 style="font-size:24px;margin-bottom:14px">${np?'סיסמה חדשה':up?'פתיחת חשבון':'התחברות'}</h1>
  <form id="loginForm" class="stack">
  ${np?'':'<div><label for="lgMail">מייל</label><input id="lgMail" type="email" dir="ltr" autocomplete="username" required></div>'}
  <div><label for="lgPass">סיסמה${up||np?' (לפחות 8 תווים)':''}</label><input id="lgPass" type="password" dir="ltr" minlength="8" autocomplete="${up||np?'new-password':'current-password'}" required></div>
  <p class="note" id="lgMsg" role="status" ${msg?'':'hidden'}></p>
  <button class="pri" type="submit">${np?'שמירה':up?'פתיחת חשבון':'כניסה'}</button>
  ${np?'':`<button class="ghost" type="button" id="lgSwap">${up?'כבר יש לי חשבון':'פתיחת חשבון בפעם הראשונה'}</button>`}</form></div>`;
  const say=t=>{const m=document.getElementById('lgMsg');m.textContent=t;m.hidden=!t};say(msg);
  const sw=document.getElementById('lgSwap');if(sw)sw.onclick=()=>login('',up?'in':'up');
  document.getElementById('loginForm').onsubmit=async ev=>{
    ev.preventDefault();ev.stopPropagation();const b=ev.target.querySelector('[type=submit]');b.disabled=true;say('');
    const email=document.getElementById('lgMail')?.value.trim(),password=document.getElementById('lgPass').value;
    try{
      if(np){const r=await fetch(URL_+'/auth/v1/user',{method:'PUT',headers:{apikey:KEY,Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({password})});if(!r.ok)throw new Error()}
      else if(up){const j=await auth('signup?redirect_to='+encodeURIComponent(location.origin+location.pathname),{email,password});
        if(!j.access_token)return login('נשלח אלייך מייל עם קישור אישור. אחרי הלחיצה עליו חוזרים לכאן ומתחברים.');keep(j)}
      else keep(await auth('token?grant_type=password',{email,password}));
      o.remove();go();if(subs.length)sync();
    }catch(e){b.disabled=false;say(e instanceof TypeError?'אין חיבור לאינטרנט.':MSG[e.code]||'לא הצליח. לנסות שוב.')}
  };
}
async function logout(){
  try{await flush()}catch(e){if(Object.keys(queue).length&&!confirm('יש נתונים שעוד לא נשמרו ברשת. להתנתק ולאבד אותם?'))return}
  try{await auth('logout?scope=local',{},await token())}catch(e){}
  ['hm-session','hm-cache','hm-queue','coach-local-v1'].forEach(k=>localStorage.removeItem(k));location.hash='';location.reload();
}
const h=new URLSearchParams(location.hash.slice(1));
if(h.get('access_token')){keep({access_token:h.get('access_token'),refresh_token:h.get('refresh_token'),expires_in:+h.get('expires_in')});history.replaceState(null,'',location.pathname)}
const tts={speak:async(t,o)=>{const u=new SpeechSynthesisUtterance(t);u.lang=o?.language==='he'?'he-IL':o?.language||'he-IL';speechSynthesis.cancel();speechSynthesis.speak(u)},stop:()=>speechSynthesis.cancel()};
/* ---------- עדכון גרסה: נבדק בפתיחה ובכל חזרה לאפליקציה ---------- */
const V=window.hmV||'';let newV='';
const idle=()=>['overlay','dialog'].every(i=>document.getElementById(i)?.hidden!==false)&&!(/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)&&document.activeElement.value);
const swap=()=>{sessionStorage.setItem('hm-tried',newV);location.reload()};
async function update(manual){
  try{const r=await fetch('version.txt?'+Date.now(),{cache:'no-store'});if(!r.ok)throw 0;newV=(await r.text()).trim()}catch(e){return 'offline'}
  if(!/^\d{12}$/.test(newV)||newV===V)return 'ok';
  if(manual||(idle()&&sessionStorage.getItem('hm-tried')!==newV)){swap();return 'new'}
  return 'wait';
}
if(V){
  addEventListener('load',()=>setTimeout(update,800));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
  addEventListener('hashchange',()=>{if(newV&&newV!==V)update()});
}
window.coachApp={photo,delPhoto,version:V,update,ready,logout,use:n=>n==='db'?Promise.resolve(db):n==='tts'&&'speechSynthesis'in window?Promise.resolve(tts):Promise.reject(new Error('unavailable'))};
addEventListener('DOMContentLoaded',()=>{if(!ses)login();else if(h.get('type')==='recovery')login('','new');else go()});
if('serviceWorker'in navigator&&isSecureContext)navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
