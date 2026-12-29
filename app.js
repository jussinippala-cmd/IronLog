// ═══════════════════════════════════════════════════════════════════
// STORAGE (must be first — everything else depends on ls)
// ═══════════════════════════════════════════════════════════════════
const SK={weights:"il_weights",history:"il_history",nextDay:"il_nextDay",blockStart:"il_blockStart",blockIdx:"il_blockIdx",customWorkouts:"il_customworkouts",wupGoal:"il_wup_goal",wupWeek:"il_wup_week",wupAnchor:"il_wup_anchor",failStreaks:"il_failstreaks",activeSession:"il_activesession",bodyweight:"il_bodyweight",weightReps:"il_weight_reps",swaps:"il_swaps",customEx:"il_custom_ex",exNotes:"il_ex_notes"};
const ls={
  get(k){try{const v=localStorage.getItem(k);return v?JSON.parse(v):null;}catch{return null;}},
  set(k,v){return ls.raw(k,JSON.stringify(v));},
  // Returns false when the write failed (storage full or blocked) — never silently.
  raw(k,str){
    try{localStorage.setItem(k,str);scheduleMirror();return true;}
    catch{
      if(!_storageWarned){_storageWarned=true;setTimeout(showStorageError,0);}
      return false;
    }
  }
};
let _storageWarned=false;

// ── Second copy of the data in the phone app's own files (see Platform) ──
const Platform=createPlatform(window.Capacitor);
let _mirrorTimer=null,_mirrorReady=false; // no writes before the boot check has read it
function scheduleMirror(){
  if(!Platform.native||!_mirrorReady)return;
  clearTimeout(_mirrorTimer);
  _mirrorTimer=setTimeout(flushMirror,1000);
}
function flushMirror(){
  if(!_mirrorReady)return;
  clearTimeout(_mirrorTimer);
  const data=storageSnapshot();
  // Never replace a good copy with emptiness if the main storage was wiped
  if(data.il_profile||data.il_history)Platform.writeMirror(data);
}
function storageSnapshot(){
  return Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('il_')).map(k=>[k,localStorage.getItem(k)]));
}
// Main storage empty but the copy exists → put the data back
async function checkMirror(){
  if(!Platform.native)return;
  if(!localStorage.getItem('il_profile')&&!localStorage.getItem(SK.history)){
    const copy=await Platform.readMirror();
    if(copy&&(copy.il_profile||copy.il_history)&&!localStorage.getItem('il_profile')){
      try{Object.entries(sanitizeStorage(copy)).forEach(([k,v])=>localStorage.setItem(k,v));location.reload();return;}
      catch(e){console.warn('mirror',e&&e.message);}
    }
  }
  _mirrorReady=true;
  scheduleMirror();
}

// ═══════════════════════════════════════════════════════════════════
// PROFILE
// ═══════════════════════════════════════════════════════════════════
function getProfile(){return ls.get("il_profile")||null;}
function getMode(){const p=getProfile();return p&&p.mode==='log'?'log':'program';}
function saveProfile(p){ls.set("il_profile",p);}
function getSettings(){return ls.get("il_settings")||{restSeconds:90};}
function saveSetting(key,val){const s=getSettings();s[key]=val;ls.set("il_settings",s);}
function getRestDuration(){const s=getSettings();return s.restSeconds!==undefined?s.restSeconds:90;}
function getProgressionPct(){const s=getSettings();return s.progressionPct!==undefined?s.progressionPct:2.5;}
function getFailStreak(libId){const fs=ls.get(SK.failStreaks)||{};return fs[libId]||0;}
function updateFailStreak(libId,succeeded){
  if(!libId)return;
  const fs=ls.get(SK.failStreaks)||{};
  fs[libId]=nextFailStreak(fs[libId]||0,succeeded);
  ls.set(SK.failStreaks,fs);
}


let BLOCKS=[];
function reloadBlocks(){
  const p=getProfile();
  if(p)BLOCKS=generateBlocks(p,!!getSettings().shortWorkouts);
}
loadCustomExercises();
reloadBlocks();

// ═══════════════════════════════════════════════════════════════════
// STORAGE HELPERS
// ═══════════════════════════════════════════════════════════════════
// Sessions needed per block = frequency × 2 (roughly 2 weeks of training)
function sessionsPerBlock(){
  const p=getProfile();
  return p?(p.freq*2):6;
}
function initAndGetBlockIdx(){
  if(!BLOCKS.length)return 0;
  const saved=ls.get(SK.blockIdx);
  if(saved!==null&&saved>=0&&saved<BLOCKS.length)return saved;
  ls.set(SK.blockIdx,0);
  return 0;
}
function getBlockStart(blockId){
  const saved=ls.get(SK.blockStart);
  if(typeof saved==='number')return saved;
  const derived=deriveBlockStart(getHistory(),blockId);
  ls.set(SK.blockStart,derived);
  return derived;
}
function getBlockSessionCount(){
  const idx=initAndGetBlockIdx();
  if(!BLOCKS.length)return 0;
  const blockId=BLOCKS[idx].id;
  // Only sessions since this block became active — blockIds recur every cycle
  return countBlockSessions(getHistory(),blockId,getBlockStart(blockId));
}
function getSessionsUntilSwap(){
  return Math.max(0,sessionsPerBlock()-getBlockSessionCount());
}
function setActiveBlock(idx){
  ls.set(SK.blockIdx,idx);
  ls.set(SK.blockStart,Date.now());
  localStorage.removeItem(SK.swaps); // swaps last until the block changes
}
function advanceBlockIfNeeded(){
  if(!BLOCKS.length)return 0;
  if(getBlockSessionCount()>=sessionsPerBlock()){
    const next=(initAndGetBlockIdx()+1)%BLOCKS.length;
    setActiveBlock(next);
    return next;
  }
  return initAndGetBlockIdx();
}
function getNextDayId(){return ls.get(SK.nextDay)||"A";}
function getHistory(){return ls.get(SK.history)||[];}
function getCustomWorkouts(){return ls.get(SK.customWorkouts)||[];}
function saveCustomWorkout(name,exerciseIds){
  const list=getCustomWorkouts();
  const now=Date.now();
  list.push({id:"custom_"+now,name:name,exerciseIds:exerciseIds,createdAt:now});
  ls.set(SK.customWorkouts,list);
}
function deleteCustomWorkout(id){
  ls.set(SK.customWorkouts,getCustomWorkouts().filter(w=>w.id!==id));
}
function startCustomWorkout(id){
  const cw=getCustomWorkouts().find(w=>w.id===id);
  if(cw)startFreeWorkout(cw.exerciseIds);
}
async function confirmDeleteCustomWorkout(id){
  const cw=getCustomWorkouts().find(w=>w.id===id);
  if(!cw)return;
  if(await ask(t('free_delete_confirm')+' '+cw.name+'?',{ok:t('ask_delete'),danger:true})){deleteCustomWorkout(id);render();}
}
function getLastWeight(id){const w=Number((ls.get(SK.weights)||{})[id]);return w>0?w:null;}
// `reps` = rep target the weight was lifted for, so it can be converted to another target
function saveWeight(id,w,libId,reps=null){
  const ws=ls.get(SK.weights)||{},rs=ls.get(SK.weightReps)||{};
  [id,libId].filter(Boolean).forEach(k=>{ws[k]=w;if(reps)rs[k]=reps;else delete rs[k];});
  ls.set(SK.weights,ws);
  ls.set(SK.weightReps,rs);
}
// Back to what was saved before this session; nothing saved then = nothing now
function restoreWeight(id,w,libId,reps){
  if(w!==null&&w!==undefined){saveWeight(id,w,libId,reps);return;}
  const ws=ls.get(SK.weights)||{},rs=ls.get(SK.weightReps)||{};
  [id,libId].filter(Boolean).forEach(k=>{delete ws[k];delete rs[k];});
  ls.set(SK.weights,ws);
  ls.set(SK.weightReps,rs);
}
function getLastWeightReps(id){return(ls.get(SK.weightReps)||{})[id]||null;}

// ── Remembered swaps: {dayId:{programLibId:chosenLibId}} for the active block ──
function dayExercises(block,day){
  const active=BLOCKS[initAndGetBlockIdx()];
  const map=active&&block.id===active.id?(ls.get(SK.swaps)||{})[day.id]||{}:{};
  return day.exercises.map(ex=>{
    const alt=map[ex.libId]&&Ex(block.id,map[ex.libId]);
    return alt?{...alt,slot:ex.libId}:{...ex};
  });
}
function rememberSwap(dayId,slot,libId){
  const all=ls.get(SK.swaps)||{};
  const day=all[dayId]||{};
  if(slot===libId)delete day[slot];else day[slot]=libId;
  all[dayId]=day;
  return ls.set(SK.swaps,all);
}
function advanceDay(cur){
  const p=getProfile();
  const dayIds=BLOCKS.length>0?BLOCKS[0].days.map(d=>d.id):["A","B","C"];
  const idx=dayIds.indexOf(cur);
  ls.set(SK.nextDay,dayIds[(idx+1)%dayIds.length]);
}
// Put the turn right after a workout was deleted (`deleted`), and at launch: up to
// version 1.0.4 a deleted workout kept its turn, so the day before it came up again.
function resyncNextDay(deleted=null){
  if(!BLOCKS.length)return;
  const block=BLOCKS[initAndGetBlockIdx()],ids=block.days.map(d=>d.id),start=getBlockStart(block.id);
  let next=nextDayFromHistory(getHistory(),ids,block.id,start);
  // The block's only workout was deleted: its turn is open again
  if(!next&&deleted&&countBlockSessions([deleted],block.id,start))
    next=ids.includes(deleted.dayId)?deleted.dayId:ids[(ids.indexOf(getNextDayId())+ids.length-1)%ids.length];
  if(next&&next!==getNextDayId())ls.set(SK.nextDay,next);
}
// Deload sessions are left out: their light weights and high reps say nothing
// about the working weight or whether it should go up.
function getExerciseHistory(id,libId){
  return getHistory().filter(s=>!s.deload).map(s=>{
    const ex=s.exercises&&s.exercises.find(e=>e.id===id||(libId&&e.libId===libId));
    return ex&&{...ex,partial:!!s.partial};
  }).filter(Boolean).slice(-5);
}
function shouldIncrease(id,repRange,libId){
  const last=getExerciseHistory(id,libId).pop();
  return !!last&&earnedIncrease(last,repRange,last.partial);
}
function getProgressData(key,metric='max'){
  const points=[];
  A.history.forEach(s=>{
    const ex=(s.exercises||[]).find(e=>exerciseKey(e)===key);
    if(!ex)return;
    // Deload weeks are light on purpose: they say nothing about strength
    if(metric==='est'&&s.deload)return;
    const kg=metric==='est'?bestEst1RM(ex.sets):Math.max(0,...(ex.sets||[]).map(st=>parseFloat(st.weight)||0));
    if(kg>0)points.push({date:s.date,max:metric==='est'?Math.round(toUnit(kg,getUnit())):weightNum(kg,getUnit())});
  });
  return points;
}
function getWeeklySetsByMuscle(){
  const now=new Date();
  const day=(now.getDay()+6)%7; // ma=0
  const weekStart=new Date(now);
  weekStart.setDate(now.getDate()-day);
  weekStart.setHours(0,0,0,0);
  const weekEnd=new Date(weekStart);
  weekEnd.setDate(weekStart.getDate()+7);
  const result={};
  (A.history||[]).forEach(session=>{
    const d=new Date(session.date);
    if(d>=weekStart&&d<weekEnd){
      (session.exercises||[]).forEach(ex=>{
        const m=ex.muscle||'Other';
        result[m]=(result[m]||0)+(ex.sets||[]).length;
      });
    }
  });
  return result;
}
// Weights beaten in this session vs all previous history (only counts
// exercises that already have logged data — first-ever entry isn't a "PR")
function detectNewPRs(session){
  const prevBest={};
  A.history.forEach(s=>(s.exercises||[]).forEach(ex=>{
    const key=exerciseKey(ex);
    if(!key)return;
    (ex.sets||[]).forEach(st=>{
      const w=parseFloat(st.weight)||0;
      if(w>(prevBest[key]||0))prevBest[key]=w;
    });
  }));
  const prs=[];
  (session.exercises||[]).forEach(ex=>{
    const key=exerciseKey(ex);
    if(!key||!(key in prevBest))return;
    const w=Math.max(...(ex.sets||[]).filter(s=>s.done).map(s=>parseFloat(s.weight)||0),0);
    if(w>prevBest[key])prs.push({key,libId:ex.libId,name:ex.name,weight:w,prev:prevBest[key]});
  });
  return prs;
}

