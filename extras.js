// ═══════════════════════════════════════════════════════════════════
// EXTRAS — units, own exercises, exercise notes, warm-ups, reminders,
// editing past workouts, accessibility. Uses the state and helpers in app.js.
// ═══════════════════════════════════════════════════════════════════

// ── Units: stored in kg, shown in the chosen unit ──
function getUnit(){return getSettings().unit==='lb'?'lb':'kg';}
function setUnit(u){
  saveSetting('unit',u);
  _plateBar=PLATE_BARS[u][0];
  render();
}
function W(kg){return weightText(kg,getUnit());}
// Text that names the unit
function tu(key){const s=t(key);return getUnit()==='lb'?s.replace(/\bkg\b/g,'lb'):s;}
const PLATE_BARS={kg:[20,15,10],lb:[45,35,25]};
const PLATE_SIZES={kg:undefined,lb:[45,35,25,10,5,2.5]};
// Usual gym plate colours: [plate, text on it]
const PLATE_COLORS={
  kg:{25:['#c8323c','#fff'],20:['#2f62c9','#fff'],15:['#e3b32c','#14120a'],10:['#2f9150','#fff'],5:['#e8e6e0','#14120a'],2.5:['#77778c','#fff'],1.25:['#a9a9ba','#14120a']},
  lb:{45:['#2f62c9','#fff'],35:['#e3b32c','#14120a'],25:['#2f9150','#fff'],10:['#e8e6e0','#14120a'],5:['#77778c','#fff'],2.5:['#a9a9ba','#14120a']}
};

// ── Exercise names and tips ──
function exTitle(ex){
  const s=ex.libId?t(ex.libId):'';
  return s&&s!==ex.libId?s:ex.name||ex.libId||'';
}
function cueOf(libId){const k='cue_'+libId,s=t(k);return s===k?'':s;}

// ── Small bottom sheet ──
function openSheet(id,title,bodyHTML){
  closeSheet(id);
  const modal=document.createElement('div');
  modal.className='modal-overlay';
  modal.id=id;
  modal.setAttribute('role','dialog');
  modal.setAttribute('aria-modal','true');
  modal.setAttribute('aria-label',title);
  modal.innerHTML=`
    <div class="modal-sheet">
      <div class="modal-hdr">
        <div class="sheet-title">${esc(title)}</div>
        <button class="btn-back btn-close" aria-label="${esc(t('close'))}" onclick="closeSheet('${id}')">✕</button>
      </div>
      <div class="modal-body">${bodyHTML}</div>
    </div>`;
  document.body.appendChild(modal);
  return modal;
}
function closeSheet(id){if(id==='live-sheet')return closeLive();const m=document.getElementById(id);if(m)m.remove();}

// ── Movement animation: loops silently, a tap pauses it ──
function openDemo(libId){
  const d=ANIMATIONS[libId],ex=_libFind(libId);
  if(!d||!ex)return;
  const names=list=>esc(list.map(m=>t('mus_'+m)).join(', '));
  const still=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cue=cueOf(libId),yt=YOUTUBE[libId];
  openSheet('demo-modal',exTitle({libId,name:ex.name}),`
    <video class="demo-video" src="animations/${libId}.webm" ${still?'controls':'autoplay'} loop muted playsinline
      aria-label="${esc(t('demo_aria'))}" onerror="this.remove()" onclick="this.paused?this.play().catch(()=>{}):this.pause()"></video>
    <div class="demo-mus"><span class="demo-dot"></span><span>${t('demo_main')}: <b>${names(d.main)}</b></span></div>
    ${d.also.length?`<div class="demo-mus"><span class="demo-dot also"></span><span>${t('demo_also')}: ${names(d.also)}</span></div>`:''}
    ${cue?`<div class="cue-box" style="margin-top:12px">💡 ${esc(cue)}</div>`:''}
    ${yt?`<a class="demo-yt" href="${yt}" target="_blank" rel="noopener noreferrer">${icon('play',14)} ${t('demo_video')}</a>`:''}`);
}

