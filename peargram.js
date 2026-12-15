(function(){
"use strict";
const SUPABASE_URL="https://ycfxzesdzilywqqeevpz.supabase.co";
const SUPABASE_ANON_KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJ5Y2Z4emVzZHpseXdxcWV2cHoiLCJyb2xlIjoiYW5vbiIsImlhdCI6MTc5NTMwOTc5NSwiZXhwIjoyMTEwODg1Nzk1fQ.SOPuogHEyJVku-C41lNnzrXB6meGxlD_QIgf-NrAfvA";
const ENDPOINT=SUPABASE_URL+"/functions/v1/peargram";
function el(tag,styles,text){const n=document.createElement(tag);n.style.cssText=styles;if(text)n.textContent=text;return n;}
async function call(action,amount){
 const tg=window.Telegram&&window.Telegram.WebApp;
 if(!tg||!tg.initData)throw new Error("Открой игру через кнопку запуска бота в Telegram.");
 const r=await fetch(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json","apikey":SUPABASE_ANON_KEY},body:JSON.stringify({initData:tg.initData,action,amount})});
 const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"Ошибка PearGram");return d;
}
function mount(){
 const tg=window.Telegram&&window.Telegram.WebApp;if(!tg||!tg.initData)return;
 tg.ready();tg.expand();
 const panel=el("section","position:fixed;z-index:40000;right:12px;top:calc(env(safe-area-inset-top) + 12px);width:min(290px,calc(100vw - 24px));padding:12px;border:1px solid #d6aa4d;border-radius:14px;background:#11131bea;color:#fff;font:13px Arial,sans-serif;box-shadow:0 8px 30px #0008");
 const heading=el("div","font-weight:800;color:#f5c85d;margin-bottom:6px","PearGram · ⭐");
 const status=el("div","line-height:1.45","Проверяем аккаунт…");
 const balance=el("div","font-size:20px;font-weight:900;margin:8px 0","— ⭐");
 const info=el("div","opacity:.75;font-size:11px;line-height:1.4","Здесь отображается только подтверждённый серверный баланс.");
 panel.append(heading,status,balance,info);document.body.append(panel);
 call("me").then(d=>{
  status.textContent=d.user.first_name?("Аккаунт: "+d.user.first_name):("Telegram ID: "+d.user.id);
  balance.textContent=Number(d.wallet.available_stars||0).toLocaleString("ru-RU")+" ⭐";
  info.textContent="В резерве: "+Number(d.wallet.reserved_stars||0).toLocaleString("ru-RU")+" ⭐. Вывод временно отключён: сначала нужно подтвердить API PearGram и способ реальной выплаты.";
  info.textContent += " Заявки на вывод временно отключены до подтверждения официального PearGram API.";
 }).catch(e=>{status.textContent="PearGram: "+e.message;balance.textContent="— ⭐";info.textContent="Проверь настройки серверной функции и Telegram bot token.";});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();
})();