function chartMetric(){return getSettings().chartMetric==='est'?'est':'max';}
function setChartMetric(m){saveSetting('chartMetric',m);render();}
function renderProgressChart(libId){
  const cur=chartMetric();
  const tabs=['max','est'].map(m=>`<button class="seg-btn${cur===m?' active':''}" aria-pressed="${cur===m}" onclick="setChartMetric('${m}')">${t('chart_'+m)}</button>`).join('');
  return`<div class="seg">${tabs}</div>${renderLineChart(getProgressData(libId,cur))}${cur==='est'?`<div class="set-desc" style="margin-top:8px">${t('chart_est_desc')}</div>`:''}`;
}
function renderLineChart(data){
  if(!data.length)return`<div style="text-align:center;color:#9090b0;font-size:13px;padding:20px 0">${t('chart_no_data')}</div>`;
  const W=390,H=200,ml=45,mr=15,mt=15,mb=30;
  const pw=W-ml-mr,ph=H-mt-mb;
  if(data.length===1){
    const cx=ml+pw/2,cy=mt+ph/2;
    return`<svg viewBox="0 0 ${W} ${H}" width="100%" height="200" style="display:block">
      <circle cx="${cx}" cy="${cy}" r="5" fill="#d4a846"/>
      <text x="${cx}" y="${cy-14}" text-anchor="middle" fill="#f2f0ea" font-size="14" font-weight="700">${data[0].max}${getUnit()==='lb'?' lb':'kg'}</text>
      <text x="${cx}" y="${cy+20}" text-anchor="middle" fill="#9090b0" font-size="14">${fmtDate(data[0].date)}</text>
    </svg>`;
  }
  const maxes=data.map(d=>d.max);
  let yMin=Math.min(...maxes),yMax=Math.max(...maxes);
  if(yMax-yMin<5){const mid=(yMin+yMax)/2;yMin=mid-2.5;yMax=mid+2.5;}
  yMin=Math.floor(yMin/5)*5;yMax=Math.ceil(yMax/5)*5;
  if(yMax<=yMin)yMax=yMin+5;
  const yRange=yMax-yMin;
  function x(i){return ml+(i/(data.length-1))*pw;}
  function y(v){return mt+ph-(((v-yMin)/yRange)*ph);}
  const pts=data.map((d,i)=>`${x(i).toFixed(1)},${y(d.max).toFixed(1)}`);
  const line=pts.join(' ');
  const area=`${pts.join(' ')} ${x(data.length-1).toFixed(1)},${(mt+ph).toFixed(1)} ${ml.toFixed(1)},${(mt+ph).toFixed(1)}`;
  // Y-axis: 4-5 ticks
  const tickCount=4;
  let gridLines='',yLabels='';
  for(let i=0;i<=tickCount;i++){
    const val=yMin+(yRange*i/tickCount);
    const yy=y(val);
    gridLines+=`<line x1="${ml}" y1="${yy.toFixed(1)}" x2="${W-mr}" y2="${yy.toFixed(1)}" stroke="#1c1c2e" stroke-dasharray="4,4"/>`;
    yLabels+=`<text x="${ml-6}" y="${(yy+3).toFixed(1)}" text-anchor="end" fill="#9090b0" font-size="14">${Math.round(val)}</text>`;
  }
  // X-axis: up to 4 evenly spread labels, always the first and last date
  const labels=Math.min(4,data.length);
  const at=new Set(Array.from({length:labels},(_,k)=>Math.round(k*(data.length-1)/(labels-1))));
  const xLabels=[...at].map(i=>`<text x="${x(i).toFixed(1)}" y="${H-4}" text-anchor="${i===0?'start':i===data.length-1?'end':'middle'}" fill="#9090b0" font-size="14">${fmtDate(data[i].date)}</text>`).join('');
  const dots=data.map((d,i)=>`<circle cx="${x(i).toFixed(1)}" cy="${y(d.max).toFixed(1)}" r="3.5" fill="#d4a846" stroke="#10101a" stroke-width="2"/>`).join('');
  return`<svg viewBox="0 0 ${W} ${H}" width="100%" height="200" style="display:block">
    <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d4a846" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#d4a846" stop-opacity="0"/>
    </linearGradient></defs>
    ${gridLines}
    <polygon points="${area}" fill="url(#cg)"/>
    <polyline points="${line}" fill="none" stroke="#d4a846" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    ${yLabels}
    ${xLabels}
  </svg>`;
}
function isThisISOWeek(dateStr){
  const d=new Date(dateStr),now=new Date();
  const day=now.getDay();
  const mon=new Date(now);
  mon.setDate(now.getDate()+(day===0?-6:1-day));
  mon.setHours(0,0,0,0);
  return d>=mon;
}
function getISOWeekKey(date=new Date()){
  const d=new Date(date);
  const day=d.getDay();
  d.setDate(d.getDate()+(day===0?-6:1-day));
  d.setHours(0,0,0,0);
  const thu=new Date(d);thu.setDate(d.getDate()+3); // ISO year = year of the week's Thursday
  return`${thu.getFullYear()}-W${String(isoWeekNumber(d)).padStart(2,'0')}`;
}
function getWupState(date=new Date()){
  const week=parseInt(localStorage.getItem(SK.wupWeek))||1;
  return{
    goal:localStorage.getItem(SK.wupGoal)||"hypertrophy",
    week:effectiveWupWeek(week,localStorage.getItem(SK.wupAnchor),getISOWeekKey(date))
  };
}
function isDeloadWeek(){return getWupState().week===4;}
function setWupGoal(goal){
  ls.raw(SK.wupGoal,goal);
  ls.raw(SK.wupWeek,"1");
  // No anchor until the first session: choosing a goal on Sunday must not
  // make Monday's first session week 2.
  localStorage.removeItem(SK.wupAnchor);
}
function applyWupToExercises(exercises){
  const{goal,week}=getWupState();
  return exercises.map(ex=>({...ex,wupTargetReps:getWeekReps(ex.repRange,week,goal)}));
}
// Record that a counted session was done in its week. Uses the start time, so a
// workout that runs past Sunday midnight belongs to the week it began in.
function commitWupWeek(startMs){
  const date=new Date(startMs||Date.now());
  ls.raw(SK.wupWeek,String(getWupState(date).week));
  ls.raw(SK.wupAnchor,getISOWeekKey(date));
}
function fmtTime(s){return`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}
function fmtDate(iso){return new Date(iso).toLocaleDateString(getLang()==='fi'?'fi-FI':'en-GB',{day:'numeric',month:'short'});}
function today(){return new Date().toLocaleDateString(getLang()==='fi'?'fi-FI':'en-GB',{weekday:'short',day:'numeric',month:'short'});}

resyncNextDay();

// ═══════════════════════════════════════════════════════════════════
// APP STATE  (single mutable object — we call render() after changes)
// ═══════════════════════════════════════════════════════════════════
const A={
  view:"home",
  blockIdx:advanceBlockIfNeeded(),
  activeDayId:getNextDayId(),
  previewBlockIdx:initAndGetBlockIdx(),
  history:getHistory(),
  // Workout session
  sessionExercises:[],
  sessionSets:{},      // {exId:[{reps,weight,done,editing}]}
  sessionStart:null,
  elapsed:0,
  restTimer:null,
  completedSession:null,
  freeExerciseIds:[],
  freeFilter:"All",
  isFreeWorkout:false,
  isLogWorkout:false,
  sessionDeload:false, // fixed when the session starts
  swapTarget:null,
  sheet:null,     // window open on top of the log or settings, see SHEETS
  histShown:5, // workouts listed on the log page
  currentNotes:"",
  exFilter:'',   // muscle shown in the log's exercise list, '' = all
  exKey:null,    // exercise whose own page is open
  exShown:5,     // sessions listed on that page
  newPRs:[],
  _askedNotif:false,
  _openSessions:new Set(),
  _openHistEx:new Set(),
  // Internal timers
  _elapsedInterval:null,
  _restInterval:null,
  _restEndTime:null,
};

// ═══════════════════════════════════════════════════════════════════
// TIMER MANAGEMENT (timestamp-based — survives phone sleep)
// ═══════════════════════════════════════════════════════════════════
function elapsedLabel(){
  if(A.isFreeWorkout)return`${t('free_workout_label')} · ${fmtTime(A.elapsed)}`;
  if(A.isLogWorkout)return`${t('log_workout_label')} · ${fmtTime(A.elapsed)}`;
  const blk=BLOCKS[A.blockIdx];
  return blk?`${t('block_label')} ${blk.id} · ${t('home_day')} ${A.activeDayId} · ${fmtTime(A.elapsed)}`:'';
}
function startElapsed(){
  clearInterval(A._elapsedInterval);
  A._elapsedInterval=setInterval(()=>{
    A.elapsed=Math.floor((Date.now()-A.sessionStart)/1000);
    const el=document.getElementById('elapsed-txt');
    if(el)el.textContent=elapsedLabel();
  },1000);
}
function stopElapsed(){clearInterval(A._elapsedInterval);A.elapsed=0;}

// ── Rest-over alert: vibration + beep + notification when backgrounded ──
let _audioCtx=null;
function ensureAudio(){
  try{
    _audioCtx=_audioCtx||new(window.AudioContext||window.webkitAudioContext)();
    if(_audioCtx.state==='suspended')_audioCtx.resume();
  }catch{}
}
function getRestSound(){const v=getSettings().restSound;return REST_SOUNDS.includes(v)?v:REST_SOUNDS[0];}
let _soundPlaying=null;
const _soundData={}; // made once per sound
function playRestSound(){
  if(!_audioCtx)return;
  try{
    if(_soundPlaying)_soundPlaying.stop();
    const id=getRestSound(),data=_soundData[id]||(_soundData[id]=renderRestSound(id));
    const buf=_audioCtx.createBuffer(1,data.length,SOUND_RATE);
    buf.copyToChannel(data,0);
    _soundPlaying=_audioCtx.createBufferSource();
    _soundPlaying.buffer=buf;
    _soundPlaying.connect(_audioCtx.destination);
    _soundPlaying.start();
  }catch{}
}
// Choosing a sound also plays it
function setRestSound(id){
  saveSetting('restSound',id);
  document.querySelectorAll('[data-sound]').forEach(b=>{
    b.classList.toggle('selected',b.dataset.sound===id);
    b.setAttribute('aria-pressed',b.dataset.sound===id);
  });
  ensureAudio();
  playRestSound();
}
// Without this permission the rest alarm may ring only when the screen is turned on
let _exactAlarms=null;
async function checkExactAlarms(){
  const v=await Platform.exactAlarms();
  if(v!==_exactAlarms){_exactAlarms=v;if(A.view==='settings')render();}
}
checkExactAlarms();
async function fixExactAlarms(){await Platform.openExactAlarms();checkExactAlarms();}
let _appVersion=null;
Platform.appVersion().then(v=>{_appVersion=v;if(v&&A.view==='settings')render();});

function restFinishedAlert(overdue=0){
  // The phone's own alarm already rang while the app was in the background
  if(Platform.restAlarmSet&&(document.hidden||overdue>=REST_GRACE-200))return;
  Platform.cancelRest(); // the app rings now, so the phone doesn't have to
  if(navigator.vibrate)navigator.vibrate([200,100,200]);
  ensureAudio();
  playRestSound();
  if(document.hidden&&'Notification'in window&&Notification.permission==='granted'){
    const opts={body:t('rest_done'),tag:'rest-timer'};
    // Android Chrome throws on the page-context Notification constructor;
    // notifications must go through the service worker registration there.
    if(navigator.serviceWorker){
      navigator.serviceWorker.ready
        .then(reg=>reg.showNotification('Rautaloki',opts))
        .catch(()=>{try{new Notification('Rautaloki',opts);}catch{}});
    }else{
      try{new Notification('Rautaloki',opts);}catch{}
    }
  }
}

// ── While a workout is running: screen stays on, and if it is switched off the
// workout is still there without the phone's code (can be turned off in settings) ──
function lockScreenEnabled(){return getSettings().lockScreen!==false;}
function requestWakeLock(){Platform.keepAwake(true);Platform.showOverLock(lockScreenEnabled());}
// keepShown: the summary and its notes can still be filled in on the lock screen;
// navigate() hides the app when the user leaves the summary
function releaseWakeLock(keepShown){Platform.keepAwake(false);if(!keepShown)Platform.showOverLock(false);}
const LOCK_VIEWS=['workout','complete','freeComplete'];

function startRest(secs){
  if(!secs)return;
  ensureAudio();
  if(!Platform.native&&'Notification'in window&&Notification.permission==='default'&&!A._askedNotif){
    A._askedNotif=true;
    try{Notification.requestPermission();}catch{}
  }
  clearInterval(A._restInterval);
  A._restEndTime=Date.now()+secs*1000;
  A.restTimer=secs;
  refreshRestBar();
  A._restInterval=setInterval(tickRest,250);
  scheduleRestAlarm();
}
function scheduleRestAlarm(){
  persistSession(); // the running rest survives a restart
  Platform.scheduleRest(A._restEndTime,{title:t('rest_done'),body:'Rautaloki',channel:t('rest_channel'),sound:getRestSound(),sounds:REST_SOUNDS,askExact:()=>{
    // Own key, not in the backup: a new phone has to ask again
    if(ls.get('il_exact_asked'))return false;
    ls.set('il_exact_asked',true);
    return ask(t('rest_exact_ask'),{ok:t('ask_open')});
  }});
}
// Every way a rest ends early goes through here, so no alarm is left behind
function clearRest(){
  clearInterval(A._restInterval);
  A.restTimer=null;
  A._restEndTime=null;
  Platform.cancelRest();
}
function tickRest(){
  const msLeft=A._restEndTime-Date.now();
  const remaining=Math.ceil(msLeft/1000);
  if(remaining>0){
    A.restTimer=remaining;
    refreshRestBar();
  }else{
    const overdue=A._restEndTime?Date.now()-A._restEndTime:0;
    clearInterval(A._restInterval);
    A.restTimer=null;
    A._restEndTime=null;
    refreshRestBar();
    if(shouldRestAlert(overdue))restFinishedAlert(overdue);
    persistSession();
  }
}
function adjustRest(deltaSecs){
  if(!A._restEndTime)return;
  A._restEndTime+=deltaSecs*1000;
  if(A._restEndTime<=Date.now()){skipRest();return;}
  tickRest();
  scheduleRestAlarm();
}
function skipRest(){clearRest();persistSession();refreshRestBar();}
function refreshRestBar(){
  const bar=document.getElementById('rest-bar');
  if(!bar)return;
  if(A.restTimer!==null&&A.restTimer>0){
    bar.classList.add('visible');
    const el=bar.querySelector('#rest-time');
    if(el)el.textContent=`${t('workout_rest')} · ${fmtTime(A.restTimer)}`;
  }else{
    bar.classList.remove('visible');
  }
}
// Sync timers when page becomes visible again (after phone sleep)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)flushMirror();
  if(document.visibilityState==='visible'){
    checkExactAlarms();
    if(A.sessionStart&&A.view==='workout')requestWakeLock();
    if(A._restEndTime)tickRest();
    if(A.sessionStart){
      A.elapsed=Math.floor((Date.now()-A.sessionStart)/1000);
      const el=document.getElementById('elapsed-txt');
      if(el)el.textContent=elapsedLabel();
    }
  }
});

// ═══════════════════════════════════════════════════════════════════
// SESSION LOGIC
// ═══════════════════════════════════════════════════════════════════
// Weight to start an exercise with: last working weight converted to this
// session's rep target, plus progression.
function plannedWeight(ex,deload){
  const key=getLastWeight(ex.libId)!==null?ex.libId:ex.id;
  return computeStartWeight(getLastWeight(key),{
    deload,
    failStreak:getFailStreak(ex.libId||ex.id),
    bump:shouldIncrease(ex.id,ex.repRange,ex.libId),
    pct:getProgressionPct(),
    fromReps:getLastWeightReps(key),
    toReps:ex.wupTargetReps||null,
    unit:getUnit(),
    dumbbell:isDumbbell(ex)
  });
}
function startWeightFor(ex){
  const key=getLastWeight(ex.libId)!==null?ex.libId:ex.id;
  ex.baseWeight=getLastWeight(key); // working weight before this session, see rememberWeight
  ex.baseReps=getLastWeightReps(key);
  ex.startWeight=plannedWeight(ex,A.sessionDeload);
  return ex.startWeight;
}
// Heaviest done set is the working weight — a lighter back-off set doesn't lower it
function rememberWeight(ex,exId){
  const top=topWeight(A.sessionSets[exId]);
  if(!top)return;
  const w=workingWeightAfterSet(top,{deload:A.sessionDeload,base:ex&&ex.baseWeight});
  const keptBase=A.sessionDeload&&ex&&ex.baseWeight===w;
  saveWeight(exId,w,ex&&ex.libId,ex&&(keptBase?ex.baseReps:ex.wupTargetReps));
}
function buildInitialSets(exercises){
  const init={};
  exercises.forEach(ex=>{
    const w=startWeightFor(ex);
    init[ex.id]=Array.from({length:ex.sets},()=>({reps:"",weight:w,done:false,editing:false}));
  });
  return init;
}

// ── Active-session persistence: survive the app/tab being killed mid-workout ──
function persistSession(){
  if(!A.sessionStart)return;
  ls.set(SK.activeSession,activeSessionData());
}
function activeSessionData(){
  return{
    exercises:A.sessionExercises,sets:A.sessionSets,start:A.sessionStart,
    dayId:A.activeDayId,blockIdx:A.blockIdx,isFree:A.isFreeWorkout,isLog:A.isLogWorkout,deload:A.sessionDeload,saved:Date.now(),restEnd:A._restEndTime
  };
}
function clearActiveSession(){try{localStorage.removeItem(SK.activeSession);}catch{}}
function restoreSession(){
  const s=ls.get(SK.activeSession);
  if(!s||!s.start||!Array.isArray(s.exercises)||!s.exercises.length)return false;
  const stale=Date.now()-s.start>12*3600*1000;
  A.sessionExercises=s.exercises;
  A.sessionSets=s.sets||{};
  A.sessionStart=s.start;
  A.activeDayId=s.dayId||A.activeDayId;
  A.isFreeWorkout=!!s.isFree;
  A.isLogWorkout=!!s.isLog;
  A.sessionDeload=s.deload!==undefined?!!s.deload:(!s.isLog&&isDeloadWeek());
  if(stale){recoverForgottenSession(s);return false;}
  if(s.restEnd>Date.now()){
    A._restEndTime=s.restEnd;
    A.restTimer=Math.ceil((s.restEnd-Date.now())/1000);
    A._restInterval=setInterval(tickRest,250);
    scheduleRestAlarm();
  }
  A.elapsed=Math.floor((Date.now()-s.start)/1000);
  startElapsed();
  requestWakeLock();
  A.view="workout";
  return true;
}

// A workout left open for over 12 h: keep its done sets in history instead of
// resuming it. If saving fails, the active session stays put for the next launch.
function recoverForgottenSession(s){
  if(BLOCKS[s.blockIdx])A.blockIdx=s.blockIdx;
  const had=doneSets()>0;
  if(saveUnfinished(true,s.saved||s.start)){
    clearActiveSession();
    if(had)setTimeout(()=>showToast(t('session_recovered'),5000),0);
  }
  A.sessionExercises=[];A.sessionSets={};A.sessionStart=null;A.elapsed=0;
  A.isFreeWorkout=false;A.isLogWorkout=false;A.sessionDeload=false;
  A.blockIdx=initAndGetBlockIdx();
  A.previewBlockIdx=A.blockIdx;
  A.activeDayId=getNextDayId();
}

function startWorkout(dayId,block){
  block=block||BLOCKS[A.blockIdx];
  const day=block.days.find(d=>d.id===dayId);
  A.activeDayId=dayId;
  A.sessionDeload=isDeloadWeek();
  A.sessionExercises=applyWupToExercises(dayExercises(block,day));
  A.sessionSets=buildInitialSets(A.sessionExercises);
  A.sessionStart=Date.now();
  A.elapsed=0;
  A.restTimer=null;
  A.isFreeWorkout=false;
  A.isLogWorkout=false;
  clearRest();
  startElapsed();
  requestWakeLock();
  persistSession();
  navigate("workout");
}

function openFreeBuilder(){
  A.freeExerciseIds=[];
  A.freeFilter="All";
  A.freeSearch="";
  navigate("freeBuilder");
}
function toggleFreeExercise(libId){
  if(A.freeExerciseIds.includes(libId)){
    A.freeExerciseIds=A.freeExerciseIds.filter(id=>id!==libId);
  }else{
    A.freeExerciseIds=[...A.freeExerciseIds,libId];
  }
  render();
}
function setFreeFilter(muscle){
  A.freeFilter=muscle;
  render();
}
function startFreeWorkout(exerciseIds){
  exerciseIds=(exerciseIds||[]).filter(_libFind); // own exercises may have been deleted
  if(!exerciseIds.length){showToast(t('free_no_exercises'),3500);return;}
  A.sessionDeload=isDeloadWeek();
  A.sessionExercises=applyWupToExercises(exerciseIds.map(libId=>Ex(0,libId)).filter(Boolean));
  A.sessionSets=buildInitialSets(A.sessionExercises);
  A.sessionStart=Date.now();
  A.elapsed=0;
  A.restTimer=null;
  A.isFreeWorkout=true;
  A.isLogWorkout=false;
  A.freeExerciseIds=[];
  clearRest();
  startElapsed();
  requestWakeLock();
  persistSession();
  navigate("workout");
}
// ── Log-only mode: no program, freely typed exercises ──
function startLogWorkout(){
  A.sessionDeload=false;
  A.sessionExercises=[];
  A.sessionSets={};
  A.sessionStart=Date.now();
  A.elapsed=0;
  A.restTimer=null;
  A.isFreeWorkout=false;
  A.isLogWorkout=true;
  clearRest();
  startElapsed();
  requestWakeLock();
  persistSession();
  navigate("workout");
}
// Own past exercise names (log-mode entries only — no libId), for autocomplete.
function getLoggedExerciseNames(){
  const seen=new Set();
  A.history.forEach(s=>(s.exercises||[]).forEach(ex=>{if(!ex.libId&&ex.name)seen.add(ex.name);}));
  return[...seen];
}
// Most recent weight logged under this exact name — own data, not a suggestion.
function logPrefillWeight(name){
  const nl=name.toLowerCase();
  for(let i=A.history.length-1;i>=0;i--){
    const ex=(A.history[i].exercises||[]).find(e=>!e.libId&&(e.name||'').toLowerCase()===nl);
    if(ex){
      const wts=(ex.sets||[]).map(s=>parseFloat(s.weight)||0).filter(w=>w>0);
      if(wts.length)return String(Math.max(...wts));
    }
  }
  return'';
}
function addLogExercise(){
  const inp=document.getElementById('log-ex-inp');
  if(!inp)return;
  const name=inp.value.trim();
  if(!name)return;
  const id='log'+Date.now()+Math.random().toString(36).slice(2,6);
  const w=logPrefillWeight(name);
  const ex={id,name,muscle:'Other',repRange:[1,15],sets:3};
  A.sessionExercises=[...A.sessionExercises,ex];
  A.sessionSets[ex.id]=Array.from({length:3},()=>({reps:"",weight:w,done:false,editing:false}));
  persistSession();
  render();
}
function addLogSet(exId){
  const sets=A.sessionSets[exId];
  if(!sets)return;
  const lastW=sets.length?sets[sets.length-1].weight:"";
  sets.push({reps:"",weight:lastW,done:false,editing:false});
  const ex=A.sessionExercises.find(e=>e.id===exId);
  if(ex)ex.sets=sets.length;
  persistSession();
  render();
}
async function removeLogSet(exId){
  const sets=A.sessionSets[exId];
  if(!sets||sets.length<=1)return;
  if(sets[sets.length-1].done&&!await ask(t('log_remove_confirm'),{ok:t('ask_delete'),danger:true}))return;
  sets.pop();
  const ex=A.sessionExercises.find(e=>e.id===exId);
  if(ex)ex.sets=sets.length;
  persistSession();
  render();
}
async function removeLogExercise(exId){
  if((A.sessionSets[exId]||[]).some(s=>s.done)&&!await ask(t('log_remove_confirm'),{ok:t('ask_delete'),danger:true}))return;
  A.sessionExercises=A.sessionExercises.filter(e=>e.id!==exId);
  delete A.sessionSets[exId];
  persistSession();
  render();
}

// Sets already done stay logged under the old exercise; the new one gets the rest.
function swapExercise(oldId,newEx){
  closeSwap();
  const old=A.sessionExercises.find(e=>e.id===oldId);
  const oldSets=A.sessionSets[oldId]||[];
  const done=oldSets.filter(s=>s.done);
  if(!old||(oldSets.length&&done.length===oldSets.length))return;
  const wupNew=applyWupToExercises([newEx])[0];
  const count=done.length?oldSets.length-done.length:wupNew.sets;
  if(done.length)wupNew.planned=wupNew.sets;
  wupNew.sets=count;
  const kept=done.length?[{...old,sets:done.length,planned:old.planned||oldSets.length}]:[];
  A.sessionExercises=A.sessionExercises.flatMap(e=>e.id===oldId?[...kept,wupNew]:[e]);
  if(done.length)A.sessionSets[oldId]=done;else delete A.sessionSets[oldId];
  const w=startWeightFor(wupNew);
  A.sessionSets[wupNew.id]=Array.from({length:count},()=>({reps:"",weight:w,done:false,editing:false}));
  A.swapTarget=null;
  if(isProgramSession()&&wupNew.slot&&rememberSwap(A.activeDayId,wupNew.slot,wupNew.libId))showToast(t('swap_saved'),3000);
  persistSession();
  render();
}

function cycleReps(exId,idx,repRange,wupTarget=null){
  const sets=A.sessionSets[exId];
  if(!sets)return;
  const current=sets[idx].reps?parseInt(sets[idx].reps):NaN;
  const[lo]=repRange;
  const hi=wupTarget!==null?wupTarget:repRange[1];
  // The first tap picks the number already shown, the next ones count down
  const shown=Number.isNaN(current)?shownReps(exId,idx):null;
  setReps(exId,idx,shown||nextCycleReps(current,lo,hi),lo);
}
// "+" next to the rep number: log more reps than the target asked for
function addRep(exId,idx,repRange,wupTarget=null){
  const sets=A.sessionSets[exId];
  if(!sets)return;
  setReps(exId,idx,moreReps(shownReps(exId,idx),wupTarget!==null?wupTarget:repRange[1]),repRange[0]);
}
// "−" before the rep number: fell short of the target
function removeRep(exId,idx,repRange,wupTarget=null){
  const sets=A.sessionSets[exId];
  if(!sets)return;
  setReps(exId,idx,lessReps(shownReps(exId,idx),wupTarget!==null?wupTarget:repRange[1]),repRange[0]);
}
// Log-mode exercises have no target
function repTarget(ex){return!ex.libId&&A.isLogWorkout?null:ex.wupTargetReps||ex.repRange[1];}
function shownReps(exId,idx){
  return repsToLog(A.sessionSets[exId],idx,repTarget(A.sessionExercises.find(e=>e.id===exId)));
}
// Rep numbers and ✓ of the undone sets, without touching the field being typed in
function refreshUndoneSets(exId){
  const sets=A.sessionSets[exId],ex=A.sessionExercises.find(e=>e.id===exId);
  if(!sets||!ex)return;
  sets.forEach((s,i)=>{
    if(s.done)return;
    const ok=setState(sets,i,repTarget(ex))==='ok',reps=shownReps(exId,i);
    const btn=document.getElementById(`rep-btn-${exId}-${i}`),chk=document.getElementById(`chk-btn-${exId}-${i}`);
    if(btn){if(reps)btn.textContent=String(reps);btn.classList.toggle('has-val',ok||!!s.reps);}
    if(chk){chk.classList.toggle('dim',!ok);chk.setAttribute('aria-disabled',String(!ok));}
  });
}
function setReps(exId,idx,next,lo){
  const sets=A.sessionSets[exId];
  sets[idx]={...sets[idx],reps:String(next)};
  // Only re-render the specific rep button to avoid full page flicker
  const btn=document.getElementById(`rep-btn-${exId}-${idx}`);
  if(btn){
    btn.textContent=String(next);
    btn.classList.add('has-val');
    btn.classList.remove('editing');
    btn.classList.toggle('below-min',next<lo);
  }
  refreshUndoneSets(exId);
  persistSession();
}

function markSetDone(exId,idx){
  const sets=A.sessionSets[exId];
  if(!sets||!sets[idx]||sets[idx].done)return;
  const ex=A.sessionExercises.find(e=>e.id===exId);
  const state=setState(sets,idx,repTarget(ex));
  if(state!=='ok'){
    showToast(state==='order'?`${t('set_first')} ${sets.findIndex(s=>!s.done)+1}`:t(state==='weight'?'set_need_weight':'set_need_reps'),3500);
    return;
  }
  const w=parseWeight(sets[idx].weight);
  if(w===null){showToast(t('weight_invalid'),3000);return;}
  sets[idx]={...sets[idx],reps:String(shownReps(exId,idx)),weight:w?String(w):'',done:true,editing:false};
  rememberWeight(ex,exId);
  if(navigator.vibrate)navigator.vibrate(30);
  persistSession();
  if(!allDone())startRest(getRestDuration());
  renderSetRow(exId,idx);
  if(sets.every(s=>s.done))refreshExerciseCard(ex);else{refreshWarmup(exId);refreshUndoneSets(exId);}
  updateProgress();
  updateFinishBtn();
}

function enterEditMode(exId,idx){
  A.sessionSets[exId][idx]={...A.sessionSets[exId][idx],editing:true};
  persistSession(); // the running rest goes on: only the user or the clock ends it
  renderSetRow(exId,idx);
}

// A set ticked by mistake: open again, with its numbers in place
function undoSet(exId,idx){
  const sets=A.sessionSets[exId],ex=A.sessionExercises.find(e=>e.id===exId);
  if(!sets||!sets[idx]||!sets[idx].done)return;
  sets[idx]={...sets[idx],done:false,editing:false};
  // The working weight must not stay at a number that was never lifted
  if(topWeight(sets))rememberWeight(ex,exId);
  else if(ex)restoreWeight(exId,ex.baseWeight,ex.libId,ex.baseReps);
  persistSession(); // a running rest goes on, as in editing
  refreshExerciseCard(ex);
  updateProgress();
  updateFinishBtn();
}

function saveEdit(exId,idx){
  const set=A.sessionSets[exId][idx];
  if(!set.reps)return;
  const w=parseWeight(set.weight);
  if(w===null){showToast(t('weight_invalid'),3000);return;}
  const ex=A.sessionExercises.find(e=>e.id===exId);
  A.sessionSets[exId][idx]={...set,weight:w?String(w):'',done:true,editing:false};
  rememberWeight(ex,exId);
  persistSession();
  renderSetRow(exId,idx);
  updateProgress();
  updateFinishBtn();
}

function updateKg(exId,idx,val){
  const sets=A.sessionSets[exId];
  if(!sets)return;
  val=typedToKg(val,getUnit()); // also "72,5" from a comma keypad → "72.5"
  sets[idx]={...sets[idx],weight:val};
  // Auto-fill forward to all subsequent undone sets
  for(let i=idx+1;i<sets.length;i++){
    if(!sets[i].done){
      sets[i]={...sets[i],weight:val};
      const el=document.getElementById(`kg-inp-${exId}-${i}`);
      if(el)el.value=weightField(val,getUnit());
    }
  }
  persistSession();
  refreshWarmup(exId);
  refreshUndoneSets(exId);
}

// History entry for the running workout. Partial sessions keep only done sets,
// with `planned` telling how many sets each exercise should have had.
function buildSession({partial=false,uncounted=false,endMs=Date.now()}={}){
  const isFree=A.isFreeWorkout,isLog=A.isLogWorkout;
  const block=isProgramSession()?BLOCKS[A.blockIdx]||BLOCKS[0]:null;
  const day=block?block.days.find(d=>d.id===A.activeDayId):null;
  return{
    id:Date.now(),
    date:new Date(endMs).toISOString(),
    blockId:block?block.id:isLog?"log":"free",
    blockLabel:block?block.label:isLog?"Log":"Free",
    dayId:block?A.activeDayId:isLog?"log":"free",
    dayLabel:block?(day?day.label:A.activeDayId):isLog?t('log_workout_label'):t('free_workout_label'),
    duration:Math.max(0,Math.round((endMs-A.sessionStart)/60000)),
    ...(partial?{partial:true}:{}),
    ...(uncounted?{uncounted:true}:{}),
    ...(A.sessionDeload?{deload:true}:{}),
    exercises:A.sessionExercises.map(ex=>{
      const all=A.sessionSets[ex.id]||[];
      const sets=partial?all.filter(s=>s.done):all;
      const planned=ex.planned||(partial&&!isLog?all.length:0);
      return{
        id:ex.id,libId:ex.libId,name:ex.name,muscle:ex.muscle,
        ...(ex.wupTargetReps?{target:ex.wupTargetReps}:{}),
        ...(planned?{planned}:{}),
        sets:sets.map(s=>({reps:s.reps,weight:s.weight,done:s.done}))
      };
    }).filter(ex=>ex.sets.length>0)
  };
}
// Append to history on disk first; memory follows only if that worked.
function appendToHistory(session){
  const next=[...A.history,session];
  if(!ls.set(SK.history,next))return false;
  A.history=next;
  syncReminders(); // trained today: no reminder tonight
  return true;
}
function updateFailStreaks(){
  if(A.sessionDeload||A.isLogWorkout)return;
  A.sessionExercises.forEach(ex=>{
    const sets=A.sessionSets[ex.id]||[];
    const targetReps=ex.wupTargetReps||ex.repRange[1];
    updateFailStreak(ex.libId||ex.id,sets.length>0&&sets.every(s=>parseInt(s.reps)>=targetReps));
  });
}
// Program bookkeeping after a counted session
function advanceProgram(){
  advanceDay(A.activeDayId);
  A.blockIdx=advanceBlockIfNeeded();
  A.previewBlockIdx=A.blockIdx;
  A.activeDayId=getNextDayId();
  commitWupWeek(A.sessionStart);
}
// Save what was done in a workout that ends early. False = could not be stored.
function saveUnfinished(countIt,endMs=Date.now()){
  const inProgram=isProgramSession()&&BLOCKS.length>0;
  const complete=allDone();
  const session=buildSession({partial:!complete,uncounted:inProgram&&!countIt,endMs});
  if(!session.exercises.length)return true;
  if(!appendToHistory(session))return false;
  if(complete)updateFailStreaks();
  else if(!A.sessionDeload){
    // The -10% start weight was used and saved; don't apply it a second time
    session.exercises.forEach(ex=>{const id=ex.libId||ex.id;if(getFailStreak(id)>=2)updateFailStreak(id,true);});
  }
  if(inProgram&&countIt)advanceProgram();
  return true;
}

function finishWorkout(){
  if(!allDone())return;
  // A done set still open for editing can hold an unfinished number
  if(Object.values(A.sessionSets).flat().some(s=>parseWeight(s.weight)===null)){showToast(t('weight_invalid'),3000);return;}
  const session=buildSession();
  const newPRs=detectNewPRs(session);
  // Nothing is cleared until the workout is safely in history. Free workouts too:
  // the summary screen only adds a template or program credit to the saved entry.
  if(!appendToHistory(session)){showStorageError();return;}
  stopElapsed();
  clearRest();
  A.restTimer=null;
  A.completedSession=session;
  A.newPRs=newPRs;
  updateFailStreaks();
  clearActiveSession();
  releaseWakeLock(true);
  if(A.isFreeWorkout){
    navigate("freeComplete");
    return;
  }
  if(A.isLogWorkout)A.isLogWorkout=false;
  else advanceProgram();
  navigate("complete");
}

function saveNotesAndGoHome(){
  const notes=(A.currentNotes||'').trim();
  if(notes&&A.completedSession&&A.history.length>0){
    const idx=A.history.findIndex(s=>s.id===A.completedSession.id);
    if(idx>=0){A.history[idx]={...A.history[idx],notes};ls.set(SK.history,A.history);}
  }
  A.currentNotes='';
  navigate('home');
}
// ═══════════════════════════════════════════════════════════════════
// DERIVED
// ═══════════════════════════════════════════════════════════════════
function doneSets(){return Object.values(A.sessionSets).flat().filter(s=>s.done).length;}
function totalSets(){return Object.values(A.sessionSets).flat().length;}
function allDone(){
  return A.sessionExercises.length>0&&
    A.sessionExercises.every(ex=>{
      const sets=A.sessionSets[ex.id]||[];
      return sets.length>0&&sets.every(s=>s.done);
    });
}

// ═══════════════════════════════════════════════════════════════════
// PARTIAL DOM UPDATES (avoid full re-render during workout)
// ═══════════════════════════════════════════════════════════════════
function renderSetRow(exId,idx){
  const container=document.getElementById(`set-row-${exId}-${idx}`);
  if(!container)return;
  const ex=A.sessionExercises.find(e=>e.id===exId);
  if(!ex)return;
  container.innerHTML=buildSetRowHTML(ex,idx,A.sessionSets[exId][idx]);
  const card=document.getElementById(`ex-card-${exId}`);
  if(card)card.style.opacity=cardOpacity(A.sessionSets[exId]);
  bindSetRowEvents(ex,idx);
}

// Whole card, when the exercise becomes done: dims it and removes the swap button
function refreshExerciseCard(ex){
  const card=ex&&document.getElementById(`ex-card-${ex.id}`);
  if(!card)return;
  card.outerHTML=buildExerciseCard(ex,0);
  document.getElementById(`ex-card-${ex.id}`).style.animation='none';
}

function updateProgress(){
  const done=doneSets(),total=totalSets();
  const pct=total?Math.round(done/total*100):0;
  const fill=document.getElementById('progress-fill');
  if(fill)fill.style.width=pct+'%';
}

function updateFinishBtn(){
  const btn=document.getElementById('finish-btn');
  if(!btn)return;
  const done=doneSets(),total=totalSets();
  if(allDone()){
    btn.disabled=false;
    btn.textContent=t('workout_finish');
  }else{
    btn.disabled=true;
    btn.textContent=`${done} / ${total} ${t('workout_sets_done')}`;
  }
}

// ═══════════════════════════════════════════════════════════════════
// HTML BUILDERS
// ═══════════════════════════════════════════════════════════════════
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
// Safe to drop inside onclick="fn('${escJsArg(s)}')" — escapes for the JS string literal first, then for the HTML attribute.
function escJsArg(s){return esc(String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"));}

// ── Inline SVG icons (stroke follows currentColor) ──
const _ICONS={
  home:'<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  list:'<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
  calendar:'<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  sliders:'<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  check:'<polyline points="20 6 9 17 4 12"/>',
  play:'<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',
  timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M9 2h6"/>',
  figure:'<circle cx="12" cy="4.5" r="2"/><path d="M5 9h14"/><path d="M12 9v6"/><path d="M12 15l-4 6"/><path d="M12 15l4 6"/>',
  dumbbell:'<path d="M6.5 6.5l11 11"/><path d="M21 21l-1-1"/><path d="M3 3l1 1"/><path d="M18 22l4-4"/><path d="M2 6l4-4"/><path d="M3 10l7-7"/><path d="M14 21l7-7"/>',
};
function icon(name,size=18){return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${_ICONS[name]}</svg>`;}