// ═══════════════════════════════════════════════════════════════════
// OWN EXERCISES — joined to LIBRARY, so they work wherever library ones do
// ═══════════════════════════════════════════════════════════════════
function isDumbbell(ex){return!!(_libFind(ex.libId||ex.id)||{}).dumbbell;}
function getCustomExercises(){
  const list=ls.get(SK.customEx);
  return(Array.isArray(list)?list:[]).filter(e=>e&&/^lib_c_\w+$/.test(e.id)&&e.name&&Object.hasOwn(LIBRARY,e.muscle)
    &&Number(e.sets)>=1&&Array.isArray(e.repRange)&&Number(e.repRange[0])>=1&&Number(e.repRange[1])>=Number(e.repRange[0]));
}
// Deleted ones keep their name for history but leave the library.
function loadCustomExercises(){
  Object.values(LIBRARY).forEach(list=>{
    for(let i=list.length-1;i>=0;i--)if(list[i].custom)list.splice(i,1);
  });
  getCustomExercises().forEach(e=>{
    T.en[e.id]=T.fi[e.id]=String(e.name);
    T.en['cue_'+e.id]=T.fi['cue_'+e.id]=String(e.cues||'');
    YOUTUBE[e.id]=YTS(e.name+' exercise');
    if(!e.deleted)LIBRARY[e.muscle].push({id:e.id,name:String(e.name),sets:Number(e.sets),repRange:e.repRange.map(Number),cues:String(e.cues||''),dumbbell:e.dumbbell===true,custom:true});
  });
}
let _exFormDone=null;
function openExerciseForm({id=null,muscle=null,name='',onSave=null}={}){
  const cur=id&&getCustomExercises().find(e=>e.id===id);
  const v=cur||{name,muscle:muscle||'Chest',sets:3,repRange:[8,12],cues:''};
  _exFormDone=onSave;
  openSheet('ex-form',t(cur?'cex_edit':'cex_new'),`
    <label class="field"><span>${t('cex_name')}</span><input id="cex-name" class="txt-inp" type="text" maxlength="60" autocomplete="off" value="${esc(v.name)}"></label>
    <label class="field"><span>${t('cex_muscle')}</span><select id="cex-muscle" class="txt-inp">${Object.keys(LIBRARY).map(m=>`<option value="${m}"${m===v.muscle?' selected':''}>${esc(t('muscle_'+m))}</option>`).join('')}</select></label>
    <div style="display:flex;gap:10px">
      <label class="field" style="flex:1"><span>${t('cex_sets')}</span><input id="cex-sets" class="txt-inp" type="text" inputmode="numeric" value="${esc(v.sets)}"></label>
      <label class="field" style="flex:1"><span>${t('cex_lo')}</span><input id="cex-lo" class="txt-inp" type="text" inputmode="numeric" value="${esc(v.repRange[0])}"></label>
      <label class="field" style="flex:1"><span>${t('cex_hi')}</span><input id="cex-hi" class="txt-inp" type="text" inputmode="numeric" value="${esc(v.repRange[1])}"></label>
    </div>
    <label class="field"><span>${t('cex_cue')}</span><input id="cex-cue" class="txt-inp" type="text" maxlength="120" autocomplete="off" value="${esc(v.cues||'')}"></label>
    <label class="field check"><input id="cex-dumbbell" type="checkbox"${v.dumbbell?' checked':''}><span>${t('cex_dumbbell')}</span></label>
    <button class="btn-primary" onclick="saveExerciseForm(${cur?`'${cur.id}'`:'null'})">${t('save')}</button>`);
  if(!v.name)document.getElementById('cex-name').focus();
}
function saveExerciseForm(id){
  const val=k=>document.getElementById('cex-'+k).value.trim();
  const int=(k,max)=>{const s=val(k);return/^\d+$/.test(s)&&+s>=1&&+s<=max?+s:null;};
  const name=val('name'),muscle=val('muscle'),sets=int('sets',10),lo=int('lo',50),hi=int('hi',50);
  if(!name){showToast(t('cex_need_name'),3000);return;}
  if(!sets||!lo||!hi||hi<lo){showToast(t('cex_bad_numbers'),3500);return;}
  const taken=Object.values(LIBRARY).flat().some(e=>e.id!==id&&[e.name,T.en[e.id],T.fi[e.id]].some(n=>n&&foldText(n)===foldText(name)));
  if(taken){showToast(t('cex_exists'),3500);return;}
  const ex={id:id||'lib_c_'+Date.now().toString(36),name,muscle,sets,repRange:[lo,hi],cues:val('cue'),dumbbell:document.getElementById('cex-dumbbell').checked};
  const all=ls.get(SK.customEx)||[];
  if(!ls.set(SK.customEx,id?all.map(e=>e.id===id?ex:e):[...all,ex]))return;
  loadCustomExercises();
  closeSheet('ex-form');
  const done=_exFormDone;
  _exFormDone=null;
  if(done)done(ex);else render();
}
async function deleteCustomExercise(id){
  const ex=getCustomExercises().find(e=>e.id===id);
  if(!ex||!await ask(`${t('cex_delete_confirm')} ${ex.name}?`,{ok:t('ask_delete'),danger:true}))return;
  ls.set(SK.customEx,(ls.get(SK.customEx)||[]).map(e=>e.id===id?{...e,deleted:true}:e));
  loadCustomExercises();
  render();
}

