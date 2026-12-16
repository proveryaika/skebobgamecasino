/* SKEBOB — Supabase accounts and cloud progress. Wallet is never uploaded by client. */
(function(){
"use strict";
const URL="https://gqglzfwveswpskbkyhte.supabase.co";
const KEY="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdxZ2x6Znd2ZXN3cHNrYmt5aHRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMjIwNTksImV4cCI6MjExMTg5ODA1OX0.Zctg3zdVVlMBnn5CQM5_czUnLFOkpIRvXTS6v7QX9KE";
const AUTH=URL+"/functions/v1/skebob-auth", AK="skebobAccessToken", RK="skebobRefreshToken", UK="skebobAccount";
let session=null,busy=false;
async function call(mode,body,access){
 const res=await fetch(AUTH,{method:"POST",headers:{"Content-Type":"application/json","apikey":KEY,...(access?{Authorization:"Bearer "+access}:{})},body:JSON.stringify({mode,...body})});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(data.error||"Ошибка соединения");return data;
}
function saveSession(d){session=d.session;localStorage.setItem(AK,session.access_token);localStorage.setItem(RK,session.refresh_token);localStorage.setItem(UK,JSON.stringify({id:d.user.id,username:d.user.user_metadata?.username||""}));window.skebobAccount=d.user;}
function token(){return session?.access_token||localStorage.getItem(AK)||"";}
async function refresh(){const rt=localStorage.getItem(RK);if(!rt)return false;try{saveSession(await call("refresh",{refresh_token:rt}));return true;}catch(_){[AK,RK,UK].forEach(k=>localStorage.removeItem(k));return false;}}
async function authCall(mode,body){try{return await call(mode,body,token());}catch(e){if(!(await refresh()))throw e;return await call(mode,body,token());}}
function showAuth(){
 if(document.getElementById("skebobAuthOverlay"))return;
 const o=document.createElement("div");o.id="skebobAuthOverlay";o.style.cssText="position:fixed;inset:0;z-index:50000;background:rgba(4,5,12,.95);display:flex;align-items:center;justify-content:center;padding:18px";
 o.innerHTML='<section style="width:100%;max-width:420px;background:var(--panel,#191a20);color:var(--text,#fff);border:1px solid var(--gold,#f4c75e);border-radius:20px;padding:22px"><div style="font-size:25px;font-weight:900;color:var(--gold)">SKEBOB CASINO</div><p style="font-size:13px;color:var(--muted)">Игровые Stars — виртуальные очки без денежной стоимости и вывода.</p><div style="display:flex;gap:8px;margin:14px 0"><button id="skLoginTab" type="button" style="flex:1;padding:11px">ВХОД</button><button id="skSignupTab" type="button" style="flex:1;padding:11px">РЕГИСТРАЦИЯ</button></div><label>USERNAME</label><input id="skUsername" maxlength="20" autocomplete="username" autocapitalize="none" placeholder="player_123" style="width:100%;padding:13px;margin:6px 0;background:var(--input);color:var(--text);border:1px solid var(--border2);border-radius:10px"><label>ПАРОЛЬ</label><input id="skPassword" type="password" maxlength="72" autocomplete="current-password" placeholder="Минимум 8 символов" style="width:100%;padding:13px;margin:6px 0;background:var(--input);color:var(--text);border:1px solid var(--border2);border-radius:10px"><button id="skAuthSubmit" type="button" style="width:100%;padding:14px;margin-top:12px;background:linear-gradient(135deg,#f4c75e,#ffae19);border:0;border-radius:11px;font-weight:900">ВОЙТИ</button><div id="skAuthStatus" role="status" style="min-height:22px;margin-top:12px;font-size:13px;color:var(--muted)"></div></section>';
 document.body.appendChild(o);
 let mode="login";const login=o.querySelector("#skLoginTab"),signup=o.querySelector("#skSignupTab"),submit=o.querySelector("#skAuthSubmit"),status=o.querySelector("#skAuthStatus");
 function setMode(m){mode=m;login.style.background=m==="login"?"#493819":"var(--panel2)";signup.style.background=m==="signup"?"#493819":"var(--panel2)";submit.textContent=m==="login"?"ВОЙТИ":"СОЗДАТЬ АККАУНТ";o.querySelector("#skPassword").autocomplete=m==="login"?"current-password":"new-password";}
 login.onclick=()=>setMode("login");signup.onclick=()=>setMode("signup");
 async function go(){if(busy)return;const username=o.querySelector("#skUsername").value.trim().toLowerCase(),password=o.querySelector("#skPassword").value;if(!/^[a-z0-9_]{3,20}$/.test(username)){status.textContent="Username: 3–20 латинских букв, цифр или _.";return;}if(password.length<8||password.length>72){status.textContent="Пароль должен быть от 8 до 72 символов.";return;}busy=true;submit.disabled=true;submit.textContent="ПОДОЖДИ…";try{saveSession(await call(mode,{username,password}));o.remove();await bootstrap();await afterAuthReady();window.dispatchEvent(new CustomEvent("skebob-auth-ready"));}catch(e){status.textContent=e.message;}finally{busy=false;if(submit.isConnected){submit.disabled=false;setMode(mode);}}}
 submit.onclick=go;o.querySelector("#skPassword").addEventListener("keydown",e=>{if(e.key==="Enter")go();});setMode("login");
}
async function bootstrap(){
 const d=await authCall("load",{});
 if(typeof state!=="undefined"&&state){const balance=Math.max(0,Number(d.balance)||0);if(d.save&&typeof d.save==="object"){const safe={...d.save};delete safe.balance;delete safe.balance_stars;delete safe.wallet;Object.assign(state,safe);}state.balance=balance;if(typeof render==="function")render();}
 const username=d.username||window.skebobAccount?.user_metadata?.username||"Player";localStorage.setItem("skebobNickname",username);if(typeof updateNicknameUI==="function")updateNicknameUI();return d;
}
function showSiteAccessBlock(message){
 let o=document.getElementById("skebobSiteAccessBlock");if(o)return;
 o=document.createElement("div");o.id="skebobSiteAccessBlock";
 o.style.cssText="position:fixed;inset:0;z-index:60000;background:rgba(4,5,12,.98);display:flex;align-items:center;justify-content:center;padding:22px;text-align:center;color:#fff;font-family:Arial,sans-serif";
 o.innerHTML='<section style="max-width:420px;padding:28px;border:1px solid #d5a83d;border-radius:20px;background:#191a20"><div style="font-size:42px">🛠️</div><h2 style="color:#f4c75e">ТЕХНИЧЕСКОЕ ОБСЛУЖИВАНИЕ</h2><p style="line-height:1.6;color:#ddd"></p><button id="skebobAccessReload" style="padding:12px 20px;border:0;border-radius:10px;background:#f4c75e;font-weight:900">ПРОВЕРИТЬ СНОВА</button></section>';
 o.querySelector("p").textContent=message;
 o.querySelector("#skebobAccessReload").onclick=()=>location.reload();
 document.body.appendChild(o);
}
window.initSupabaseAuth=async function(){
 if(!token()&&!(await refresh())){showAuth();return;}
 try{
  const access=await authCall("maintenance_status",{});
  if(access.is_banned){showSiteAccessBlock("Твой аккаунт заблокирован. Причина: "+(access.ban_reason||"не указана"));return;}
  if(access.maintenance_mode&&!access.is_official){showSiteAccessBlock("Сайт временно доступен только владельцу. Попробуй зайти позже.");return;}
  await bootstrap();
  await refreshAdminStatus();
  const ping=()=>{if(document.visibilityState!=="hidden")authCall("presence_ping",{}).catch(error=>console.warn("Presence update:",error));};
  ping();
  if(!window.skebobPresenceTimer)window.skebobPresenceTimer=setInterval(ping,30000);
  document.addEventListener("visibilitychange",ping);
  window.dispatchEvent(new CustomEvent("skebob-auth-ready"));
 }catch(e){console.error("SKEBOB auth:",e);showAuth();}
};
async function adminAction(action,body={}){
 if(action==="admin_status")return authCall("badge_admin_check",{});
 if(action==="players")return authCall("admin_players",{});
 if(action==="lookup")return authCall("admin_lookup",{nickname:body.nickname});
 if(action==="grant_stars")return authCall("stars_adjust",{nickname:body.nickname,amount:body.amount,direction:body.direction||"add",reason:body.reason});
 if(action==="stats")return authCall("admin_stats",{});
 if(action==="history")return authCall("admin_wallet_history",{nickname:body.nickname||""});
 if(action==="maintenance")return authCall("admin_set_maintenance",{enabled:body.enabled===true});
 if(action==="ban")return authCall("admin_set_ban",{nickname:body.nickname,banned:body.banned===undefined?true:body.banned===true,reason:body.reason,months:body.months,days:body.days});
 if(action==="delete_player")return authCall("admin_delete_player",{nickname:body.nickname,reason:body.reason});
 if(action==="freeze")return authCall("admin_freeze",{nickname:body.nickname,months:body.months,days:body.days});
 if(action==="unban")return authCall("admin_unban",{nickname:body.nickname});
 if(action==="reset_progress")return authCall("admin_reset_progress",{nickname:body.nickname});
 if(action==="notify")return authCall("admin_notify",{nickname:body.nickname,message:body.message});
 if(action==="announce")return authCall("admin_announce",{message:body.message});
 if(action==="pending")return authCall("admin_pending",{});
 if(action==="mark_pending_read")return authCall("admin_mark_pending_read",{kind:body.kind,id:body.id});
 if(action==="popular_games")return authCall("admin_popular_games",{});
 if(action==="game_stats")return authCall("admin_game_stats",{});
 if(action==="track_launch")return authCall("admin_track_launch",{game_id:body.game_id});

 if(action==="support_list")return authCall("admin_support_list",{});
 if(action==="support_messages")return authCall("admin_support_messages",{ticket_id:body.ticket_id});
 if(action==="support_reply")return authCall("admin_support_reply",{ticket_id:body.ticket_id,message:body.message});
 if(action==="promo_create")return authCall("admin_promo_create",{code:body.code,reward_stars:body.reward_stars,max_uses:body.max_uses,expires_at:body.expires_at});
 if(action==="promo_list")return authCall("admin_promo_list",{});
 if(action==="promo_toggle")return authCall("admin_promo_toggle",{id:body.id,active:body.active===true});
 throw new Error("Эта административная функция пока не подключена к серверу.");
}
window.skebobAdminBanByNickname=async function(){
 const nickname=(document.getElementById("adminBanNickname")?.value||"").trim();
 const days=Number(document.getElementById("adminBanDays")?.value);
 const reason=(document.getElementById("adminBanReason")?.value||"").trim();
 const status=document.getElementById("adminBanStatus"),button=document.getElementById("adminBanSubmit");
 if(!/^[a-z0-9_]{3,20}$/i.test(nickname)){if(status)status.textContent="Введи корректный ник (3–20 символов: латиница, цифры, _).";return;}
 if(!Number.isInteger(days)||days<1||days>3650){if(status)status.textContent="Укажи срок от 1 до 3650 дней.";return;}
 if(reason.length<3||reason.length>240){if(status)status.textContent="Укажи причину от 3 до 240 символов.";return;}
 if(!confirm("Заблокировать игрока "+nickname+" на "+days+" дн.?"))return;
 button.disabled=true;button.textContent="БЛОКИРОВКА…";
 try{const d=await adminAction("ban",{nickname,banned:true,months:0,days,reason});status.style.color="#65d995";status.textContent="✓ "+d.player_nickname+" заблокирован до "+new Date(d.expires_at).toLocaleString("ru-RU")+". Причина сохранена.";}
 catch(e){status.style.color="#ff8585";status.textContent="Ошибка: "+(e?.message||"не удалось заблокировать");}
 finally{button.disabled=false;button.textContent="⛔ ЗАБЛОКИРОВАТЬ";}
};
window.skebobAdminDeleteByNickname=async function(){
 const nickname=(document.getElementById("adminDeleteNickname")?.value||"").trim();
 const reason=(document.getElementById("adminDeleteReason")?.value||"").trim();
 const status=document.getElementById("adminDeleteStatus"),button=document.getElementById("adminDeleteSubmit");
 if(!/^[a-z0-9_]{3,20}$/i.test(nickname)){if(status)status.textContent="Введи корректный ник (3–20 символов: латиница, цифры, _).";return;}
 if(reason.length<3||reason.length>240){if(status)status.textContent="Укажи причину от 3 до 240 символов.";return;}
 if(!confirm("ВНИМАНИЕ! Аккаунт "+nickname+" будет удалён без возможности восстановления. Продолжить?"))return;
 button.disabled=true;button.textContent="УДАЛЕНИЕ…";
 try{const d=await adminAction("delete_player",{nickname,reason});status.style.color="#65d995";status.textContent="✓ Аккаунт "+d.player_nickname+" удалён. Причина записана в журнал администратора.";document.getElementById("adminDeleteNickname").value="";document.getElementById("adminDeleteReason").value="";}
 catch(e){status.style.color="#ff8585";status.textContent="Ошибка: "+(e?.message||"не удалось удалить аккаунт");}
 finally{button.disabled=false;button.textContent="🗑️ УДАЛИТЬ АККАУНТ";}
};
window.skebobRedeemPromoCode=async function(inputId="playerPromoCode",statusId="playerPromoStatus",buttonId="playerPromoRedeem"){
 const input=document.getElementById(inputId),status=document.getElementById(statusId),button=document.getElementById(buttonId);
 const code=(input?.value||"").trim().toUpperCase();
 if(!/^[A-Z0-9_-]{3,24}$/.test(code)){if(status)status.textContent="Введи код длиной 3–24 символа (A–Z, цифры, _ или -).";return;}
 if(button){button.disabled=true;button.textContent="ПРОВЕРКА…";}
 if(status){status.style.color="var(--muted)";status.textContent="Проверяем промокод…";}
 try{
  const d=await authCall("promo_redeem",{code});
  if(typeof state!=="undefined"&&state){state.balance=Math.max(0,Number(d.balance)||0);if(typeof render==="function")render();}
  if(status){status.style.color="#65d995";status.textContent="✓ Промокод активирован! Начислено "+Number(d.reward_stars||0).toLocaleString("ru-RU")+" ⭐. Новый баланс: "+Number(d.balance||0).toLocaleString("ru-RU")+" ⭐.";}
  if(input)input.value="";
 }catch(e){if(status){status.style.color="#ff8585";status.textContent=e?.message||"Не удалось активировать промокод.";}}
 finally{if(button){button.disabled=false;button.textContent="АКТИВИРОВАТЬ";}}
};
window.refreshAdminPromos=async function(){
 const box=document.getElementById("adminPromoList");if(!box)return;
 box.textContent="Загружаем промокоды…";
 try{
  const d=await adminAction("promo_list",{});
  box.replaceChildren();
  if(!d.promos?.length){box.textContent="Промокодов пока нет.";return;}
  d.promos.forEach(p=>{
   const card=document.createElement("div");card.style.cssText="padding:10px;margin-top:8px;border:1px solid var(--border2);border-radius:10px;background:var(--panel2)";
   const head=document.createElement("div");head.style.cssText="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap";
   const name=document.createElement("b");name.textContent=p.code+" · "+Number(p.reward_stars).toLocaleString("ru-RU")+" ⭐";
   const badge=document.createElement("span");badge.textContent=p.is_active?"АКТИВЕН":"ОТКЛЮЧЁН";badge.style.color=p.is_active?"#65d995":"#ff8585";
   head.append(name,badge);
   const detail=document.createElement("div");detail.className="small";detail.style.marginTop="5px";
   detail.textContent="Активаций: "+p.uses_count+"/"+(p.max_uses===null?"∞":p.max_uses)+(p.expires_at?" · до "+new Date(p.expires_at).toLocaleString("ru-RU"):" · без срока");
   const toggle=document.createElement("button");toggle.type="button";toggle.className="secondary";toggle.dataset.promoToggle=p.id;toggle.dataset.active=p.is_active?"false":"true";toggle.style.cssText="width:100%;margin-top:8px";
   toggle.textContent=p.is_active?"ОТКЛЮЧИТЬ":"ВКЛЮЧИТЬ";
   card.append(head,detail,toggle);box.append(card);
  });
 }catch(e){box.textContent="Ошибка загрузки: "+(e?.message||"неизвестная ошибка");}
};
async function createAdminPromo(){
 const code=(document.getElementById("adminPromoCode")?.value||"").trim().toUpperCase();
 const reward=Number(document.getElementById("adminPromoReward")?.value);
 const maxUses=Number(document.getElementById("adminPromoMaxUses")?.value||0);
 const expiresRaw=document.getElementById("adminPromoExpires")?.value||"";
 const status=document.getElementById("adminPromoStatus"),button=document.getElementById("adminPromoCreate");
 if(!/^[A-Z0-9_-]{3,24}$/.test(code)){status.textContent="Код: 3–24 символа A–Z, цифры, _ или -.";return;}
 if(!Number.isSafeInteger(reward)||reward<1||reward>1000000){status.textContent="Награда должна быть от 1 до 1 000 000 ⭐.";return;}
 if(!Number.isSafeInteger(maxUses)||maxUses<0||maxUses>1000000){status.textContent="Лимит должен быть 0 или от 1 до 1 000 000.";return;}
 let expiresAt=null;if(expiresRaw){const date=new Date(expiresRaw);if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now()){status.textContent="Укажи будущую дату окончания.";return;}expiresAt=date.toISOString();}
 button.disabled=true;button.textContent="СОЗДАНИЕ…";
 try{const d=await adminAction("promo_create",{code,reward_stars:reward,max_uses:maxUses,expires_at:expiresAt});status.style.color="#65d995";status.textContent="✓ Промокод "+d.promo.code+" создан.";document.getElementById("adminPromoCode").value="";document.getElementById("adminPromoReward").value="";document.getElementById("adminPromoMaxUses").value="0";document.getElementById("adminPromoExpires").value="";await window.refreshAdminPromos();}
 catch(e){status.style.color="#ff8585";status.textContent="Ошибка: "+(e?.message||"не удалось создать промокод");}
 finally{button.disabled=false;button.textContent="✨ СОЗДАТЬ ПРОМОКОД";}
}
document.addEventListener("click",function(event){
 const target=event.target;
 const ban=target&&target.closest?target.closest("#adminBanSubmit"):null;
 const del=target&&target.closest?target.closest("#adminDeleteSubmit"):null;
 if(ban){event.preventDefault();if(typeof window.skebobAdminBanByNickname==="function")window.skebobAdminBanByNickname();else{const s=document.getElementById("adminBanStatus");if(s)s.textContent="Ошибка: скрипт блокировки не загрузился. Обнови страницу.";} }
 if(del){event.preventDefault();if(typeof window.skebobAdminDeleteByNickname==="function")window.skebobAdminDeleteByNickname();else{const s=document.getElementById("adminDeleteStatus");if(s)s.textContent="Ошибка: скрипт удаления не загрузился. Обнови страницу.";} }
 const redeem=target&&target.closest?target.closest("#playerPromoRedeem"):null;
 const create=target&&target.closest?target.closest("#adminPromoCreate"):null;
 const refresh=target&&target.closest?target.closest("#adminPromoRefresh"):null;
 const toggle=target&&target.closest?target.closest("[data-promo-toggle]"):null;
 if(redeem){event.preventDefault();window.skebobRedeemPromoCode();}
 if(create){event.preventDefault();createAdminPromo();}
 if(refresh){event.preventDefault();window.refreshAdminPromos();}
 if(toggle){event.preventDefault();const id=toggle.dataset.promoToggle,active=toggle.dataset.active==="true";toggle.disabled=true;adminAction("promo_toggle",{id,active}).then(()=>window.refreshAdminPromos()).catch(e=>{const box=document.getElementById("adminPromoStatus");if(box)box.textContent="Ошибка: "+e.message;}).finally(()=>{toggle.disabled=false;});}
},true);
async function refreshAdminStatus(){try{const d=await adminAction("admin_status");window.skebobIsAdmin=d.is_admin===true;}catch(_){window.skebobIsAdmin=false;}if(typeof updateNicknameUI==="function")updateNicknameUI();else if(typeof renderSpecialAccountControls==="function")renderSpecialAccountControls();if(window.skebobIsAdmin&&typeof window.refreshOfficialAdminStats==="function"){window.refreshOfficialAdminStats().catch(e=>console.warn("Admin stats:",e));}if(window.skebobIsAdmin&&typeof window.refreshAdminPromos==="function"){window.refreshAdminPromos().catch(e=>console.warn("Admin promos:",e));}return window.skebobIsAdmin;}
async function afterAuthReady(){await refreshAdminStatus();if(typeof window.refreshMyPlayerBadge==="function")await window.refreshMyPlayerBadge();try{await window.skebobShowPendingGlobalAnnouncements();await window.skebobShowPendingNotifications();}catch(e){console.warn("Pending messages:",e);}}

window.skebobGrantMoney=async(nickname,amount,reason)=>adminAction("grant_stars",{nickname,amount:Math.round(Number(amount)),reason});
window.skebobLookupPlayer=async(nickname)=>adminAction("lookup",{nickname});
window.skebobGetAllPlayerAccounts=async()=>{const d=await adminAction("players");return d.players||[];};
window.skebobGetAdminStats=async()=>adminAction("stats");
window.skebobGetWalletHistory=async(nickname,before)=>authCall("admin_wallet_history",{nickname:nickname||"",before:before||null});
window.skebobSetMaintenance=async(enabled)=>adminAction("maintenance",{enabled});
window.skebobSetPlayerBan=async(nickname,banned,reason)=>adminAction("ban",{nickname,banned,reason});
window.skebobDeletePlayer=async(nickname,reason)=>adminAction("delete_player",{nickname,reason:reason||"Удаление через админ-панель"});
window.skebobSendPlayerNotification=async(nickname,message)=>adminAction("notify",{nickname,message});
window.skebobPublishGlobalAnnouncement=async(message)=>adminAction("announce",{message});
window.skebobBanPlayer=async(nickname,months,days,reason)=>adminAction("ban",{nickname,months,days,reason:reason||"Нарушение правил"});
window.skebobFreezePlayer=async(nickname,months,days)=>adminAction("freeze",{nickname,months,days});
window.skebobUnbanPlayer=async(nickname)=>adminAction("unban",{nickname});
window.skebobCheckOfficialAccount=async()=>authCall("badge_admin_check",{});
window.skebobGetBadgeForNickname=async(nickname)=>authCall("badge_get",{nickname});
window.skebobAdminSetBadge=async(nickname,color)=>authCall("badge_set",{nickname,color});
window.skebobAdminRemoveBadge=async(nickname)=>authCall("badge_remove",{nickname});
window.skebobOfficialAdjustStars=async(nickname,amount,direction,reason)=>authCall("stars_adjust",{nickname,amount,direction,reason});
window.skebobRefreshWallet=async()=>{const d=await authCall("load",{});if(typeof state!=="undefined"&&state){state.balance=Math.max(0,Number(d.balance)||0);if(typeof render==="function")render();}return d.balance;};
window.skebobSetPlayerBadge=async(nickname,color)=>{const normalized=color==="gold"?"yellow":color;const d=await window.skebobAdminSetBadge(nickname,normalized);return {player_nickname:d.nickname,color:d.color};};
window.skebobRemovePlayerBadge=async(nickname)=>{const d=await window.skebobAdminRemoveBadge(nickname);return d.nickname;};
window.skebobResetPlayerProgress=async(nickname)=>adminAction("reset_progress",{nickname});
window.skebobGetPopularGames=async()=>{const d=await adminAction("popular_games");return d.rows||[];};
window.skebobGetGameStatistics=async()=>{const d=await adminAction("game_stats");return d.rows||[];};
window.skebobGetMyBadge=async()=>{const d=await adminAction("my_badge");return d.badge;};
window.skebobShowPendingGlobalAnnouncements=async()=>{const d=await adminAction("pending");for(const item of d.announcements||[]){await adminAction("mark_pending_read",{kind:"announcement",id:item.id});if(typeof showPlayerNotification==="function")await showPlayerNotification(item.message);}return true;};
window.skebobShowPendingNotifications=async()=>{const d=await adminAction("pending");for(const item of d.notifications||[]){await adminAction("mark_pending_read",{kind:"notification",id:item.id});if(typeof showPlayerNotification==="function")await showPlayerNotification(item.message);}return true;};
window.skebobTrackGameLaunch=async(gameId)=>{try{await adminAction("track_launch",{game_id:gameId});return true;}catch(e){console.warn("Game launch tracking:",e);return false;}};

window.skebobSupportGet=async()=>authCall("support_get",{});
window.skebobSupportSend=async(message,ticketId)=>authCall("support_send",{message,ticket_id:ticketId||""});
window.skebobAdminSupportList=async()=>adminAction("support_list",{});
window.skebobAdminSupportMessages=async(ticketId)=>adminAction("support_messages",{ticket_id:ticketId});
window.skebobAdminSupportReply=async(ticketId,message)=>adminAction("support_reply",{ticket_id:ticketId,message});
window.skebobPlayUpgrade=async function(bet,multiplier){
 const data=await authCall("play_upgrade",{bet,multiplier});
 const round=data.round;
 if(!round)throw new Error("Сервер вернул пустой результат.");
 return {won:!!round.won,payout:Number(round.payout)||0,balance:Number(round.balance)||0,chance:Number(round.chance)||0,roundId:round.round_id};
};
window.skebobQueueSave=async function(){if(!token()||typeof state==="undefined"||!state)return;const safe={...state};delete safe.balance;delete safe.balance_stars;delete safe.wallet;try{await authCall("save",{save:safe});}catch(e){console.warn("Cloud save:",e);}};
window.skebobChangeNickname=async function(){throw new Error("Смена username пока не подключена.");};
window.persistNickname=()=>true;
window.getNickname=function(){try{return JSON.parse(localStorage.getItem(UK)||"{}").username||localStorage.getItem("skebobNickname")||"Player";}catch(_){return localStorage.getItem("skebobNickname")||"Player";}};
window.skebobGetLeaderboard=async function(){const d=await authCall("leaderboard",{});return d.players||[];};
// Keep the server-backed admin helpers defined above; do not overwrite them with offline stubs.
window.skebobCreateStarsInvoice=async()=>{throw new Error("Пополнения отключены: только игровые Stars.");};window.skebobRefreshAfterStarsPayment=async()=>false;
window.skebobLogout=async function(){[AK,RK,UK].forEach(k=>localStorage.removeItem(k));session=null;location.reload();};
const disabled=async()=>{throw new Error("Эта функция пока не подключена к серверу.");};
for(const n of ["skebobChangePassword"])window[n]=disabled;
})();