function buildSetRowHTML(ex,si,set,prevReps=0){
  const targetReps=ex.wupTargetReps||null;
  const allSets=A.sessionSets[ex.id],ready=!set.done&&setState(allSets,si,repTarget(ex))==='ok';
  const repLabel=esc(repsToLog(allSets,si,repTarget(ex))||`${ex.repRange[0]}–${ex.repRange[1]}`);
  const isPlaceholder=!set.reps&&!ready;
  const isEditing=set.editing===true;
  const floorMin=Math.min(ex.repRange[0],targetReps||ex.repRange[0]);
  const isBelowMin=set.reps&&parseInt(set.reps)<floorMin;

  // Set number cell
  const numCell=set.done&&!isEditing
    ?`<div class="set-num done">✓</div>`
    :`<div class="set-num">${si+1}</div>`;

  // Reps cell
  let repsCell;
  if(!set.done||isEditing){
    const cls='rep-btn'+(isPlaceholder?'':' has-val')+(isEditing?' editing':'')+(isBelowMin?' below-min':'');
    const prevHint=(!set.done&&prevReps>0&&prevReps<ex.repRange[0])
      ?`<span style="display:block;font-size:12px;color:#e05555;margin-top:2px;line-height:1">${t('reps_prev_low')} ${prevReps}</span>`
      :'';
    repsCell=`<div style="display:flex;flex-direction:column;align-items:center"><div class="rep-cell"><button class="rep-step rep-minus" aria-label="${esc(t('reps_less'))}" onclick="removeRep('${ex.id}',${si},[${ex.repRange}],${targetReps!==null?targetReps:'null'})">−</button><button id="rep-btn-${ex.id}-${si}" class="${cls}" onclick="cycleReps('${ex.id}',${si},[${ex.repRange}],${targetReps!==null?targetReps:'null'})">${repLabel}</button><button class="rep-step rep-plus" aria-label="${esc(t('reps_more'))}" onclick="addRep('${ex.id}',${si},[${ex.repRange}],${targetReps!==null?targetReps:'null'})">+</button></div>${prevHint}</div>`;
  }else{
    repsCell=`<div class="rep-display${isBelowMin?' below-min':''}">${esc(set.reps)}</div>`;
  }

  // KG cell
  let kgCell;
  if(!set.done||isEditing){
    const cls='kg-inp'+(isEditing?' editing':'');
    kgCell=`<input id="kg-inp-${ex.id}-${si}" class="${cls}" type="text" inputmode="decimal" autocomplete="off" placeholder="${getUnit()}" aria-label="${esc(`${t('set_label')} ${si+1}: ${getUnit()}`)}" value="${esc(weightField(set.weight,getUnit()))}"
      oninput="updateKg('${ex.id}',${si},this.value)">`;
  }else{
    kgCell=`<div class="kg-display">${set.weight?W(set.weight):'–'}</div>`;
  }

  // Action cell
  let actionCell;
  if(isEditing){
    actionCell=`<button id="chk-btn-${ex.id}-${si}" class="btn-check" aria-label="${esc(`${t('set_done')} ${si+1}`)}" onclick="saveEdit('${ex.id}',${si})">✓</button>`;
  }else if(!set.done){
    // Only the next set is lit; tapping another one tells what is missing
    actionCell=`<button id="chk-btn-${ex.id}-${si}" class="btn-check${ready?'':' dim'}" aria-disabled="${!ready}" aria-label="${esc(`${t('set_done')} ${si+1}`)}" onclick="markSetDone('${ex.id}',${si})">✓</button>`;
  }else{
    // Done — double-tap emoji to enter edit mode
    // Use a tap counter approach for mobile double-tap
    actionCell=`<button class="btn-emoji" id="emoji-btn-${ex.id}-${si}" onclick="handleEmojiTap('${ex.id}',${si},event)" aria-label="${esc(t('workout_hint_edit'))}"><span class="done-chip pop-in">${icon('check',14)}</span></button>`;
  }

  const undo=isEditing?`<button class="undo-set" onclick="undoSet('${ex.id}',${si})">↩ ${t('set_undo')}</button>`:'';
  return`${numCell}${repsCell}${kgCell}${actionCell}${undo}`;
}

function bindSetRowEvents(ex,idx){
  // kg input — bind imperatively since we can't use oninput with escaped IDs safely
  const kgEl=document.getElementById(`kg-inp-${ex.id}-${idx}`);
  if(kgEl){
    kgEl.oninput=function(){updateKg(ex.id,idx,this.value);};
  }
}

// Double-tap detection for emoji button
const _tapTimers={};
function handleEmojiTap(exId,idx,e){
  if(e&&e.detail===0){enterEditMode(exId,idx);return;} // keyboard or screen reader
  const key=`${exId}-${idx}`;
  if(_tapTimers[key]){
    clearTimeout(_tapTimers[key]);
    delete _tapTimers[key];
    enterEditMode(exId,idx);
  }else{
    _tapTimers[key]=setTimeout(()=>{delete _tapTimers[key];},350);
  }
}