// ═══════════════════════════════════════════════════════════════════
// EXERCISE NOTES — seat height, grip… shown every time the exercise comes up
// ═══════════════════════════════════════════════════════════════════
function getExNote(ex){
  const all=ls.get(SK.exNotes)||{},k=exerciseKey(ex);
  return k&&Object.hasOwn(all,k)?String(all[k]):'';
}
// The button is always there; a written note shows below the buttons
function exNoteBtnHTML(ex){return`<button class="act-btn" onclick="openExNote('${escJsArg(ex.id)}')"><span aria-hidden="true">📝</span> ${t('note_btn')}</button>`;}
function exNoteHTML(ex){
  const note=getExNote(ex);
  return note?`<button class="note-btn has-note" onclick="openExNote('${escJsArg(ex.id)}')">${esc(note)}</button>`:'';
}
function openExNote(exId){
  const ex=A.sessionExercises.find(e=>e.id===exId);
  if(!ex)return;
  openSheet('note-modal',exTitle(ex),`
    <label class="field"><span>${t('exnote_label')}</span>
    <textarea id="exnote-inp" class="txt-inp" rows="4" maxlength="500" placeholder="${esc(t('exnote_placeholder'))}">${esc(getExNote(ex))}</textarea></label>
    <button class="btn-primary" onclick="saveExNote('${escJsArg(exId)}')">${t('save')}</button>`);
  document.getElementById('exnote-inp').focus();
}
function saveExNote(exId){
  const ex=A.sessionExercises.find(e=>e.id===exId);
  const text=document.getElementById('exnote-inp').value.trim();
  const all=Object.entries(ls.get(SK.exNotes)||{}).filter(([k])=>k!==exerciseKey(ex));
  if(text)all.push([exerciseKey(ex),text]);
  if(!ls.set(SK.exNotes,Object.fromEntries(all)))return;
  closeSheet('note-modal');
  // The same exercise can be on the page twice after a mid-exercise swap
  A.sessionExercises.filter(e=>exerciseKey(e)===exerciseKey(ex)).forEach(refreshExerciseCard);
}

// ═══════════════════════════════════════════════════════════════════
// WARM-UP SETS — optional, never counted as training sets
// ═══════════════════════════════════════════════════════════════════
// In every exercise until its first working set is done
function warmupHTML(ex){
  if(A.sessionDeload)return'';
  const sets=A.sessionSets[ex.id]||[];
  if(!sets.length||sets.some(s=>s.done))return'';
  const list=warmupSets(parseWeight(sets[0].weight),getUnit(),isDumbbell(ex));
  if(!list.length)return'';
  const done=ex.warmDone||[],open=warmupOpen(ex);
  const u=getUnit()==='lb'?' lb':'kg';
  return`<div class="warm-box"><button class="warm-title" aria-expanded="${open}" onclick="openWarmup('${escJsArg(ex.id)}',${!open})"><span>${t('warm_title')}${done.length?` · ${done.length}/${list.length} ✓`:''}</span><span aria-hidden="true">${open?'▲':'▼'}</span></button>${open?`<div class="warm-row">${list.map(s=>{
    const on=done.includes(s.pct);
    return`<button class="warm-chip${on?' done':''}" aria-pressed="${on}" onclick="toggleWarmup('${escJsArg(ex.id)}',${s.pct})">${on?'✓ ':''}${s.weight}${u} × ${s.reps}</button>`;
  }).join('')}</div>`:''}</div>`;
}
// Folded unless opened by hand, or by the setting in the muscle group's first exercise
function warmupOpen(ex){
  if(typeof ex.warmOpen==='boolean')return ex.warmOpen;
  return!!getSettings().warmup&&(ex.muscle==='Other'||A.sessionExercises.find(e=>e.muscle===ex.muscle)===ex);
}
function openWarmup(exId,open){
  const ex=A.sessionExercises.find(e=>e.id===exId);
  if(!ex)return;
  ex.warmOpen=open;
  persistSession();
  refreshWarmup(exId);
}
function refreshWarmup(exId){
  const el=document.getElementById('warm-'+exId),ex=A.sessionExercises.find(e=>e.id===exId);
  if(el&&ex)el.innerHTML=warmupHTML(ex);
}
function toggleWarmup(exId,pct){
  const ex=A.sessionExercises.find(e=>e.id===exId);
  if(!ex)return;
  const done=ex.warmDone||[];
  ex.warmDone=done.includes(pct)?done.filter(p=>p!==pct):[...done,pct];
  persistSession();
  refreshWarmup(exId);
}