// A finished exercise steps back, but not while one of its sets is being edited
function cardOpacity(sets){return sets.length&&sets.every(s=>s.done&&!s.editing)?0.45:1;}
function buildExerciseCard(ex,ei){
  const sets=A.sessionSets[ex.id]||[];
  const exDone=sets.length>0&&sets.every(s=>s.done);
  const isLogEx=!ex.libId&&A.isLogWorkout;
  const bump=!isLogEx&&shouldIncrease(ex.id,ex.repRange,ex.libId)&&getFailStreak(ex.libId||ex.id)<2;
  const prev=getExerciseHistory(ex.id,ex.libId);
  const lastS=prev.length?prev[prev.length-1]:null;
  const wts=lastS?lastS.sets.map(s=>parseFloat(s.weight)||0).filter(w=>w>0):[];
  const lastW=wts.length?Math.max(...wts):0;
  const lastR=lastS&&lastS.sets.length?Math.round(lastS.sets.reduce((a,s)=>a+(parseInt(s.reps)||0),0)/lastS.sets.length):0;

  const deload=!isLogEx&&A.sessionDeload;
  const bumpBadge=bump&&!exDone&&!deload?`<span class="tgt-tag">${t('workout_load')}</span>`:
    deload&&!exDone?`<span class="tgt-tag">${t('wup_deload_label')}</span>`:'';
  const swapBtn=(isLogEx||exDone)?'':`<button class="act-btn" onclick="openSwap('${ex.id}','${ex.muscle}')">${t('workout_swap')}</button>`;
  const removeBtn=isLogEx?`<button class="btn-swap" aria-label="${esc(t('history_delete')+' '+ex.name)}" onclick="removeLogExercise('${ex.id}')">✕</button>`:'';
  const doneIcon=exDone?'<span style="color:#d4a846">✓ </span>':'';
  const cueText=ex.libId?esc(cueOf(ex.libId)):'';
  const ytUrl=ex.libId&&YOUTUBE[ex.libId];
  const howBtn=ex.libId&&ANIMATIONS[ex.libId]?`<button class="act-btn gold" aria-label="${esc(t('demo_aria')+': '+exTitle(ex))}" onclick="openDemo('${ex.libId}')">${icon('figure',18)} ${t('demo_btn')}</button>`
    :ytUrl?`<a class="act-btn gold" href="${ytUrl}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t('yt_aria'))}">${icon('play',14)} ${t('demo_btn')}</a>`:'';
  // The technique tip is in the instructions; exercises without them keep it here
  const tip=cueText&&!ANIMATIONS[ex.libId]?`<div class="cue-box">💡 ${cueText}</div>`:'';
  const repDisplay=ex.wupTargetReps||`${ex.repRange[0]}–${ex.repRange[1]}`;
  // Same number that was pre-filled, so the target and the field always agree
  const suggest=isLogEx?0:parseFloat(ex.startWeight)||0;
  const evenReps=lastS&&new Set(lastS.sets.map(x=>parseInt(x.reps)||0)).size===1;
  // The tag takes the place of the set count: both don't fit on one line
  const target=(lastW>0||!isLogEx)?`<div class="tgt">
      ${lastW>0?`<div><span>${t('ex_last')}</span><b>${W(lastW)} × ${evenReps?'':'~'}${lastR}</b></div>`:''}
      ${isLogEx?'':`<div><span>${t('ex_today')}${bumpBadge||` · ${countText(ex.sets,'sets')}`}</span><b class="now">${suggest?`${W(suggest)} × ${repDisplay}`:`${repDisplay} ${t('workout_reps')}`}</b></div>`}
    </div>`:'';

  const lastSetReps=lastS?lastS.sets.map(s=>parseInt(s.reps)||0):[];
  let setsHTML='';
  sets.forEach((set,si)=>{
    setsHTML+=`<div id="set-row-${ex.id}-${si}" class="set-grid">${buildSetRowHTML(ex,si,set,lastSetReps[si]||0)}</div>`;
  });
  const addSetBtn=isLogEx?`<div style="display:flex;gap:8px;margin-top:8px">
    <button class="btn-ghost" style="flex:1;padding:8px" onclick="addLogSet('${ex.id}')">${t('log_add_set')}</button>
    ${sets.length>1?`<button class="btn-ghost" style="flex:1;padding:8px" onclick="removeLogSet('${ex.id}')">${t('log_remove_set')}</button>`:''}
  </div>`:'';

  return`
  <div class="card ex-card" style="animation-delay:${ei*0.04}s;opacity:${cardOpacity(sets)}" id="ex-card-${ex.id}">
    <div class="ex-header">
      <div class="ex-title-area">
        <div class="ex-title">${doneIcon}${esc(exTitle(ex))}</div>
        <div class="ex-meta">${esc(t('muscle_'+ex.muscle))}</div>
      </div>
      ${removeBtn}
    </div>
    <div class="acts">${howBtn}${swapBtn}${exNoteBtnHTML(ex)}</div>
    ${exNoteHTML(ex)}
    ${tip}
    ${target}
    <div id="warm-${ex.id}">${warmupHTML(ex)}</div>
    <div class="set-col-hdr"><span>${t('workout_col_set')}</span><span>${t('workout_col_reps')}</span><span>${tu('workout_col_kg')}</span><span></span></div>
    ${setsHTML}
    <div class="hint-text">${t('workout_hint_edit')}</div>
    ${addSetBtn}
  </div>`;
}

// ═══════════════════════════════════════════════════════════════════
// SWAP MODAL
// ═══════════════════════════════════════════════════════════════════
// Abduction and adduction are often the same machine turned around
const SWAP_ALSO={Glutes:'Adductors',Adductors:'Glutes'};
function openSwap(exId,muscle){
  A.swapTarget={exId,muscle};
  const alts=[muscle,SWAP_ALSO[muscle]].flatMap(m=>(LIBRARY[m]||[]).map(e=>({...e,m})));
  // Current session exercise IDs (to detect "in use")
  const currentIds=A.sessionExercises.map(e=>e.libId||e.id);
  const currentEx=A.sessionExercises.find(e=>e.id===exId);
  const currentLibId=currentEx?(currentEx.libId||currentEx.id):'';
  let items='';
  alts.forEach(alt=>{
    const isActive=alt.id===currentLibId;
    const inUse=!isActive&&currentIds.includes(alt.id);
    const lw=getLastWeight(alt.id);
    const cls='swap-item'+(isActive?' active':inUse?' in-use':' available');
    const click=inUse||isActive?'':`onclick="doSwap('${esc(exId)}','${esc(alt.m)}','${esc(alt.id)}')"`;
    const altName=esc(t(alt.id));
    const label=isActive?`✓ ${altName}`:altName;
    const status=isActive?`<div style="font-size:12px;color:#9090b0">${t('workout_current')}</div>`:inUse?`<div style="font-size:12px;color:#9090b0">${t('workout_in_use')}</div>`:'';
    const altCue=esc(cueOf(alt.id));
    const cueRow=(altCue&&!inUse&&!isActive)?`<div class="swap-cue">💡 ${altCue}</div>`:'';
    items+=`<div class="${cls}" ${click}>
      <div class="swap-row">
        <div>
          <div style="font-weight:700;font-size:14px;color:${isActive?'#d4a846':'#f2f0ea'}">${label}</div>
          <div style="font-size:12px;color:#9090b0;margin-top:2px">${alt.sets} ${t('workout_sets')} · ${alt.repRange[0]}–${alt.repRange[1]} ${t('workout_reps')}</div>
        </div>
        <div style="text-align:right">${lw?`<div style="font-size:12px;font-weight:700;color:#d4a846">${W(lw)}</div>`:''}${status}</div>
      </div>${cueRow}
    </div>`;
  });
  const modal=document.createElement('div');
  modal.className='modal-overlay';
  modal.id='swap-modal';
  modal.innerHTML=`
    <div class="modal-sheet">
      <div class="modal-hdr">
        <div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-weight:900;font-size:20px">${t('workout_swap_title')}</div>
          <div style="font-size:12px;color:#9090b0;margin-top:2px">${t('workout_muscle')} <span style="color:#d4a846;font-weight:700">${esc(t('muscle_'+muscle))}</span></div>
        </div>
        <button class="btn-back" style="width:48px;height:48px;font-size:20px;display:flex;align-items:center;justify-content:center" aria-label="${esc(t('close'))}" onclick="closeSwap()">✕</button>
      </div>
      <div class="modal-body">
        <button class="btn-ghost" style="margin-bottom:10px;color:#d4a846;border-color:#d4a84644" onclick="openExerciseForm({muscle:'${esc(muscle)}',onSave:e=>doSwap('${esc(exId)}',e.muscle,e.id)})">＋ ${t('cex_new')}</button>
        ${items}</div>
    </div>`;
  document.body.appendChild(modal);
}
// Swap handler: builds a proper session exercise from library entry
function doSwap(oldId,muscle,libId){
  const libEx=LIBRARY[muscle].find(x=>x.id===libId);
  if(!libEx)return;
  const oldEx=A.sessionExercises.find(e=>e.id===oldId);
  // Build a new exercise with a unique session ID
  const bn=oldId.match(/^b(\d+)/);
  const blockNum=bn?bn[1]:'0';
  const newEx={
    slot:oldEx&&(oldEx.slot||oldEx.libId),
    id:`b${blockNum}_${libId.replace('lib_','')}`,
    libId:libId,
    name:libEx.name,
    muscle:muscle,
    sets:libEx.sets,
    repRange:libEx.repRange,
    cues:libEx.cues
  };
  swapExercise(oldId,newEx);
}
function closeSwap(){
  const m=document.getElementById('swap-modal');
  if(m)m.remove();
  A.swapTarget=null;
}

// ═══════════════════════════════════════════════════════════════════
// PLATE CALCULATOR
// ═══════════════════════════════════════════════════════════════════
let _plateBar=PLATE_BARS[getUnit()][0];
let _platesDrawn=[]; // per side; plates already on the bar don't slide in again
function openPlateCalc(){
  const modal=document.createElement('div');
  modal.className='modal-overlay';
  modal.id='plate-modal';
  _platesDrawn=[];
  modal.innerHTML=`
    <div class="modal-sheet" style="display:block;overflow-y:auto;padding:12px 20px 24px">
      <div class="modal-hdr" style="padding:0 0 8px;border-bottom:none">
        <div style="font-family:'Barlow Condensed',sans-serif;font-weight:900;font-size:20px">${t('plate_title')}</div>
        <button class="btn-back" style="width:48px;height:48px;font-size:20px;display:flex;align-items:center;justify-content:center" aria-label="${esc(t('close'))}" onclick="closePlateCalc()">✕</button>
      </div>
      <input id="plate-total" type="text" inputmode="decimal" autocomplete="off" class="kg-inp" style="margin-bottom:12px" placeholder="${tu('plate_total')}" oninput="updatePlateCalc()">
      <div id="plate-bars" style="display:flex;gap:6px;margin-bottom:18px">
        ${PLATE_BARS[getUnit()].map(b=>`<button class="free-pill${b===_plateBar?' active':''}" data-bar="${b}" onclick="selectPlateBar(${b})">${t('plate_bar')} ${b} ${getUnit()}</button>`).join('')}
      </div>
      <div id="plate-result" style="min-height:64px"></div>
    </div>`;
  document.body.appendChild(modal);
  updatePlateCalc();
  const inp=document.getElementById('plate-total');
  if(inp)inp.focus();
}
function selectPlateBar(b){
  _plateBar=b;
  document.querySelectorAll('#plate-bars .free-pill').forEach(el=>el.classList.toggle('active',+el.dataset.bar===b));
  updatePlateCalc();
}
// Barbell with the plates on both sides. New plates slide on from the ends.
function barbellSVG(plates){
  const colors=PLATE_COLORS[getUnit()],MID=170,COLLAR=52,Y=56;
  let same=0;
  while(same<plates.length&&plates[same]===_platesDrawn[same])same++;
  _platesDrawn=plates;
  const side=dir=>plateLayout(plates,PLATE_SIZES[getUnit()],108).map((d,i)=>{
    const from=MID+dir*(COLLAR+d.x),x=dir>0?from:from-d.w,cx=x+d.w/2,[bg,fg]=colors[d.p];
    return`<g${i<same?'':` class="plate-in" style="--from:${dir*90}px;animation-delay:${(i-same)*140}ms"`}>
      <rect x="${x.toFixed(1)}" y="${(Y-d.h/2).toFixed(1)}" width="${d.w.toFixed(1)}" height="${d.h.toFixed(1)}" rx="3" fill="${bg}" stroke="#00000066"/>
      ${d.w>=10?`<text x="${cx.toFixed(1)}" y="${Y}" transform="rotate(-90 ${cx.toFixed(1)} ${Y})" text-anchor="middle" dominant-baseline="central" font-size="${d.p<5?10:12}" font-weight="800" fill="${fg}">${d.p}</text>`:''}
    </g>`;
  }).join('');
  return`<svg class="barbell" viewBox="0 0 340 112" aria-hidden="true">
    <rect x="${MID-COLLAR}" y="${Y-3}" width="${COLLAR*2}" height="6" fill="#8a8a9e"/>
    <rect x="4" y="${Y-5}" width="${MID-COLLAR-4}" height="10" rx="2" fill="#b9b9c8"/>
    <rect x="${MID+COLLAR}" y="${Y-5}" width="${MID-COLLAR-4}" height="10" rx="2" fill="#b9b9c8"/>
    <rect x="${MID-COLLAR-1}" y="${Y-10}" width="6" height="20" rx="2" fill="#d4a846"/>
    <rect x="${MID+COLLAR-5}" y="${Y-10}" width="6" height="20" rx="2" fill="#d4a846"/>
    ${side(-1)}${side(1)}
  </svg>`;
}
function updatePlateCalc(){
  const el=document.getElementById('plate-result');
  if(!el)return;
  const inp=document.getElementById('plate-total');
  const total=parseFloat(String(inp?inp.value:'').replace(',','.'));
  if(!total||isNaN(total)){
    el.innerHTML=`${barbellSVG([])}<div style="color:#9090b0;font-size:13px;text-align:center">${t('plate_hint')}</div>`;
    return;
  }
  const r=plateBreakdown(total,_plateBar,PLATE_SIZES[getUnit()]);
  if(!r){
    el.innerHTML=`${barbellSVG([])}<div style="color:#e05555;font-size:13px;text-align:center">${t('plate_too_light')}</div>`;
    return;
  }
  const chips=r.plates.length
    ?[...new Set(r.plates)].map(p=>{const n=r.plates.filter(q=>q===p).length;return`<span style="display:inline-flex;align-items:center;gap:4px;font-weight:700;font-size:14px">${n>1?`${n} ×`:''}<span class="plate-chip" style="border-color:${PLATE_COLORS[getUnit()][p][0]}">${p}</span></span>`;}).join('')
    :`<span style="color:#9090b0;font-size:13px">${t('plate_bar_only')}</span>`;
  el.innerHTML=`${barbellSVG(r.plates)}<div style="text-align:center">
    <div style="font-size:12px;color:#9090b0;margin-bottom:10px">${t('plate_per_side')} (${r.perSide} ${getUnit()})</div>
    <div style="display:flex;gap:6px 12px;justify-content:center;flex-wrap:wrap">${chips}</div>
    ${r.remainder>0.01?`<div style="font-size:12px;color:#e8c55a;margin-top:10px">${t('plate_leftover')} ${r.remainder} ${getUnit()}</div>`:''}
  </div>`;
}
function closePlateCalc(){
  const m=document.getElementById('plate-modal');
  if(m)m.remove();
}

// ═══════════════════════════════════════════════════════════════════
// VIEWS
// ═══════════════════════════════════════════════════════════════════
function viewHomeLog(){
  const totalS=A.history.length;
  const weekS=A.history.filter(h=>isThisISOWeek(h.date)).length;
  const streak=getWeekStreak();
  const recent=[...A.history].slice(-3).reverse();
  const recentHTML=recent.length?`
    <div class="sec-title" style="margin-top:20px">${t('log_recent')}</div>
    ${recent.map(s=>`<div class="card" style="cursor:pointer" onclick="navigate('history')">
      <div class="row">
        <div style="font-weight:700;font-size:14px">${esc(dayLabelText(s.dayLabel))}</div>
        <div style="font-size:12px;color:#d4a846;font-weight:700">${fmtDate(s.date)}</div>
      </div>
      <div style="font-size:12px;color:#9090b0;margin-top:4px">${s.duration} ${t('complete_min')} · ${(s.exercises||[]).length} ${t('history_ex')}</div>
    </div>`).join('')}`:'';
  return`
  <div class="hdr">
    <div><div class="logo">RAUTALOKI</div><div class="hdr-sub">${today()}</div></div>
  </div>
  <div class="page home">
    <div class="h1">${esc(homeGreeting())}</div>
    <div class="stats-row">
      <button class="stat-box" onclick="goLog('sessions')"><div class="stat-val">${totalS}</div><div class="stat-lbl">${t('stat_sessions')}</div></button>
      <button class="stat-box" onclick="goLog('week')"><div class="stat-val">${weekS}</div><div class="stat-lbl">${t('stat_this_week')}</div></button>
      <button class="stat-box" onclick="goLog()"><div class="stat-val">${streak}</div><div class="stat-lbl">${t('streak_label')}</div></button>
    </div>
    <div class="acard">
      <div style="font-family:'Barlow Condensed',sans-serif;font-size:30px;font-weight:900;margin-bottom:14px">✏️ ${t('ob_mode_log')}</div>
      <button class="btn-primary" onclick="startLogWorkout()">${t('home_start')}</button>
    </div>
    ${recentHTML}
  </div>
  ${navHTML("home")}`;
}
function viewHome(){
  if(getMode()==='log')return viewHomeLog();
  const block=BLOCKS[A.blockIdx]||BLOCKS[0];
  if(!block)return`<div class="page"><div class="h1">No program</div><button class="btn-primary" onclick="navigate('onboarding')">${t('home_start')}</button></div>`;
  const nextB=BLOCKS[(A.blockIdx+1)%BLOCKS.length];
  const stu=getSessionsUntilSwap();
  const nextDay=block.days.find(d=>d.id===A.activeDayId)||block.days[0];
  if(nextDay!==block.days.find(d=>d.id===A.activeDayId)){A.activeDayId=nextDay.id;}
  const totalS=A.history.length;
  const weekS=A.history.filter(h=>isThisISOWeek(h.date)).length;

  // Shows the weight the workout will start with this week
  const deloadNow=isDeloadWeek();
  const pillsHTML=applyWupToExercises(dayExercises(block,nextDay)).map(ex=>{
    const lw=plannedWeight(ex,deloadNow);
    const bump=!deloadNow&&shouldIncrease(ex.id,ex.repRange,ex.libId)&&getFailStreak(ex.libId)<2;
    return`<span class="ex-pill"><span style="font-size:12px;color:#f2f0ea">${esc(exTitle(ex))}</span>${lw?`<span style="font-size:12px;font-weight:700;color:${bump?'#d4a846':'#9090b0'}">${bump?'↑':''}${W(lw)}</span>`:''}</span>`;
  }).join('');

  const swapAlert=stu<=2?`
    <div class="scard" style="margin-top:4px">
      <div style="font-size:12px;color:#e8c55a;font-weight:700;letter-spacing:.08em;margin-bottom:3px">🔄 ${t('home_block_swap_in')} ${stu} ${stu!==1?t('home_sessions'):t('home_session')}</div>
      <div style="font-size:13px;color:#f2f0ea">${t('home_coming_up')} <strong>${t('block_label')} ${nextB.id} — ${t('theme_'+nextB.theme)}</strong></div>
    </div>`:'';

  const dayListHTML=block.days.map(day=>{
    const isNext=day.id===A.activeDayId;
    const badge=isNext?`<span class="badge" style="background:#d4a84622;color:#d4a846">${t('home_next')}</span>`:'';
    return`<div class="card day-card" onclick="startWorkout('${day.id}')">
      <div>
        <div style="font-weight:700;font-size:15px">${day.emoji} ${esc(t('day_'+day.label))}</div>
        <div style="font-size:12px;color:#9090b0">${esc(t('focus_'+day.focus))}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px">${badge}<span class="day-arrow">›</span></div>
    </div>`;
  }).join('');

  const freq=(getProfile()||{freq:3}).freq,wup=getWupState();
  return`
  <div class="hdr">
    <div><div class="logo">RAUTALOKI</div><div class="hdr-sub">${today()}</div></div>
    <div style="text-align:right">
      <div style="font-size:12px;color:#e8c55a;font-weight:700;letter-spacing:.06em">${t('block_label')} ${block.id}</div>
      <div style="font-size:12px;color:#9090b0;margin-top:1px">${stu} ${stu!==1?t('home_sessions_left'):t('home_session_left')}</div>
    </div>
  </div>
  <div class="page home">
    <div class="h1">${esc(homeGreeting())}</div>
    <div class="sub">${freq} ${t('home_days_week')} ${freq<=3?t('home_full_body'):t('home_split')} ${BLOCKS.length} ${t('home_blocks_variation')}</div>
    <div class="stats-row">
      <button class="stat-box" onclick="goLog('sessions')"><div class="stat-val">${totalS}</div><div class="stat-lbl">${t('stat_sessions')}</div></button>
      <button class="stat-box" onclick="goLog('week')"><div class="stat-val">${weekS}<span>/${freq}</span></div><div class="stat-lbl">${t('stat_this_week')}</div></button>
      <button class="stat-box" onclick="navigate('program')"><div class="stat-val">${stu}</div><div class="stat-lbl">${t('stat_to_swap')}</div></button>
    </div>
    <div class="acard">
      <div style="font-size:12px;color:#d4a846;font-weight:700;letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px">
        ${t('home_up_next')} · ${t('block_label')} ${block.id} · ${t('home_day')} ${nextDay.id}
      </div>
      <div class="next-head">
        <div class="next-day">${nextDay.emoji} ${esc(t('day_'+nextDay.label))}</div>
        <span class="goal-tag">${t('goal_'+wup.goal)} · ${t('wup_week')} ${wup.week}/4${wup.week===4?` · 📉 ${t('wup_deload_label')}`:''}</span>
      </div>
      <div style="font-size:13px;color:#9090b0;margin-bottom:8px">${esc(t('focus_'+nextDay.focus))}</div>
      <div style="display:flex;flex-wrap:wrap;margin:0 -2px 12px">${pillsHTML}</div>
      <button class="btn-primary" onclick="startWorkout('${A.activeDayId}')">${t('home_start')}</button>
      <button class="btn-ghost" style="margin-top:8px" onclick="openFreeBuilder()">${t('free_open_builder')}</button>
    </div>
    ${swapAlert}
    ${(()=>{
      const cws=getCustomWorkouts();
      if(!cws.length)return'';
      const listHTML=cws.map(cw=>`
        <div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;">
          <div style="flex:1;cursor:pointer" onclick="startCustomWorkout('${escJsArg(cw.id)}')">
            <div style="font-weight:600;font-size:14px">▶ ${esc(cw.name)}</div>
            <div style="font-size:12px;color:#9090b0">${cw.exerciseIds.filter(_libFind).length} ${t('free_exercises')}</div>
          </div>
          <button class="icon-btn" aria-label="${esc(t('history_delete'))}" onclick="event.stopPropagation();confirmDeleteCustomWorkout('${escJsArg(cw.id)}')">${icon('trash',16)}</button>
        </div>`).join('');
      return`<div class="sec-title" style="margin-top:20px">${t('free_my_workouts')}</div>${listHTML}`;
    })()}
    <div class="sec-title" style="margin-top:20px">${t('home_all_days')} ${t('block_label')} ${block.id}</div>
    ${dayListHTML}
  </div>
  ${navHTML("home")}`;
}

function logExerciseInputHTML(){
  const ownNames=getLoggedExerciseNames();
  const currentNames=A.sessionExercises.map(e=>e.name).filter(Boolean);
  const options=matchExerciseNames(ownNames,'',currentNames).map(n=>`<option value="${esc(n)}">`).join('');
  return`<div class="card" style="margin-bottom:12px">
    <div style="display:flex;gap:8px">
      <input id="log-ex-inp" type="text" list="log-ex-names" placeholder="${esc(t('log_ex_placeholder'))}"
        style="flex:1;min-width:0;box-sizing:border-box;background:#1c1c2e;color:#f2f0ea;border:1px solid #333;border-radius:8px;padding:10px;font-size:14px;font-family:inherit"
        onkeydown="if(event.key==='Enter'){event.preventDefault();addLogExercise();}">
      <button class="btn-primary" style="width:auto;padding:10px 16px" onclick="addLogExercise()">${t('log_add_exercise')}</button>
    </div>
    <datalist id="log-ex-names">${options}</datalist>
  </div>`;
}
function viewWorkout(){
  const exercisesHTML=A.sessionExercises.map((ex,ei)=>buildExerciseCard(ex,ei)).join('');
  const done=doneSets(),total=totalSets();
  const pct=total?Math.round(done/total*100):0;
  const isDone=allDone();
  const someStarted=done>0&&!isDone;
  const deloadBanner=(!A.isLogWorkout&&A.sessionDeload)?`<div style="background:#1a1810;border:1px solid #e8c55a44;border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:13px;color:#e8c55a">📉 <strong>${t('wup_deload_week')}</strong> — ${t('wup_deload_desc')}</div>`:'';
  return`
  <div id="workout-hdr" class="hdr">
    <div>
      <div class="logo">RAUTALOKI</div>
      <div id="elapsed-txt" class="hdr-sub">${elapsedLabel()}</div>
    </div>
    <div style="display:flex;gap:8px">
      ${restToggleBtnHTML()}
      <button style="background:none;border:1px solid #1c1c2e;color:#9090b0;width:48px;height:48px;border-radius:12px;display:flex;align-items:center;justify-content:center" aria-label="${esc(t('plate_title'))}" onclick="openPlateCalc()">${icon('dumbbell',20)}</button>
      <button style="background:none;border:1px solid #1c1c2e;color:#d4a846;font-weight:700;font-size:18px;width:48px;height:48px;border-radius:12px;display:flex;align-items:center;justify-content:center" aria-label="${esc(t('ask_quit'))}" onclick="cancelWorkout()">✕</button>
    </div>
  </div>
  <div class="page">
    <div class="progress-track"><div id="progress-fill" class="progress-fill" style="width:${pct}%"></div></div>
    ${deloadBanner}
    ${A.isLogWorkout?logExerciseInputHTML():''}
    ${exercisesHTML}
    <div style="height:12px"></div>
    <button id="finish-btn" class="btn-primary" onclick="finishWorkout()" ${isDone?'':'disabled'}>
      ${isDone?t('workout_finish'):`${done} / ${total} ${t('workout_sets_done')}`}
    </button>
    ${isDone?'':`<div style="text-align:center;font-size:12px;color:#9090b0;margin-top:8px">${t('workout_complete_all')}</div>`}
    ${someStarted?`<button class="btn-ghost" style="margin-top:10px;color:#9090b0;border-color:#1c1c2e" onclick="quitWithoutCompleting()">${t('workout_quit')}</button>`:''}
  </div>
  <div id="rest-bar" class="rest-bar">
    <button class="rest-btn" aria-label="${esc(t('rest_minus'))}" onclick="adjustRest(-15)">−15</button>
    <div id="rest-time" class="rest-time"></div>
    <button class="rest-btn" aria-label="${esc(t('rest_plus'))}" onclick="adjustRest(15)">+15</button>
    <button class="rest-btn rest-skip" onclick="skipRest()">${t('workout_skip')}</button>
  </div>`;
}

function viewComplete(){
  const s=A.completedSession;
  if(!s)return viewHome();
  const vol=s.exercises.reduce((a,e)=>a+e.sets.reduce((b,st)=>b+(parseFloat(st.weight)||0)*(parseFloat(st.reps)||0),0),0);
  const curBlock=BLOCKS[A.blockIdx]||BLOCKS[0];
  const nd=(curBlock&&s.blockId!=="log"&&s.blockId!=="free")?curBlock.days.find(d=>d.id===getNextDayId()):null;
  const blockSwapped=curBlock&&curBlock.id!==s.blockId&&s.blockId!=="free"&&s.blockId!=="log";
  const swapNote=blockSwapped?`
    <div class="scard" style="margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;color:#e8c55a;margin-bottom:4px;text-transform:uppercase;letter-spacing:.1em">🔄 ${t('complete_switch')}</div>
      <div style="font-size:14px;color:#f2f0ea">${t('complete_now_starting')} <strong>${t('block_label')} ${curBlock.id} — ${t('theme_'+curBlock.theme)}</strong>.</div>
    </div>`:'';
  const prCard=(A.newPRs&&A.newPRs.length)?`
    <div class="acard pop-in" style="margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;color:#d4a846;margin-bottom:6px;text-transform:uppercase;letter-spacing:.1em">🎉 ${t('pr_new')}</div>
      ${A.newPRs.map(p=>`<div style="display:flex;justify-content:space-between;padding:3px 0"><span style="font-size:14px">${esc(p.libId?t(p.libId):p.name||p.key)}</span><span style="font-size:14px;font-weight:700;color:#d4a846">${W(p.prev)} → ${W(p.weight)}</span></div>`).join('')}
    </div>`:'';
  const dayLabel=dayLabelText(s.dayLabel);
  return`
  <div class="page">
    <div class="complete-center">
      <div class="pop-in" style="font-size:72px">🏆</div>
      <div style="font-family:'Barlow Condensed',sans-serif;font-size:52px;font-weight:900;color:#d4a846;margin-top:12px">${t('complete_done')}</div>
      <div style="color:#9090b0;font-size:14px;margin-top:4px">${esc(dayLabel)} · ${s.duration} ${t('complete_min')}</div>
    </div>
    <div class="stats-row">
      <div class="stat-box"><div class="stat-val">${s.duration}m</div><div class="stat-lbl">${t('stat_duration')}</div></div>
      <div class="stat-box"><div class="stat-val">${s.exercises.length}</div><div class="stat-lbl">${t('stat_exercises')}</div></div>
      <div class="stat-box"><div class="stat-val">${vol>0?Math.round(toUnit(vol,getUnit())/100)/10+'k':'—'}</div><div class="stat-lbl">${tu('stat_volume')}</div></div>
    </div>
    ${swapNote}
    ${prCard}
    ${nd?`<div class="card" style="margin-bottom:16px">
      <div style="font-size:12px;color:#9090b0;margin-bottom:6px;text-transform:uppercase;letter-spacing:.08em;font-weight:700">${t('complete_up_next')}</div>
      <div style="font-weight:700;font-size:16px">${nd.emoji} ${esc(t('day_'+nd.label)||nd.label)}</div>
      <div style="font-size:13px;color:#9090b0;margin-top:2px">${esc(t('focus_'+nd.focus)||nd.focus)}</div>
    </div>`:''}
    <div class="card" style="margin-bottom:16px">
      <div style="font-size:12px;color:#9090b0;margin-bottom:8px;text-transform:uppercase;letter-spacing:.08em;font-weight:700">${t('notes_label')}</div>
      <textarea placeholder="${t('notes_placeholder')}" rows="3" oninput="A.currentNotes=this.value" style="width:100%;box-sizing:border-box;background:#1c1c2e;color:#f2f0ea;border:1px solid #d4a84660;border-radius:8px;padding:10px;font-size:14px;font-family:inherit;resize:none;outline:none">${esc(A.currentNotes||'')}</textarea>
    </div>
    <button class="btn-primary" onclick="saveNotesAndGoHome()">${t('complete_back')}</button>
  </div>`;
}