// ═══════════════════════════════════════════════════════════════════
// WORKOUT REMINDERS — phone app only, off until switched on
// ═══════════════════════════════════════════════════════════════════
function getReminder(){
  const r=getSettings().reminder||{};
  const byFreq={2:[0,3],3:[0,2,4],4:[0,1,3,4],5:[0,1,2,3,4]};
  return{
    on:r.on===true,
    days:Array.isArray(r.days)?r.days.filter(d=>Number.isInteger(d)&&d>=0&&d<=6):byFreq[(getProfile()||{}).freq]||byFreq[3],
    time:/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)?r.time:'17:00'
  };
}
// Plans the next four weeks; done again on every start, change and finished workout
function syncReminders(){
  if(!Platform.native)return Promise.resolve(false);
  const r=getReminder(),today=localDateKey(new Date());
  const trained=A.history.some(s=>localDateKey(new Date(s.date))===today);
  return Platform.setReminders(r.on?reminderTimes(r.days,r.time,new Date(),trained):[],
    {title:t('rem_notif_title'),body:t('rem_notif_body'),channel:t('rem_title')});
}
async function setReminder(change){
  const next={...getReminder(),...change};
  saveSetting('reminder',next);
  render();
  const ok=await syncReminders();
  if(change.on&&next.days.length&&!ok){
    saveSetting('reminder',{...next,on:false});
    render();
    showToast(t('rem_denied'),4500);
  }
}
function toggleReminderDay(d){
  const{days}=getReminder();
  setReminder({days:days.includes(d)?days.filter(x=>x!==d):[...days,d].sort()});
}

// ═══════════════════════════════════════════════════════════════════
// EDITING A PAST WORKOUT — works on a copy until saved
// ═══════════════════════════════════════════════════════════════════
function openEditSession(idx){
  const s=A.history[idx];
  if(!s)return;
  A.edit={idx,dirty:false,draft:JSON.parse(JSON.stringify(s))};
  navigate('editSession');
}
function editField(ei,si,key,value){
  A.edit.dirty=true;
  A.edit.draft.exercises[ei].sets[si][key]=key==='weight'?typedToKg(value,getUnit()):value.trim();
}
function editAddSet(ei){
  const sets=A.edit.draft.exercises[ei].sets,last=sets[sets.length-1]||{reps:'',weight:''};
  sets.push({reps:last.reps,weight:last.weight,done:true});
  A.edit.dirty=true;
  render();
}
function editRemoveSet(ei,si){
  const list=A.edit.draft.exercises;
  list[ei].sets.splice(si,1);
  if(!list[ei].sets.length)list.splice(ei,1);
  A.edit.dirty=true;
  render();
}
async function closeEditSession(){
  if(A.edit&&A.edit.dirty&&!await ask(t('edit_discard'),{ok:t('edit_discard_ok'),cancel:t('edit_keep'),danger:true}))return;
  const idx=A.edit&&A.edit.idx;
  A.edit=null;
  backToSession(idx);
}
function backToSession(idx){navigate('history');if(idx>=0)openSession(A.history.length-1-idx);}
function saveEditSession(){
  const{idx,draft}=A.edit,old=A.history[idx];
  for(const ex of draft.exercises)for(const s of ex.sets){
    const w=parseWeight(s.weight);
    if(w===null){showToast(`${exTitle(ex)}: ${t('weight_invalid')}`,3500);return;}
    if(!/^\d{0,3}$/.test(String(s.reps??''))){showToast(`${exTitle(ex)}: ${t('edit_reps_invalid')}`,3500);return;}
    s.weight=w?String(w):'';
  }
  if(!draft.exercises.length){showToast(t('edit_empty'),4000);return;}
  draft.notes=(draft.notes||'').trim();
  const next=A.history.map((s,i)=>i===idx?draft:s);
  if(!ls.set(SK.history,next)){showStorageError();return;}
  A.history=next;
  resyncWeights(old);
  A.edit=null;
  backToSession(idx);
  showToast(t('edit_saved'));
}
// The next workout starts from the last lifted weight. If that came from a workout
// that was just corrected or deleted, take it again from what history now says.
function resyncWeights(old){
  if(!old||old.deload)return;
  (old.exercises||[]).forEach(ex=>{
    const key=ex.libId||ex.id,top=topWeight(ex.sets);
    if(!top||getLastWeight(key)!==top)return;
    let found=null;
    for(let i=A.history.length-1;i>=0&&!found;i--){
      if(A.history[i].deload)continue;
      found=(A.history[i].exercises||[]).find(e=>exerciseKey(e)===exerciseKey(ex)&&topWeight(e.sets)>0);
    }
    if(found)saveWeight(ex.id,topWeight(found.sets),ex.libId,found.target||null);
    else[SK.weights,SK.weightReps].forEach(k=>{
      const map=ls.get(k)||{};
      delete map[ex.id];delete map[ex.libId];
      ls.set(k,map);
    });
  });
}
function viewEditSession(){
  if(!A.edit)return viewHistory();
  const d=A.edit.draft,unit=getUnit();
  const cards=d.exercises.map((ex,ei)=>`
    <div class="card">
      <div style="font-weight:700;font-size:16px;margin-bottom:10px">${esc(exTitle(ex))}</div>
      <div class="edit-grid edit-head"><span>#</span><span>${t('workout_reps')}</span><span>${unit}</span><span></span></div>
      ${ex.sets.map((s,si)=>`<div class="edit-grid">
        <div class="set-num">${si+1}</div>
        <input class="kg-inp" type="text" inputmode="numeric" autocomplete="off" aria-label="${esc(`${t('set_label')} ${si+1}: ${t('workout_reps')}`)}" value="${esc(s.reps??'')}" oninput="editField(${ei},${si},'reps',this.value)">
        <input class="kg-inp" type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(`${t('set_label')} ${si+1}: ${unit}`)}" value="${esc(weightField(s.weight,unit))}" oninput="editField(${ei},${si},'weight',this.value)">
        <button class="icon-btn" aria-label="${esc(`${t('history_delete')}: ${t('set_label')} ${si+1}`)}" onclick="editRemoveSet(${ei},${si})">${icon('trash',18)}</button>
      </div>`).join('')}
      <button class="btn-ghost" style="margin-top:6px" onclick="editAddSet(${ei})">${t('log_add_set')}</button>
    </div>`).join('');
  return`
  <div class="hdr">
    <div style="display:flex;align-items:center;gap:6px">
      <button class="btn-arrow" aria-label="${esc(t('back'))}" onclick="closeEditSession()">←</button>
      <div><div class="logo" style="font-size:16px">${t('edit_title')}</div><div class="hdr-sub">${esc(dayLabelText(d.dayLabel))} · ${fmtDate(d.date)}</div></div>
    </div>
  </div>
  <div class="page">
    ${cards||`<div class="set-desc" style="text-align:center;padding:30px 0">${t('edit_empty')}</div>`}
    <div class="card"><label class="field" style="margin:0"><span>${t('notes_label')}</span>
      <textarea class="txt-inp" rows="3" oninput="A.edit.draft.notes=this.value;A.edit.dirty=true">${esc(d.notes||'')}</textarea></label></div>
  </div>
  <div class="sticky-action"><button class="btn-primary" onclick="saveEditSession()">${t('save')}</button></div>`;
}

// ── Exercise search in the workout builder ──
function setFreeSearch(q){
  A.freeSearch=q;
  document.getElementById('free-list').innerHTML=freeListHTML(); // keeps the keyboard open
}
function createFromSearch(){
  openExerciseForm({name:A.freeSearch.trim(),muscle:A.freeFilter==='All'?null:A.freeFilter,onSave(ex){
    A.freeSearch='';
    A.freeExerciseIds=[...A.freeExerciseIds,ex.id];
    render();
  }});
}

// ═══════════════════════════════════════════════════════════════════
// ACCESSIBILITY — tappable elements that aren't buttons act like buttons
// for screen readers and keyboards
// ═══════════════════════════════════════════════════════════════════
function markButtons(root){
  if(root.nodeType!==1)return;
  const sel='[onclick]:not(button):not(a):not(input):not([role])';
  [...(root.matches(sel)?[root]:[]),...root.querySelectorAll(sel)].forEach(el=>{
    el.setAttribute('role','button');
    el.tabIndex=0;
  });
}
new MutationObserver(list=>list.forEach(m=>m.addedNodes.forEach(markButtons)))
  .observe(document.body,{childList:true,subtree:true});
document.addEventListener('keydown',e=>{
  if((e.key==='Enter'||e.key===' ')&&e.target.matches('[role=button]:not(button)')){e.preventDefault();e.target.click();}
});