// ── Activity heatmap + weekly streak ──
// Day label for display: translated program-day key when one exists,
// otherwise the stored label as-is (free/custom workout names).
function dayLabelText(l){if(!l)return'';const k='day_'+l,s=t(k);return s===k?l:s;}
function getSessionsByDay(){
  const m={};
  A.history.forEach(h=>{const d=new Date(h.date);const k=`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;(m[k]=m[k]||[]).push(h);});
  return m;
}
function hmSelect(key){
  A._hmSel=A._hmSel===key?null:key;
  render();
}
// From the home page's figures to the matching window on the log page
function goLog(sheet){
  navigate('history');
  if(sheet)openLive(sheet);
}
// Open a workout from the activity grid or an exercise's page in the list of workouts
function openSession(si){
  A._hmSel=null;A.histShown=Math.max(A.histShown,si+1);A._openSessions.clear();A._openSessions.add(si);
  openLive('sessions');
  const el=document.getElementById('session-'+si);
  if(!el)return;
  el.classList.add('flash');
  el.scrollIntoView({block:'start'});
}
// The grid opens at the newest week; the place is kept (from the right edge) when the view is drawn again
function onHmScroll(el){
  A._hmBack=el.scrollWidth-el.clientWidth-el.scrollLeft;
  el.classList.toggle('more',el.scrollLeft>2);
  if(A._hmSel)positionHmTip();
}
function restoreHmScroll(){
  const el=document.querySelector('.hm-grid');
  if(!el)return;
  el.scrollLeft=el.scrollWidth-el.clientWidth-(A._hmBack||0);
  onHmScroll(el);
}
function closeHmTip(){
  A._hmSel=null;
  const tip=document.getElementById('hm-tip'),cell=document.querySelector('.hm-cell.sel');
  if(tip)tip.remove();
  if(cell)cell.classList.remove('sel');
}
// A tap anywhere else closes the day's box; a tap on another workout day moves it there
document.addEventListener('click',e=>{if(A._hmSel&&!e.target.closest('.hm-tip,.hm-cell.hit'))closeHmTip();});
function positionHmTip(){
  const tip=document.getElementById('hm-tip'),cell=document.querySelector('.hm-cell.sel'),wrap=document.querySelector('.hm-wrap');
  if(!tip||!cell||!wrap)return;
  const gr=cell.closest('.hm-grid').getBoundingClientRect(),c0=cell.getBoundingClientRect();
  if(c0.right<gr.left+4||c0.left>gr.right-4){tip.classList.remove('pos');return;}
  const wr=wrap.getBoundingClientRect(),cr=cell.getBoundingClientRect(),tr=tip.getBoundingClientRect();
  const center=cr.left-wr.left+cr.width/2;
  tip.style.left=`${tipLeft(center,tr.width,wr.width)}px`;
  let top=cr.top-wr.top-tr.height-6;
  if(top<0)top=cr.bottom-wr.top+6;
  tip.style.top=`${top}px`;
  tip.classList.add('pos');
}
function getWeekStreak(){
  const weeks=new Set(A.history.map(h=>getISOWeekKey(new Date(h.date))));
  let streak=0;
  const cursor=new Date();
  if(!weeks.has(getISOWeekKey(cursor)))cursor.setDate(cursor.getDate()-7);
  while(weeks.has(getISOWeekKey(cursor))){streak++;cursor.setDate(cursor.getDate()-7);}
  return streak;
}
function buildHeatmapHTML(){
  const byDay=getSessionsByDay();
  const now=new Date();now.setHours(0,0,0,0);
  const dow=(now.getDay()+6)%7;
  const end=new Date(now);end.setDate(now.getDate()+(6-dow));
  const WEEKS=heatmapWeeks(A.history.reduce((m,h)=>{const d=Date.parse(h.date);return d<m?d:m;},+now),now); // 12 fit at a time, the rest by swiping
  let cols='';
  for(let w=WEEKS-1;w>=0;w--){
    const monday=new Date(end);monday.setDate(end.getDate()-w*7-6);
    let col=`<div class="hm-wk">${isoWeekNumber(monday)}</div>`;
    for(let d=6;d>=0;d--){
      const cur=new Date(end);cur.setDate(end.getDate()-w*7-d);
      const key=`${cur.getFullYear()}-${cur.getMonth()}-${cur.getDate()}`;
      const hit=!!byDay[key];
      col+=`<div class="hm-cell${hit?' hit':''}${cur>now?' future':''}${A._hmSel===key?' sel':''}"${hit?` role="button" tabindex="0" aria-label="${esc(cur.toLocaleDateString(getLang()==='fi'?'fi-FI':'en-GB',{weekday:'long',day:'numeric',month:'long'})+': '+byDay[key].map(h=>dayLabelText(h.dayLabel)).join(', '))}" onclick="hmSelect('${key}')"`:''}></div>`;
    }
    cols+=`<div class="hm-col">${col}</div>`;
  }
  const dayLabels=[0,1,2,3,4,5,6].map(i=>`<div class="hm-day">${t('dow_'+i)}</div>`).join('');
  let tip='';
  const sel=A._hmSel&&byDay[A._hmSel];
  if(sel){
    const[y,mo,da]=A._hmSel.split('-').map(Number);
    const ds=new Date(y,mo,da).toLocaleDateString(getLang()==='fi'?'fi-FI':'en-GB',{weekday:'short',day:'numeric',month:'short',...(y!==now.getFullYear()?{year:'numeric'}:{})});
    const rows=sel.map(s=>`<button class="hm-open" onclick="openSession(${A.history.length-1-A.history.indexOf(s)})"><span>${esc(dayLabelText(s.dayLabel)||t('log_workout_label'))}${(s.blockLabel&&s.blockId!=='free'&&s.blockId!=='log')?` · ${t('block_label')} ${esc(s.blockId)}`:''}</span><span aria-hidden="true">›</span></button>`).join('');
    tip=`<div class="hm-tip" id="hm-tip"><div class="hm-tip-date">${ds}</div>${rows}</div>`;
  }
  return`<div class="hm-wrap">
    <div class="hm-days"><div class="hm-wk"></div>${dayLabels}</div>
    <div class="hm-grid" onscroll="onHmScroll(this)">${cols}</div>
    ${tip}
  </div>`;
}

// ── Body weight log ──
function getBodyweightLog(){return ls.get(SK.bodyweight)||[];}
function addBodyweight(){
  const inp=document.getElementById('bw-inp');
  if(!inp)return;
  const v=parseWeight(typedToKg(inp.value,getUnit()));
  if(!v||v>400){showToast(t('weight_invalid'),3000);return;}
  const log=getBodyweightLog();
  const todayKey=localDateKey(new Date());
  const idx=log.findIndex(e=>localDateKey(new Date(e.date))===todayKey);
  const entry={date:new Date().toISOString(),kg:v};
  if(idx>=0)log[idx]=entry;else log.push(entry);
  ls.set(SK.bodyweight,log);
  render();
}

function toggleSession(i){if(A._openSessions.has(i))A._openSessions.delete(i);else A._openSessions.add(i);render();}
function toggleHistEx(key){if(A._openHistEx.has(key))A._openHistEx.delete(key);else A._openHistEx.add(key);render();}
function countText(n,what){return`${n} ${t(`n_${what}_${n===1?'one':'many'}`)}`;}
// ── Exercises on the log page: record and trend in the list, everything else on the exercise's own page ──
const MUSCLES=['Quads','Hamstrings','Glutes','Adductors','Calves','Chest','Back','Shoulders','Biceps','Triceps','Abs'];
const EX_FIRST=5;
const unitText=v=>`${Math.round(v*10)/10}${getUnit()==='lb'?' lb':'kg'}`;
function exSummaryTitle(e){return exTitle({libId:e.libId,name:e.name});}
// Bodyweight exercises have no weights to follow, so their repetitions are shown instead
function exTrend(e){return e.best?getProgressData(e.key,'max'):e.sessions.map(x=>({date:x.date,max:x.reps}));}
function bestText(e){return e.best?`<b>${W(e.best.weight)}</b> × ${e.best.reps}`:`<b>${e.mostReps.reps}</b> ${t('workout_reps')}`;}
function sparkline(points){
  if(points.length<2)return'';
  const v=points.slice(-20).map(p=>p.max),lo=Math.min(...v),span=Math.max(...v)-lo;
  const xy=v.map((y,i)=>`${(2+i/(v.length-1)*60).toFixed(1)},${(span?21-(y-lo)/span*18:12).toFixed(1)}`).join(' ');
  return`<svg width="64" height="24" viewBox="0 0 64 24" aria-hidden="true" style="flex-shrink:0"><polyline fill="none" stroke="#d4a846" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${xy}"/></svg>`;
}
function exerciseListHTML(){
  const all=exerciseSummaries(A.history);
  const groups=[...new Set(all.map(e=>e.muscle||'Other'))].sort((a,b)=>(MUSCLES.indexOf(a)+99)%99-(MUSCLES.indexOf(b)+99)%99);
  if(A.exFilter&&!groups.includes(A.exFilter))A.exFilter='';
  const match=A.exFilter?all.filter(e=>(e.muscle||'Other')===A.exFilter):all;
  const pill=(m,label)=>`<button class="chart-pill${A.exFilter===m?' active':''}" aria-pressed="${A.exFilter===m}" onclick="setExFilter('${escJsArg(m)}')">${esc(label)}</button>`;
  const name=m=>(T[getLang()]||T.en)['muscle_'+m]||m;
  return`    ${groups.length>1?`<div class="chart-pills" id="ex-pills">${pill('',t('ex_all'))}${groups.map(m=>pill(m,name(m))).join('')}</div>`:''}
    ${match.map(e=>`<button class="ex-row" onclick="openExercise('${escJsArg(e.key)}')">
      <span class="ex-row-main"><span class="ex-row-name">${esc(exSummaryTitle(e))}</span><span class="acc-sum" style="margin:2px 0 0;font-size:12px">🏆 ${bestText(e)} · ${fmtDate((e.best||e.mostReps).date)}</span></span>
      ${sparkline(exTrend(e))}<span aria-hidden="true" style="color:#d4a846;font-size:18px">›</span>
    </button>`).join('')}
`;
}
function setExFilter(m){
  const at=(document.getElementById('ex-pills')||{}).scrollLeft||0;
  A.exFilter=m;render();
  const el=document.getElementById('ex-pills');if(el)el.scrollLeft=at;
}
function openExercise(key){
  A._logScroll=window.scrollY;A._sheetScroll=(document.querySelector('#live-sheet .modal-body')||{}).scrollTop||0;A.exKey=key;A.exShown=EX_FIRST;A._hmSel=null;A.view='exercise';
  render();window.scrollTo(0,0);
}
// Back to the same place on the log page
function closeExercise(){
  A.view='history';A.sheet='exercises';
  render();window.scrollTo(0,A._logScroll||0);
  const body=document.querySelector('#live-sheet .modal-body');
  if(body)body.scrollTop=A._sheetScroll||0;
}
function openExerciseSession(i){navigate('history');openSession(A.history.length-1-i);}
function viewExercise(){
  const e=exerciseSummaries(A.history).find(x=>x.key===A.exKey);
  if(!e){A.view='history';return viewHistory();}
  const trend=exTrend(e),diff=trend.length>1?trend[trend.length-1].max-trend[0].max:0;
  const sign=diff>0?'+':diff<0?'−':'';
  const box=(v,l)=>`<div class="stat-box" style="padding:14px 6px"><div class="stat-val" style="font-size:20px">${v}</div><div class="stat-lbl">${l}</div></div>`;
  const setsText=sets=>{
    const done=sets.filter(x=>parseInt(x.reps)>0);
    const ws=[...new Set(done.map(x=>parseFloat(x.weight)||0))];
    if(ws.length===1)return done.map(x=>parseInt(x.reps)).join(' · ')+(ws[0]>0?` <span style="color:#d4a846">× ${W(ws[0])}</span>`:` ${t('workout_reps')}`);
    return done.map(x=>`<span style="white-space:nowrap">${parseInt(x.reps)}${parseFloat(x.weight)>0?` <span style="color:#d4a846">× ${W(x.weight)}</span>`:''}</span>`).join(', ');
  };
  const recent=[...e.sessions].reverse();
  return`
  <div class="hdr"><div class="logo">RAUTALOKI</div></div>
  <div class="page">
    <div class="row" style="justify-content:flex-start;gap:12px;margin-bottom:14px">
      <button class="btn-arrow" aria-label="${esc(t('back'))}" onclick="closeExercise()">←</button>
      <div class="h2" style="margin:0">${esc(exSummaryTitle(e))}</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(${e.best?3:2},1fr);gap:8px;margin-bottom:12px">
      ${box(e.best?`${W(e.best.weight)} × ${e.best.reps}`:`${e.mostReps.reps}`,e.best?t('ex_record'):t('ex_record_reps'))}
      ${e.best?box(unitText(est1RM(toUnit(e.best.weight,getUnit()),e.best.reps)),t('ex_est')):''}
      ${box(trend.length>1?sign+(e.best?unitText(Math.abs(diff)):Math.abs(diff)):'–',t('ex_since_start'))}
    </div>
    <div class="card" style="margin-bottom:16px"><div class="sec-title">${t('chart_title')}</div>
      ${e.best?renderProgressChart(e.key):trend.length>1?renderLineChart(trend):`<div style="text-align:center;color:#9090b0;font-size:13px;padding:20px 0">${t('chart_no_data')}</div>`}
    </div>
    <div class="card"><div class="sec-title">${t('ex_recent')}</div>
      ${recent.slice(0,A.exShown).map(x=>`<button class="ex-row" style="min-height:48px" onclick="openExerciseSession(${x.i})">
        <span style="font-size:13px;color:#9090b0;flex-shrink:0">${fmtDate(x.date)}</span><span style="flex:1;text-align:right;font-size:14px;font-weight:700">${setsText(x.sets)}</span><span aria-hidden="true" style="color:#d4a846;font-size:18px">›</span>
      </button>`).join('')}
      ${recent.length>A.exShown?`<button class="btn-tiny" style="width:100%;margin-top:10px" onclick="A.exShown+=HIST_MORE;render()">${t('history_more')} (${recent.length-A.exShown})</button>`:''}
    </div>
  </div>
  ${navHTML("history")}`;
}
const HIST_FIRST=5,HIST_MORE=20;
function showMoreSessions(){A.histShown+=HIST_MORE;render();}
function monthTitle(d){const s=d.toLocaleDateString(getLang()==='fi'?'fi-FI':'en-GB',{month:'long',year:'numeric'});return s.charAt(0).toUpperCase()+s.slice(1);}
// What this week's button shows and what its window lists
function weekTotals(){
  const sets=getWeeklySetsByMuscle(),week=getISOWeekKey(new Date());
  return{sessions:A.history.filter(h=>getISOWeekKey(new Date(h.date))===week).length,total:Object.values(sets).reduce((a,n)=>a+n,0)};
}
function weekHTML(){
  const weekSets=getWeeklySetsByMuscle();
  const activeMuscles=Object.keys(weekSets).filter(m=>weekSets[m]>0);
  if(!activeMuscles.length)return`<div class="set-desc" style="padding:12px 0">${t('week_empty')}</div>`;
  const sorted=MUSCLES.filter(m=>weekSets[m]>0).concat(activeMuscles.filter(m=>!MUSCLES.includes(m)&&weekSets[m]>0));
  const maxSets=Math.max(...sorted.map(m=>weekSets[m]),20);
  const TARGET=10;
  const bars=sorted.map(m=>{
    const sets=weekSets[m];
    const pct=Math.min(100,Math.round(sets/maxSets*100));
    const targetPct=Math.min(100,Math.round(TARGET/maxSets*100));
    const met=sets>=TARGET;
    return`<div style="display:flex;align-items:center;gap:8px;margin-bottom:7px">
      <div style="width:76px;font-size:12px;color:#9090b0;flex-shrink:0">${t('muscle_'+m)}</div>
      <div style="flex:1;position:relative;height:10px;background:#1c1c2e;border-radius:5px;overflow:visible">
        <div style="position:absolute;left:0;top:0;height:100%;width:${pct}%;background:${met?'#d4a846':'#4a4a70'};border-radius:5px"></div>
        <div style="position:absolute;left:${targetPct}%;top:-2px;height:14px;width:2px;background:#d4a84680;border-radius:1px"></div>
      </div>
      <div style="width:22px;font-size:12px;font-weight:700;color:${met?'#d4a846':'#9090b0'};text-align:right">${sets}</div>
    </div>`;
  }).join('');
  return`<div style="font-size:14px;color:#a8a8c4;margin-bottom:14px">${countText(weekTotals().sessions,'sessions')} · ${countText(weekTotals().total,'sets')}</div>${bars}<div style="font-size:12px;color:#9090b0;margin-top:6px">${t('weekly_target')}</div>`;
}
function bodyweightHTML(){
  const log=getBodyweightLog();
  return`<div style="display:flex;gap:8px;margin:4px 0 14px">
      <input id="bw-inp" type="text" inputmode="decimal" autocomplete="off" class="kg-inp" style="flex:1" placeholder="${tu('bw_placeholder')}" value="">
      <button class="btn-check" style="width:auto;padding:11px 18px" onclick="addBodyweight()">${t('bw_add')}</button>
    </div>
    ${log.length?renderLineChart(log.map(e=>({date:e.date,max:weightNum(e.kg,getUnit())}))):''}`;
}
function sessionsHTML(){
  const hist=[...A.history].reverse();
  if(!hist.length)return`<div class="set-desc" style="padding:12px 0">${t('history_empty')}</div>`;
  let content='';
  const monthOf=x=>{const d=new Date(x);return`${d.getFullYear()}-${d.getMonth()}`;};
  const perMonth={};
  hist.forEach(h=>{const m=monthOf(h.date);perMonth[m]=(perMonth[m]||0)+1;});
  let prevMonth='';
  hist.slice(0,A.histShown).forEach((session,si)=>{
    const month=monthOf(session.date);
    if(month!==prevMonth)content+=`<div class="hist-month"><span>${monthTitle(new Date(session.date))}</span><span>${countText(perMonth[month],'sessions')}</span></div>`;
    prevMonth=month;
    const vol=(session.exercises||[]).reduce((a,e)=>a+(e.sets||[]).reduce((b,st)=>b+(parseFloat(st.weight)||0)*(parseFloat(st.reps)||0),0),0);
    const ds=fmtDate(session.date);
    let exRows='';
    (session.exercises||[]).forEach((ex,ei)=>{
      const wts=(ex.sets||[]).map(st=>parseFloat(st.weight)||0).filter(w=>w>0);
      const maxW=wts.length?Math.max(...wts):0;
      const maxR=Math.max(0,...(ex.sets||[]).map(st=>parseInt(st.reps)||0));
      if(maxW<=0&&maxR<=0)return;
      const exName=esc(exTitle(ex));
      const exKey=`${si}_${ei}`;
      const exOpen=A._openHistEx.has(exKey);
      const setRows=(ex.sets||[]).map((st,sti)=>{
        const r=st.reps!==undefined&&st.reps!==''?st.reps:'–';
        const w=parseFloat(st.weight)>0?`${r} × ${W(st.weight)}`:`${r} ${t('workout_reps')}`;
        return`<div style="display:flex;justify-content:space-between;padding:4px 0 4px 12px;font-size:12px;color:#9090b0">
          <span>${sti+1}.</span><span>${esc(w)}</span>
        </div>`;
      }).join('');
      exRows+=`<div style="border-top:1px solid #1c1c2e;margin-top:5px;padding-top:5px">
        <div class="row acc" role="button" tabindex="0" aria-expanded="${exOpen}" onclick="toggleHistEx('${exKey}')">
          <div style="font-size:13px;color:#9090b0">${exName}</div>
          <div style="display:flex;align-items:center;gap:6px">
            <div style="font-size:13px;font-weight:700">${maxW>0?W(maxW):`${maxR} ${t('workout_reps')}`}</div>
            <div style="font-size:12px;color:#9090b0;transition:transform .2s;transform:rotate(${exOpen?'180':'0'}deg)" aria-hidden="true">▼</div>
          </div>
        </div>
        ${exOpen?setRows:''}
      </div>`;
    });
    const sessionDayLabel=dayLabelText(session.dayLabel);
    const open=A._openSessions&&A._openSessions.has(si);
    content+=`<div id="session-${si}" class="session-row" style="border-top:1px solid #1c1c2e;padding:10px 0 ${open?'6px':'10px'};">
      <div class="row acc" role="button" tabindex="0" aria-expanded="${!!open}" onclick="toggleSession(${si})">
        <div style="font-weight:700;font-size:14px">${esc(sessionDayLabel||'')}</div>
        <div style="display:flex;align-items:center;gap:8px">
          <div style="font-size:12px;color:#d4a846;font-weight:700">${ds}</div>
          ${(session.blockLabel&&session.blockId!=='free'&&session.blockId!=='log')?`<div style="font-size:12px;color:#9090b0">${t('block_label')} ${esc(session.blockId)}</div>`:''}
          <div style="font-size:12px;color:#9090b0;transition:transform .2s;transform:rotate(${open?'180':'0'}deg)" aria-hidden="true">▼</div>
        </div>
      </div>
      ${open?`<div style="margin-top:8px">
        <div style="font-size:12px;color:#9090b0;display:flex;gap:6px;flex-wrap:wrap">
          <span class="tag">${session.duration} ${t('complete_min')}</span>
          <span class="tag">${(session.exercises||[]).length} ${t('history_ex')}</span>
          ${vol>0?`<span class="tag">${Math.round(toUnit(vol,getUnit()))} ${getUnit()} ${t('history_vol')}</span>`:''}
          ${session.partial?`<span class="tag" style="color:#ff4455;border:1px solid #ff445533">${t('history_partial')}</span>`:''}
        </div>
        <div style="margin-top:6px">${exRows}</div>
        ${(session.notes&&session.notes.trim())?`<div style="font-size:13px;color:#9090b0;font-style:italic;margin-top:10px;padding-top:8px;border-top:1px solid #1c1c2e">"${esc(session.notes)}"</div>`:''}
        <div style="display:flex;gap:10px;margin-top:12px">
          <button class="btn-tiny" style="flex:1;color:#d4a846;border-color:#d4a84644" onclick="event.stopPropagation();openEditSession(${hist.length-1-si})">${t('history_edit')}</button>
          <button class="btn-tiny" style="flex:1;color:#ff4455;border-color:#ff445533" onclick="event.stopPropagation();deleteSession(${hist.length-1-si})">${t('history_delete')}</button>
        </div>
      </div>`:''}
    </div>`;
  });
  return content+(hist.length>A.histShown?`<button class="btn-tiny" style="width:100%;margin-top:6px" onclick="showMoreSessions()">${t('history_more')} (${hist.length-A.histShown})</button>`:'');
}
function viewHistory(){
  const hist=[...A.history].reverse();
  const streak=getWeekStreak();
  const streakSection=hist.length?`<div class="card" style="margin-bottom:16px">
    <div class="row" style="margin-bottom:10px">
      <div class="sec-title" style="margin:0">${t('heatmap_title')}</div>
      ${streak>0?`<div style="font-size:12px;font-weight:700;color:#d4a846">🔥 ${streak} ${t('streak_label')}</div>`:''}
    </div>
    ${buildHeatmapHTML()}
  </div>`:'';
  const tile=(sheet,emoji,title,value)=>`<button class="log-tile" onclick="openLive('${sheet}')"><span class="log-emoji" aria-hidden="true">${emoji}</span><span class="log-name">${title}</span><span class="log-val">${value}</span></button>`;
  const bw=getBodyweightLog().slice(-1)[0],week=weekTotals(),exs=exerciseSummaries(A.history);
  return`
  <div class="hdr"><div class="logo">RAUTALOKI</div></div>
  <div class="page">
    <div class="h2">${t('history_title')}</div>
    ${streakSection}
    ${hist.length?'':`<div style="color:#9090b0;text-align:center;padding:32px 0">${t('history_empty')}</div>`}
    <div class="log-tiles">
      ${hist.length?tile('sessions','📒',t('stat_sessions'),`<b>${hist.length}</b> · ${t('log_latest')} ${fmtDate(hist[0].date)}`)
        +tile('week','📊',t('weekly_volume_title'),`<b>${countText(week.sessions,'sessions')}</b> · ${countText(week.total,'sets')}`):''}
      ${exs.length?tile('exercises','🏆',t('ex_list_title'),`<b>${exs.length}</b> · ${t('log_ex_sub')}`):''}
      ${tile('weight','⚖️',t('bw_title'),bw?`<b>${W(bw.kg)}</b> · ${fmtDate(bw.date)}`:t('log_none'))}
    </div>
  </div>
  ${navHTML("history")}`;
}

function viewProgram(){
  if(!BLOCKS.length)return`<div class="page"><div class="h2">${t('program_title')}</div><div class="sub">No program yet.</div></div>${navHTML("program")}`;
  const block=BLOCKS[A.blockIdx]||BLOCKS[0];
  const nextB=BLOCKS[(A.blockIdx+1)%BLOCKS.length];
  const stu=getSessionsUntilSwap();
  const pb=BLOCKS[A.previewBlockIdx]||BLOCKS[0];

  const tabsHTML=BLOCKS.map((b,i)=>{
    const isPreview=i===A.previewBlockIdx;
    const isActive=i===A.blockIdx;
    return`<button class="block-tab"
      style="background:${isPreview?'#d4a846':'#1c1c30'};color:${isPreview?'#080810':'#9090b0'};border-color:${isActive?'#d4a846':'transparent'}"
      onclick="setPreviewBlock(${i})">${t('block_label')} ${b.id}${isActive?' ✓':''}</button>`;
  }).join('');

  const daysHTML=pb.days.map(day=>{
    let exRows='';
    dayExercises(pb,day).forEach(ex=>{
      const lw=getLastWeight(ex.libId)??getLastWeight(ex.id);
      exRows+=`<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-top:1px solid #1c1c2e">
        <div>
          <div style="font-size:13px;font-weight:600">${esc(exTitle(ex))}<span class="mtag">${esc(t('muscle_'+ex.muscle))}</span></div>
          <div style="font-size:12px;color:#9090b0">${ex.sets} ${t('workout_sets')} · ${ex.repRange[0]}–${ex.repRange[1]} ${t('workout_reps')}</div>
        </div>
        <div class="prog-end">${lw?W(lw):''}${ANIMATIONS[ex.libId]?`<button class="prog-how" aria-label="${esc(t('demo_aria')+': '+exTitle(ex))}" onclick="openDemo('${ex.libId}')">${icon('figure',22)}</button>`:''}</div>
      </div>`;
    });
    return`<div class="card" style="margin-bottom:10px">
      <div class="row" style="margin-bottom:10px">
        <div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-weight:900;font-size:20px">${day.emoji} ${esc(t('day_'+day.label))}</div>
          <div style="font-size:12px;color:#9090b0">${esc(t('focus_'+day.focus))}</div>
        </div>
        <div style="font-family:'Barlow Condensed',sans-serif;font-size:26px;font-weight:900;color:#1c1c2e">${day.id}</div>
      </div>
      ${exRows}
    </div>`;
  }).join('');

  const freq=(getProfile()||{freq:3}).freq;
  return`
  <div class="hdr"><div class="logo">RAUTALOKI</div></div>
  <div class="page">
    <div class="h2">${t('program_title')}</div>
    <div class="acard" style="margin-bottom:16px">
      <div style="font-size:12px;font-weight:700;color:#d4a846;letter-spacing:.1em;margin-bottom:6px">${freq<=3?t('program_full_body'):t('program_split')} · ${freq}${t('program_per_week')} · ${BLOCKS.length} ${t('program_blocks')}</div>
      <div style="font-size:13px;color:#9090b0;line-height:1.6">
        ${BLOCKS.length} ${t('program_desc_1')} ${sessionsPerBlock()} ${t('program_desc_2')}
        ${t('program_desc_swap')}
      </div>
    </div>
    <div class="scard" style="margin-bottom:16px;display:flex;align-items:center;gap:14px">
      <div style="font-family:'Barlow Condensed',sans-serif;font-size:38px;font-weight:900;color:#e8c55a;line-height:1">${stu}</div>
      <div>
        <div style="font-size:13px;font-weight:700;color:#e8c55a">${stu!==1?t('program_sessions_until'):t('program_session_until')} ${t('block_label')} ${nextB.id}</div>
        <div style="font-size:12px;color:#9090b0;margin-top:2px">${esc(t('theme_'+nextB.theme))}</div>
      </div>
    </div>
    <div class="block-grid">${tabsHTML}</div>
    <div style="font-size:12px;color:#e8c55a;font-weight:700;margin-bottom:12px">
      ${esc(t('theme_'+pb.theme))}${A.blockIdx===A.previewBlockIdx?` · ${t('program_active')}`:''}
    </div>
    ${daysHTML}
  </div>
  ${navHTML("program")}`;
}

function viewOnboarding(){
  if(!_obState.mode){
    return`
    <div class="ob-page">
      <div class="ob-title">RAUTALOKI</div>
      <div style="font-size:14px;color:#9090b0;margin-bottom:8px">${t('ob_tagline')}</div>
      <div class="ob-sub">${t('ob_mode_title')}</div>
      <div class="card" style="cursor:pointer;text-align:left;margin-bottom:12px" onclick="obSelectMode('program')">
        <div style="font-weight:700;font-size:16px">📋 ${t('ob_mode_program')}</div>
        <div style="font-size:13px;color:#9090b0;margin-top:4px">${t('ob_mode_program_desc')}</div>
      </div>
      <div class="card" style="cursor:pointer;text-align:left" onclick="obSelectMode('log')">
        <div style="font-weight:700;font-size:16px">✏️ ${t('ob_mode_log')}</div>
        <div style="font-size:13px;color:#9090b0;margin-top:4px">${t('ob_mode_log_desc')}</div>
      </div>
      <div style="font-size:12px;color:#9090b0;margin-top:12px">${t('ob_change_later')}</div>
    </div>`;
  }
  return`
  <div class="ob-page">
    <button class="btn-arrow" aria-label="${esc(t('back'))}" onclick="obBack()">←</button>
    <div class="ob-title">RAUTALOKI</div>
    <div style="font-size:14px;color:#9090b0;margin-bottom:8px">${t('ob_tagline')}</div>
    <div class="ob-sub">${t('ob_subtitle')}</div>

    <div class="ob-section">
      <div class="ob-label">${t('ob_freq')}</div>
      <div class="ob-options" id="ob-freq">
        <div class="ob-opt" data-val="2" onclick="obSelect('freq',2)"><div class="ob-opt-big">2</div><div class="ob-opt-sm">${t('ob_full_body')}</div></div>
        <div class="ob-opt" data-val="3" onclick="obSelect('freq',3)"><div class="ob-opt-big">3</div><div class="ob-opt-sm">${t('ob_full_body')}</div></div>
        <div class="ob-opt" data-val="4" onclick="obSelect('freq',4)"><div class="ob-opt-big">4</div><div class="ob-opt-sm">${t('ob_upper_lower')}</div></div>
        <div class="ob-opt" data-val="5" onclick="obSelect('freq',5)"><div class="ob-opt-big">5</div><div class="ob-opt-sm">${t('ob_ppl')}</div></div>
      </div>
    </div>

    <div class="ob-section">
      <div class="ob-label">${t('len_title')}</div>
      <div class="ob-options" id="ob-len">
        ${['normal','short'].map(v=>`<div class="ob-opt${obLength()===v?' selected':''}" data-val="${v}" style="text-align:center;font-weight:700" onclick="obSelect('len','${v}')">${t('len_'+v)}</div>`).join('')}
      </div>
      <div style="font-size:12px;color:#9090b0;margin-top:8px;line-height:1.5">${t('len_ob')}</div>
    </div>

    <div class="ob-section">
      <div class="ob-label">${t('ob_iam')}</div>
      <div class="ob-sex" id="ob-sex">
        <div class="ob-opt" data-val="male" onclick="obSelect('sex','male')"><div class="ob-emoji">🧔</div><div style="font-weight:700">${t('ob_male')}</div></div>
        <div class="ob-opt" data-val="female" onclick="obSelect('sex','female')"><div class="ob-emoji">👩</div><div style="font-weight:700">${t('ob_female')}</div></div>
      </div>
    </div>

    <div class="ob-section">
      <div class="ob-label">${t('ob_goal')}</div>
      <div class="ob-options" id="ob-goal">
        <div class="ob-opt" data-val="hypertrophy" onclick="obSelect('goal','hypertrophy')"><div class="ob-opt-big">💪</div><div class="ob-opt-sm">${t('ob_goal_hypertrophy')}</div></div>
        <div class="ob-opt" data-val="strength" onclick="obSelect('goal','strength')"><div class="ob-opt-big">🏋</div><div class="ob-opt-sm">${t('ob_goal_strength')}</div></div>
        <div class="ob-opt" data-val="fat_loss" onclick="obSelect('goal','fat_loss')"><div class="ob-opt-big">🔥</div><div class="ob-opt-sm">${t('ob_goal_fat_loss')}</div></div>
      </div>
    </div>

    <button class="btn-primary ob-start" id="ob-start-btn" onclick="obFinish()" disabled>
      ${t('ob_start')}
    </button>
    <div style="font-size:12px;color:#9090b0;margin-top:12px">${t('ob_change_later')}</div>
  </div>`;
}

const _obState={mode:null,freq:null,sex:null,goal:null,len:null};
// Already chosen: the length needs no tap, and an earlier choice is kept
function obLength(){return _obState.len||(getSettings().shortWorkouts?'short':'normal');}
function resetObState(){Object.assign(_obState,{mode:null,freq:null,sex:null,goal:null,len:null});}
function obBack(){
  resetObState();
  render();
}
function obSelectMode(mode){
  if(mode==='log'){
    saveProfile({...(getProfile()||{}),mode:'log'});
    _obState.mode=null;
    navigate('home');
    return;
  }
  _obState.mode='program';
  render();
}
function obSelect(key,val){
  _obState[key]=val;
  // Update UI
  const containerId='ob-'+key;
  const container=document.getElementById(containerId);
  if(container){
    container.querySelectorAll('.ob-opt').forEach(el=>{
      el.classList.toggle('selected',el.getAttribute('data-val')==String(val));
    });
  }
  // Enable start button if all three selected
  const btn=document.getElementById('ob-start-btn');
  if(btn)btn.disabled=!(_obState.freq&&_obState.sex&&_obState.goal);
}
function obFinish(){
  if(!_obState.freq||!_obState.sex||!_obState.goal)return;
  saveProfile({freq:_obState.freq,sex:_obState.sex,mode:'program'});
  setWupGoal(_obState.goal);
  if(_obState.len)saveSetting('shortWorkouts',_obState.len==='short');
  resetObState();
  reloadBlocks();
  setActiveBlock(0);
  A.blockIdx=0;
  A.previewBlockIdx=0;
  A.activeDayId=getNextDayId();
  navigate("home");
}
// Switch profile mode without touching program/history data (settings).
function switchToLogMode(){
  saveProfile({...(getProfile()||{}),mode:'log'});
  navigate('home');
}
function switchToProgramMode(){
  const p=getProfile()||{};
  if(p.freq&&p.sex){
    saveProfile({...p,mode:'program'});
    if(!BLOCKS.length)reloadBlocks();
    navigate('home');
  }else{
    resetObState();
    _obState.mode='program';
    navigate('onboarding');
  }
}
function resetProfile(){
  confirmWithBackup(t('confirm_reset_profile'),doResetProfile);
}
function doResetProfile(){
  localStorage.removeItem("il_profile");
  localStorage.removeItem(SK.blockIdx);
  localStorage.removeItem(SK.blockStart);
  ls.set(SK.nextDay,"A");
  BLOCKS=[];
  resetObState();
  navigate("onboarding");
}

function setProgressionPct(pct){
  const v=parseFloat(pct);
  if(!isNaN(v)&&v>=0.5&&v<=20){saveSetting('progressionPct',v);render();}
}
function setRestTimer(sec){
  saveSetting('restSeconds',sec);
  render();
}
function toggleRestTimer(on,rerender=true){
  if(on){
    const s=getSettings();
    const prev=s._lastRestSeconds||90;
    saveSetting('restSeconds',prev);
  }else{
    const s=getSettings();
    if(s.restSeconds>0)saveSetting('_lastRestSeconds',s.restSeconds);
    saveSetting('restSeconds',0);
  }
  if(rerender)render();
}

// Workout-header quick toggle — same setting as in Settings, usable mid-session
function restToggleBtnHTML(){
  const on=getRestDuration()>0;
  return`<button id="rest-toggle" style="background:none;border:1px solid ${on?'#d4a84666':'#1c1c2e'};color:${on?'#d4a846':'#55556a'};width:48px;height:48px;border-radius:12px;display:flex;align-items:center;justify-content:center;position:relative"
    aria-label="${esc(on?t('rest_toggle_off'):t('rest_toggle_on'))}" aria-pressed="${on}" onclick="toggleRestInWorkout()">${icon('timer',20)}${on?'':'<span style="position:absolute;width:26px;height:2px;background:currentColor;transform:rotate(-45deg);border-radius:1px"></span>'}</button>`;
}
function toggleRestInWorkout(){
  const on=getRestDuration()>0;
  toggleRestTimer(!on,false);
  if(on)skipRest();
  const btn=document.getElementById('rest-toggle');
  if(btn)btn.outerHTML=restToggleBtnHTML();
  showToast(on?t('rest_toggled_off'):`${t('rest_toggled_on')} ${fmtTime(getRestDuration())}`);
}
let _toastTimer=null;
function showToast(msg,ms=1800){
  let el=document.getElementById('toast');
  if(!el){el=document.createElement('div');el.id='toast';el.className='toast';el.setAttribute('role','status');document.body.appendChild(el);}
  el.textContent=msg;
  el.classList.add('visible');
  clearTimeout(_toastTimer);
  _toastTimer=setTimeout(()=>el.classList.remove('visible'),ms);
}
// Saving failed: say so and offer a backup, which also includes unsaved data
function showStorageError(){
  if(document.getElementById('storage-modal'))return;
  const modal=document.createElement('div');
  modal.className='modal-overlay';
  modal.id='storage-modal';
  modal.innerHTML=`
    <div class="modal-sheet" style="padding:24px 22px 36px">
      <div style="font-size:18px;font-weight:700;margin-bottom:8px">${t('storage_error_title')}</div>
      <div style="font-size:14px;color:#9090b0;line-height:1.5;margin-bottom:18px">${t('storage_error_desc')}</div>
      <button class="btn-primary" style="margin-bottom:10px" onclick="exportJSON()">${t('backup_export')}</button>
      <button class="btn-ghost" onclick="document.getElementById('storage-modal').remove()">${t('storage_error_close')}</button>
    </div>`;
  document.body.appendChild(modal);
}

async function deleteSession(idx){
  if(!await ask(t('history_delete_confirm'),{ok:t('ask_delete'),danger:true}))return;
  const[old]=A.history.splice(idx,1);
  ls.set(SK.history,A.history);
  resyncWeights(old);
  resyncNextDay(old);
  A.activeDayId=getNextDayId();
  syncReminders();
  A._openSessions.clear();
  A._openHistEx.clear();
  render();
}
function exportCSV(){
  const rows=[['Date','Day','Block','Exercise','Set','Reps','Weight(kg)','Duration(min)','Partial','Notes','Target','Planned','Deload','Uncounted']];
  A.history.forEach(s=>{
    (s.exercises||[]).forEach(ex=>{
      (ex.sets||[]).forEach((st,si)=>{
        rows.push([s.date,s.dayLabel||s.dayId,s.blockId||'',ex.name||ex.libId,si+1,st.reps,st.weight,s.duration,s.partial?'yes':'',si===0?s.notes||'':'',ex.target||'',ex.planned||'',s.deload?'yes':'',s.uncounted?'yes':'']);
      });
    });
  });
  const csv=rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  return Platform.saveFile(`rautaloki_${localDateKey(new Date())}.csv`,csv,'text/csv');
}
function importCSV(){
  const input=document.createElement('input');
  input.type='file';input.accept=Platform.native?'*/*':'.csv';
  input.onchange=e=>{
    const file=e.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=ev=>{
      try{
        const rows=parseCSV(ev.target.result);
        if(rows.length<2||rows[0][0]!=='Date')throw 0;
        const sessions={};
        for(let i=1;i<rows.length;i++){
          const [date,day,block,exName,setNum,reps,weight,duration,partial,notes,target,planned,deload,uncounted]=rows[i];
          if(!date||!exName)continue;
          const key=date+'|'+day+'|'+block;
          if(!sessions[key])sessions[key]={id:Date.now()+i,date,dayId:day,dayLabel:day,blockId:/^\d+$/.test(block)?Number(block):block==='log'?'log':'free',blockLabel:block,
            duration:parseInt(duration)||0,partial:partial==='yes',notes:notes||'',
            ...(deload==='yes'?{deload:true}:{}),...(uncounted==='yes'?{uncounted:true}:{}),exercises:{}};
          if(!sessions[key].exercises[exName])sessions[key].exercises[exName]={...linkExercise(exName,LIBRARY),
            ...(parseInt(target)?{target:parseInt(target)}:{}),...(parseInt(planned)?{planned:parseInt(planned)}:{}),sets:[]};
          sessions[key].exercises[exName].sets.push({reps:reps||'',weight:weight||'',done:true});
        }
        // Skip sessions already in history (e.g. the same file imported twice)
        const existing=new Set(A.history.map(sessionImportKey));
        const imported=Object.values(sessions).map(s=>cleanValue({...s,exercises:Object.values(s.exercises)}))
          .filter(s=>!existing.has(sessionImportKey(s)));
        const merged=[...A.history,...imported].sort((a,b)=>(Date.parse(a.date)||0)-(Date.parse(b.date)||0));
        if(!ls.set(SK.history,merged)){showStorageError();return;}
        A.history=merged;
        const skipped=Object.keys(sessions).length-imported.length;
        alert(`${t('settings_import_done')} ${imported.length} ${t('settings_import_sessions')}`+(skipped?` (${skipped} ${t('settings_import_dupes')})`:''));
        render();
      }catch(err){alert(t('settings_import_error'));}
    };
    reader.readAsText(file);
  };
  input.click();
}
// Full JSON backup: every il_* key as raw localStorage strings.
function exportJSON(){
  const storage={};
  const keys=[...new Set([...Object.values(SK),'il_profile','il_settings'])];
  keys.forEach(k=>{const v=localStorage.getItem(k);if(v!==null)storage[k]=v;});
  // From memory: if a save has failed, the backup still has the newest data
  storage[SK.history]=JSON.stringify(A.history);
  if(A.sessionStart&&A.view==='workout')storage[SK.activeSession]=JSON.stringify(activeSessionData());
  const json=JSON.stringify({app:'rautaloki',version:1,exportedAt:new Date().toISOString(),storage},null,2);
  return Platform.saveFile(`rautaloki_backup_${localDateKey(new Date())}.json`,json,'application/json');
}
function importJSON(){
  const input=document.createElement('input');
  input.type='file';input.accept=Platform.native?'*/*':'.json,application/json';
  input.onchange=e=>{
    const file=e.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=async ev=>{
      try{
        const data=JSON.parse(ev.target.result);
        if(!data||data.app!=='rautaloki'||!data.storage||typeof data.storage!=='object')throw 0;
        const clean=sanitizeStorage(data.storage);
        if(!await ask(t('backup_confirm'),{ok:t('ask_replace'),danger:true}))return;
        // The backup replaces everything; if it doesn't fit, put the old data back
        const before={...localStorage};
        const wipe=()=>Object.keys(localStorage).filter(k=>k.startsWith('il_')).forEach(k=>localStorage.removeItem(k));
        try{
          wipe();
          Object.entries(clean).forEach(([k,v])=>localStorage.setItem(k,v));
        }catch{
          wipe();
          Object.entries(before).forEach(([k,v])=>localStorage.setItem(k,v));
          showStorageError();
          return;
        }
        Platform.writeMirror(storageSnapshot()).then(()=>location.reload());
      }catch(err){alert(t('backup_error'));}
    };
    reader.readAsText(file);
  };
  input.click();
}

function clearAllData(){
  confirmWithBackup(t('confirm_clear_1'),async()=>{if(await ask(t('confirm_clear_2'),{ok:t('ask_delete'),danger:true}))doClearAllData();},true);
}
// Yes/no question in the app's own language and look. Resolves true or false.
function ask(message,{ok,cancel=t('backup_cancel'),danger=false}){
  return new Promise(resolve=>{
    const modal=document.createElement('div');
    modal.className='modal-overlay ask-modal';
    modal.setAttribute('role','alertdialog');
    modal.setAttribute('aria-modal','true');
    modal.innerHTML=`
    <div class="modal-sheet" style="padding:24px 22px 36px">
      <div style="font-size:15px;color:#f2f0ea;line-height:1.5;margin-bottom:18px">${esc(message)}</div>
      <button class="btn-primary ask-ok" style="margin-bottom:10px${danger?';background:#ff4455':''}">${ok}</button>
      <button class="btn-ghost ask-cancel">${cancel}</button>
    </div>`;
    const close=answer=>{modal.remove();resolve(answer);};
    modal.dismiss=()=>close(false);
    modal.onclick=e=>{if(e.target===modal)close(false);};
    modal.querySelector('.ask-ok').onclick=()=>close(true);
    modal.querySelector('.ask-cancel').onclick=()=>close(false);
    document.body.appendChild(modal);
    modal.querySelector('.ask-cancel').focus();
  });
}
// Confirmation sheet that offers a JSON backup download before a
// destructive action. Proceeding stays a separate, explicit tap.
function confirmWithBackup(message,onProceed,danger=false){
  closeBackupConfirm();
  const modal=document.createElement('div');
  modal.className='modal-overlay';
  modal.id='backup-confirm-modal';
  modal.innerHTML=`
    <div class="modal-sheet" style="padding:24px 22px 36px">
      <div style="font-size:14px;color:#f2f0ea;line-height:1.5;margin-bottom:14px">${esc(message)}</div>
      <div style="font-size:12px;color:#9090b0;line-height:1.5;margin-bottom:12px">${t('backup_offer')}</div>
      <button class="btn-ghost" style="margin-bottom:16px;color:#d4a846;border-color:#d4a846" id="backup-export">${t('backup_export')}</button>
      <button class="btn-primary" id="backup-proceed" style="margin-bottom:10px${danger?';background:#ff4455':''}">${t('backup_proceed')}</button>
      <button class="btn-ghost" onclick="closeBackupConfirm()">${t('backup_cancel')}</button>
    </div>`;
  document.body.appendChild(modal);
  const exp=modal.querySelector('#backup-export');
  exp.onclick=async()=>{if(await exportJSON())exp.textContent='✓ '+t('backup_saved');};
  modal.querySelector('#backup-proceed').onclick=()=>{closeBackupConfirm();onProceed();};
}
function closeBackupConfirm(){
  const m=document.getElementById('backup-confirm-modal');
  if(m)m.remove();
}
function doClearAllData(){
  [...Object.values(SK),"il_settings","il_profile"].forEach(k=>localStorage.removeItem(k));
  clearTimeout(_mirrorTimer);
  Platform.clearMirror();
  A.history=[];
  BLOCKS=[];
  loadCustomExercises();
  syncReminders();
  resetObState();
  navigate("onboarding");
}

function navHTML(active){
  const items=[
    {id:"home",icon:"home",labelKey:"nav_home"},
    {id:"history",icon:"list",labelKey:"nav_log"},
    {id:"program",icon:"calendar",labelKey:"nav_program"},
    {id:"settings",icon:"sliders",labelKey:"nav_settings"},
  ].filter(it=>it.id!=='program'||getMode()!=='log');
  return`<nav class="nav">${items.map(it=>`
    <button class="nav-btn${active===it.id?' active':''}" ${active===it.id?'aria-current="page" ':''}onclick="navigate('${it.id}')">
      ${icon(it.icon,20)}<span>${t(it.labelKey)}</span>
    </button>`).join('')}</nav>`;
}

// ═══════════════════════════════════════════════════════════════════
// NAVIGATION & RENDER
// ═══════════════════════════════════════════════════════════════════
function navigate(view){
  if(LOCK_VIEWS.includes(A.view)&&!LOCK_VIEWS.includes(view))Platform.showOverLock(false);
  A.view=view;
  A._hmSel=null;A._hmBack=0;A.histShown=HIST_FIRST;A.exFilter='';A.sheet=null;
  render();
  window.scrollTo(0,0);
}

// Phone's back button/gesture: close what's on top, then go home, then leave
function handleBack(){
  const modal=[...document.querySelectorAll('.modal-overlay')].pop();
  if(modal){if(modal.dismiss)modal.dismiss();else modal.remove();A.swapTarget=null;return;}
  if(A._hmSel){closeHmTip();return;}
  if(A.view==='workout')cancelWorkout();
  else if(A.view==='complete')saveNotesAndGoHome();
  else if(A.view==='freeComplete'){A.isFreeWorkout=false;navigate('home');}
  else if(A.view==='editSession')closeEditSession();
  else if(A.view==='exercise')closeExercise();
  else if(A.view==='onboarding'&&_obState.mode)obBack();
  else if(A.view==='home'||!getProfile())Platform.minimize();
  else navigate('home');
}

function setPreviewBlock(idx){
  A.previewBlockIdx=idx;
  render();
}

async function cancelWorkout(){
  const done=doneSets();
  if(done>0){
    quitWithoutCompleting();
  }else{
    if(!await ask(t('workout_cancel'),{ok:t('ask_quit'),cancel:t('ask_keep_going')}))return;
    clearActiveSession();
    releaseWakeLock();
    stopElapsed();
    clearRest();
    A.restTimer=null;
    A.sessionStart=null;
    A.isFreeWorkout=false;
    A.isLogWorkout=false;
    A.activeDayId=getNextDayId(); // only opened, not done: the suggestion stays
    navigate("home");
  }
}

// Home-screen greeting: rotates daily (same phrase all day, see
// dailyPhraseIndex in logic.js) so the app feels a little different
// each time without being distracting mid-session.
const HOME_PHRASES={
  en:[
    "Ready to train?","Time to sweat?","The iron is waiting.","Show what you've got.",
    "Time to grow stronger.","New PR today?","Your muscles need work.","No excuses today.",
    "You vs. yesterday's you.","Give it everything.","The gym is calling.","Every set moves you forward.",
    "Let's train smart.","Ready to lift?","Today's your day.","Victory starts here.",
    "Let's go hard.","Beat yesterday's effort.","Sweat doesn't lie.","Hard work pays off.",
    "Beat the fatigue.","Time to crush goals.","Your body will thank you.","No shortcuts to strong.",
    "Strength only comes from work.","Beat yourself today.","Invest in yourself.","Take on the challenge.",
    "Your fitness grows here.","Work today for tomorrow.","Iron doesn't lie.","Earn your next rest.",
    "Go get that PR.","Challenge yourself.","One set at a time.","Give it your all.",
    "Build a stronger you.","Focus up, let's go.","Hard training, hard results.","A step toward your goal.",
    "Let's put in the work.","Time to show character.","No complaints, just results.","Training starts with attitude.",
    "Push through.","Let's go hard today.","Is today the day?","Training is an investment in you.",
    "Do it for yourself.","Time to earn the sweat.",
  ],
  fi:[
    "Valmis treeniin?","Aika hikoilla?","Rauta odottaa.","Näytä mihin pystyt.",
    "Aika kasvaa vahvemmaksi.","Uusi ennätys tänään?","Lihakset kaipaavat töitä.","Ei tekosyitä tänään.",
    "Sinä vs. eilinen sinä.","Anna kaikkesi.","Kuntosali kutsuu.","Jokainen sarja vie eteenpäin.",
    "Treenataan fiksusti.","Valmiina nostamaan?","Tänään on sun päivä.","Voitto alkaa täältä.",
    "Mennään kovaa.","Ylitä eilinen suoritus.","Hikipisarat kertovat totuuden.","Kova työ kannattaa.",
    "Voita väsymys.","Aika murskata tavoitteet.","Kroppa kiittää myöhemmin.","Ei oikoteitä huippukuntoon.",
    "Voima kasvaa vain töillä.","Voita itsesi tänään.","Satsaa itseesi.","Ota haaste vastaan.",
    "Kuntosi kasvaa täällä.","Tee töitä huomista varten.","Rauta ei valehtele.","Ansaitse seuraava lepo.",
    "Hae se ennätys.","Haasta itsesi.","Yksi sarja kerrallaan.","Anna palaa.",
    "Rakenna vahvempi versio itsestäsi.","Fokus päälle, mennään.","Kova treeni, kova tulos.","Askel kohti tavoitetta.",
    "Tehdään lujaa työtä.","Aika näyttää luonnetta.","Ei valituksia, vain tuloksia.","Treeni alkaa asenteesta.",
    "Paina päälle.","Mennään lujaa tänään.","Onko tänään se päivä?","Treeni on sijoitus itseesi.",
    "Tee se itsesi vuoksi.","Aika ansaita hikeä.",
  ]
};
function homeGreeting(){
  const list=HOME_PHRASES[getLang()]||HOME_PHRASES.en;
  return list[dailyPhraseIndex(new Date(),list.length)];
}
const _quitLines={
  en:[
    "Are you sure? The weights won't lift themselves.",
    "Quitting? Your muscles just filed a complaint.",
    "Leaving already? Even the dumbbells are disappointed.",
    "Really? You were doing so well\u2026",
    "Your future self just shed a single tear.",
    "The iron remembers. It always remembers.",
  ],
  fi:[
    "Oletko varma? Painot eivät nosta itseään.",
    "Lopetat? Lihaksesi jättivät juuri valituksen.",
    "Lähdetkö jo? Käsipainotkin ovat pettyneitä.",
    "Oikeasti? Meni niin hyvin\u2026",
    "Tuleva sinäsi vuodatti juuri kyyneleen.",
    "Rauta muistaa. Se muistaa aina.",
  ]
};
function quitWithoutCompleting(){
  const lines=_quitLines[getLang()]||_quitLines.en;
  const line=lines[Math.floor(Math.random()*lines.length)];
  const modal=document.createElement('div');
  modal.className='modal-overlay';
  modal.id='quit-modal';
  modal.innerHTML=`
    <div class="modal-sheet" style="padding:28px 24px 36px;text-align:center">
      <div style="font-size:48px;margin-bottom:12px">🏳️</div>
      <div style="font-family:'Barlow Condensed',sans-serif;font-size:24px;font-weight:900;color:#f2f0ea;margin-bottom:8px">${t('quit_title')}</div>
      <div style="font-size:14px;color:#9090b0;margin-bottom:24px;line-height:1.5">${esc(line)}</div>
      <div style="font-size:12px;color:#9090b0;margin-bottom:${isProgramSession()?'14':'20'}px">${t('quit_save_info')}</div>
      ${isProgramSession()?`<label style="display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;background:#10101a;border:1px solid #1c1c2e;border-radius:12px;padding:12px 14px;margin-bottom:20px;cursor:pointer">
        <div>
          <div style="font-size:14px;font-weight:700;color:#f2f0ea">${t('quit_count_block')}</div>
          <div style="font-size:12px;color:#9090b0;margin-top:2px">${t('quit_count_block_desc')}</div>
        </div>
        <span class="toggle"><input type="checkbox" id="quit-count-cb" checked><span class="slider"></span></span>
      </label>`:''}
      <button class="btn-primary" style="background:#ff4455;margin-bottom:10px" onclick="confirmQuit()">${t('quit_confirm')}</button>
      <button class="btn-ghost" onclick="closeQuit()">${t('quit_keep')}</button>
    </div>`;
  document.body.appendChild(modal);
}
function closeQuit(){
  const m=document.getElementById('quit-modal');
  if(m)m.remove();
}
function isProgramSession(){return!A.isFreeWorkout&&!A.isLogWorkout;}
function confirmQuit(){
  const cb=document.getElementById('quit-count-cb');
  const countIt=!!(cb&&cb.checked);
  closeQuit();
  if(!saveUnfinished(countIt)){showStorageError();return;}
  clearActiveSession();
  releaseWakeLock();
  stopElapsed();
  clearRest();
  A.restTimer=null;
  A.sessionStart=null;
  A.isFreeWorkout=false;
  A.isLogWorkout=false;
  A.activeDayId=getNextDayId(); // not counted: the suggestion stays
  navigate("home");
}

function freeListHTML(){
  const q=A.freeSearch||'';
  const list=Object.entries(LIBRARY).filter(([m])=>A.freeFilter==='All'||m===A.freeFilter)
    .flatMap(([muscle,exs])=>exs.map(e=>({...e,muscle})))
    .filter(e=>matchesSearch(q,t(e.id),e.name,t('muscle_'+e.muscle)));
  return`${list.map(e=>{
    const sel=A.freeExerciseIds.includes(e.id);
    return`<div class="card pick${sel?' picked':''}" role="button" tabindex="0" aria-pressed="${sel}" onclick="toggleFreeExercise('${e.id}')">
      <div>
        <div style="font-weight:600;font-size:14px">${esc(t(e.id))}</div>
        <div style="font-size:12px;color:#9090b0">${e.sets} × ${e.repRange[0]}–${e.repRange[1]} · ${esc(t('muscle_'+e.muscle))}</div>
      </div>
      <span aria-hidden="true" style="font-size:${sel?18:22}px;color:${sel?'#4caf50':'#d4a846'}">${sel?'✓':'＋'}</span>
    </div>`;
  }).join('')}
    ${list.length?'':`<div class="set-desc" style="text-align:center;padding:18px 0">${t('search_none')}</div>`}
    <button class="btn-ghost" style="margin:4px 0 16px;color:#d4a846;border-color:#d4a84644" onclick="createFromSearch()">＋ ${t('cex_new')}</button>`;
}
function viewFreeBuilder(){
  const muscles=["All",...Object.keys(LIBRARY)];
  const pillsHTML=muscles.map(m=>`<button class="free-pill${A.freeFilter===m?' active':''}" onclick="setFreeFilter('${m}')">${m==='All'?t('free_all'):t('muscle_'+m)}</button>`).join('');
  const selectedHTML=A.freeExerciseIds.length>0?`
    <div style="background:#1a1a2e;border-radius:10px;padding:12px;margin-bottom:14px;border:1px solid #333;">
      <div style="color:#d4a846;font-size:12px;font-weight:700;margin-bottom:8px">${t('free_selected')} (${A.freeExerciseIds.length})</div>
      ${A.freeExerciseIds.map((id,i)=>{const b=_libFind(id);return`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span style="font-size:13px">${i+1}. ${esc(b?t(b.id):id)}</span><button class="icon-btn" aria-label="${esc(t('history_delete')+' '+(b?t(b.id):id))}" onclick="toggleFreeExercise('${id}')">✕</button></div>`;}).join('')}
    </div>`:'';
  return`
  <div class="hdr">
    <div style="display:flex;align-items:center;gap:10px">
      <button class="btn-arrow" aria-label="${esc(t('back'))}" onclick="navigate('home')">←</button>
      <div class="logo" style="font-size:16px">${t('free_build_title')}</div>
    </div>
  </div>
  <div class="page">
    <input class="txt-inp" type="search" autocomplete="off" aria-label="${esc(t('search_ex'))}" placeholder="${esc(t('search_ex'))}" value="${esc(A.freeSearch||'')}" oninput="setFreeSearch(this.value)">
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:14px 0">${pillsHTML}</div>
    <div id="free-list">${freeListHTML()}</div>
    ${selectedHTML}
  </div>
  <div class="sticky-action">
    <button class="btn-primary" ${A.freeExerciseIds.length===0?'disabled':''} onclick="startFreeWorkout(A.freeExerciseIds)">${t('free_start_btn')} (${A.freeExerciseIds.length})</button>
  </div>`;
}

function viewFreeComplete(){
  if(!A.completedSession)return viewHome();
  return`
  <div class="hdr"><div class="logo">RAUTALOKI</div></div>
  <div class="page">
    <div style="text-align:center;margin-bottom:24px">
      <div style="font-size:64px">🏋</div>
      <div style="font-family:'Barlow Condensed',sans-serif;font-size:40px;font-weight:900;color:#d4a846;margin-top:8px">${t('free_complete_title')}</div>
    </div>
    <div class="scard" style="margin-bottom:12px">
      <div style="font-size:14px;font-weight:700;margin-bottom:12px">${t('free_save_as_template')}</div>
      <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:10px">
        <input type="checkbox" id="free-save-cb" style="width:18px;height:18px" onchange="document.getElementById('free-name-row').style.display=this.checked?'block':'none'">
        <span style="font-size:14px">${t('free_save_yes')}</span>
      </label>
      <div id="free-name-row" style="display:none">
        <input id="free-name-inp" type="text" style="width:100%;box-sizing:border-box;background:#0a0a18;border:1px solid #333;border-radius:8px;color:#f2f0ea;padding:10px;font-size:14px;font-family:inherit" placeholder="${t('free_name_placeholder')}" value="">
      </div>
    </div>
    <div class="scard" style="margin-bottom:20px">
      <div style="font-size:14px;font-weight:700;margin-bottom:12px">${t('free_count_progress')}</div>
      <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
        <input type="checkbox" id="free-count-cb" style="width:18px;height:18px">
        <span style="font-size:14px">${t('free_count_yes')}</span>
      </label>
    </div>
    <button class="btn-primary" onclick="confirmFreeWorkout()">${t('free_continue')}</button>
  </div>`;
}
function confirmFreeWorkout(){
  const saveCb=document.getElementById('free-save-cb');
  const nameInp=document.getElementById('free-name-inp');
  const countCb=document.getElementById('free-count-cb');
  const wantsCount=!!(countCb&&countCb.checked&&BLOCKS.length);
  const s=A.completedSession;
  // Already in history as a free workout — add program credit if asked
  if(s&&wantsCount){
    const block=BLOCKS[A.blockIdx];
    const credited={...s,blockId:block.id,blockLabel:block.label};
    const next=A.history.map(h=>h.id===s.id?credited:h);
    if(!ls.set(SK.history,next)){showStorageError();return;}
    A.history=next;
    A.completedSession=credited;
  }
  if(saveCb&&saveCb.checked&&s){
    const name=(nameInp&&nameInp.value.trim())||t('free_workout_label');
    saveCustomWorkout(name,s.exercises.map(e=>e.libId).filter(Boolean));
  }
  if(wantsCount)advanceProgram();
  A.isFreeWorkout=false;
  navigate("complete");
}
function render(){
  const app=document.getElementById('app');
  if(!app)return;
  // Show onboarding if no profile
  if(!getProfile()&&A.view!=='onboarding'){A.view='onboarding';}
  let html='';
  if(A.view==='onboarding')html=viewOnboarding();
  else if(A.view==='home')html=viewHome();
  else if(A.view==='workout')html=viewWorkout();
  else if(A.view==='complete')html=viewComplete();
  else if(A.view==='history')html=viewHistory();
  else if(A.view==='exercise')html=viewExercise();
  else if(A.view==='program')html=viewProgram();
  else if(A.view==='settings')html=viewSettings();
  else if(A.view==='freeBuilder')html=viewFreeBuilder();
  else if(A.view==='editSession')html=viewEditSession();
  else if(A.view==='freeComplete')html=viewFreeComplete();
  // Keep a screen reader's place when the same control is drawn again
  const act=document.activeElement,focusKey=act&&app.contains(act)?act.getAttribute('onclick'):null;
  app.innerHTML=html;
  if(focusKey){
    const again=[...app.querySelectorAll('[onclick]')].find(e=>e.getAttribute('onclick')===focusKey);
    if(again)again.focus({preventScroll:true});
  }
  if(A.view==='history')restoreHmScroll();
  renderLive();
  // After render, bind kg inputs (oninput in HTML attr can't pass complex args)
  if(A.view==='workout'){
    A.sessionExercises.forEach(ex=>{
      (A.sessionSets[ex.id]||[]).forEach((_,idx)=>{
        const el=document.getElementById(`kg-inp-${ex.id}-${idx}`);
        if(el){
          const exId=ex.id;
          const i=idx;
          el.oninput=function(){updateKg(exId,i,this.value);};
        }
      });
    });
    // Re-attach rest bar state
    refreshRestBar();
  }
}

// ═══════════════════════════════════════════════════════════════════
// BOOT
// ═══════════════════════════════════════════════════════════════════
document.documentElement.lang=getLang();
// Earlier CSV imports stored the exercise name as its id — reconnect those once
const _unlinked=e=>e.libId&&!/^lib_c_/.test(e.libId)&&!_libFind(e.libId);
if(A.history.some(s=>(s.exercises||[]).some(_unlinked))){
  const fixed=A.history.map(s=>({...s,exercises:(s.exercises||[]).map(e=>{
    if(!_unlinked(e))return e;
    const{libId:_drop,...rest}=e;
    return{...rest,...linkExercise(e.name||e.libId,LIBRARY)};
  })}));
  if(ls.set(SK.history,fixed))A.history=fixed;
}
restoreSession(); // resume an in-progress workout if the app was killed mid-session
render();
Platform.onBack(handleBack);
checkMirror();
syncReminders();
if(!Platform.native&&'serviceWorker'in navigator){navigator.serviceWorker.register('sw.js');}
