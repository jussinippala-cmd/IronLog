// ═══════════════════════════════════════════════════════════════════
// WINDOWS ON TOP OF A VIEW — drawn again with render(), so they always show the current data
// ═══════════════════════════════════════════════════════════════════
const SHEETS={
  sessions:{view:'history',title:'stat_sessions',body:()=>sessionsHTML()},
  week:{view:'history',title:'weekly_volume_title',body:()=>weekHTML()},
  exercises:{view:'history',title:'ex_list_title',body:()=>exerciseListHTML()},
  weight:{view:'history',title:'bw_title',body:()=>bodyweightHTML()},
  program:{view:'settings',title:'program_title',body:programHTML},
  goal:{view:'settings',title:'wup_goal_title',body:goalHTML},
  progression:{view:'settings',title:'set_progression',body:progressionHTML},
  customs:{view:'settings',title:'cex_title',body:customsHTML},
  rest:{view:'settings',title:'settings_rest',body:restHTML},
  warm:{view:'settings',title:'warm_setting',body:()=>switchHTML('warm_setting','warm_desc',!!getSettings().warmup,"setSwitch('warmup',this.checked)")},
  lock:{view:'settings',title:'lock_title',body:()=>switchHTML('lock_title','lock_desc',lockScreenEnabled(),"setSwitch('lockScreen',this.checked)")},
  reminders:{view:'settings',title:'rem_title',body:remindersHTML},
  lang:{view:'settings',title:'settings_language',body:()=>choices([['en','English'],['fi','Suomi']],getLang(),'setLang')},
  unit:{view:'settings',title:'unit_title',body:()=>choices([['kg',t('unit_kg')],['lb',t('unit_lb')]],getUnit(),'setUnit')},
  mode:{view:'settings',title:'settings_mode',body:modeHTML},
  backup:{view:'settings',title:'set_backup',body:backupHTML},
  csv:{view:'settings',title:'set_csv',body:csvHTML},
  howto:{view:'settings',title:'settings_how_to',body:howToHTML},
  privacy:{view:'settings',title:'settings_privacy',body:privacyHTML},
};
function openLive(name){A.sheet=name;A._hmSel=null;render();}
function closeLive(){A.sheet=null;renderLive();}
function renderLive(){
  let m=document.getElementById('live-sheet');
  const def=A.sheet&&SHEETS[A.sheet];
  if(!def||def.view!==A.view){
    A.sheet=null;
    if(m)m.remove();
    return;
  }
  if(m&&m.dataset.name!==A.sheet){m.remove();m=null;}
  if(!m){
    const name=A.sheet;
    m=openSheet('live-sheet',t(def.title),def.body());
    m.dataset.name=A.sheet=name; // openSheet clears the old window, and the name with it
    m.dismiss=closeLive;
    m.onclick=e=>{if(e.target===m)closeLive();};
    const box=m.querySelector('.modal-sheet');box.tabIndex=-1;box.focus({preventScroll:true});
    return;
  }
  const body=m.querySelector('.modal-body'),at=body.scrollTop;
  const act=document.activeElement,key=act&&body.contains(act)?act.getAttribute('onclick'):null;
  m.querySelector('.sheet-title').textContent=t(def.title);
  body.innerHTML=def.body();
  body.scrollTop=at;
  const again=key&&[...body.querySelectorAll('[onclick]')].find(e=>e.getAttribute('onclick')===key);
  if(again)again.focus({preventScroll:true});
}

// ═══════════════════════════════════════════════════════════════════
// SETTINGS — a list with the current values, each opens in its own window
// ═══════════════════════════════════════════════════════════════════
function toggleHTML(label,on,handler){
  return`<label class="toggle"><input type="checkbox" aria-label="${esc(label)}" ${on?'checked':''} onchange="${handler}"><span class="slider"></span></label>`;
}
function setSwitch(key,on){saveSetting(key,on);render();}
function restLabel(sec){return sec<60?`${sec} s`:`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;}
function percentText(n){return getLang()==='fi'?`${String(n).replace('.',',')} %`:`${n}%`;}
function choices(list,cur,fn){
  return`<div class="opt-row">${list.map(([id,label])=>`<button class="ob-opt${id===cur?' selected':''}" aria-pressed="${id===cur}" onclick="${fn}('${id}')">${label}</button>`).join('')}</div>`;
}
function switchHTML(title,desc,on,handler){
  return`<div class="set-head" style="margin:0"><span style="font-weight:600">${t(title)}</span>${toggleHTML(t(title),on,handler)}</div><div class="set-desc">${t(desc)}</div>`;
}
function viewSettings(){
  const s=getSettings(),p=getProfile()||{},r=getReminder(),rest=getRestDuration(),wup=getWupState();
  const row=(emoji,title,value,go,toggle)=>`<div class="set-row">
      <button class="set-open" onclick="${go}"><span class="set-ic" aria-hidden="true">${emoji}</span><span class="set-name">${t(title)}</span>${toggle?'':`<span class="set-val">${value}</span><span class="set-go" aria-hidden="true">›</span>`}</button>${toggle||''}
    </div>`;
  const live=(emoji,title,value,sheet,toggle)=>row(emoji,title,value,`openLive('${sheet}')`,toggle);
  const group=(title,rows)=>`<div class="sec-title" style="margin-top:20px">${t(title)}</div><div class="card set-list">${rows.join('')}</div>`;
  const reminder=r.on&&r.days.length?`${r.days.map(d=>t('dow_'+d)).join(' ')} · ${r.time}`:t('settings_rest_off');
  return`
  <div class="hdr"><div class="logo">RAUTALOKI</div></div>
  <div class="page">
    <div class="h2">${t('settings_title')}</div>
    ${Platform.native&&_exactAlarms===false?`<div class="scard set-desc" style="color:#e8c55a">${t('exact_off')}<button class="btn-ghost" style="color:#d4a846;border-color:#d4a84644;margin-top:10px" onclick="fixExactAlarms()">${t('ask_open')}</button></div>`:''}
    ${group('set_training',[
      getMode()==='program'?live('📋','program_title',`${p.freq||3}× ${t('settings_per_week')} · ${t(s.shortWorkouts?'len_short':(p.freq||3)<=3?'settings_full_body':'settings_split').toLowerCase()}`,'program'):'',
      live('🎯','wup_goal_title',`${t('goal_'+wup.goal)} · ${wup.week}/4`,'goal'),
      live('📈','set_progression',percentText(getProgressionPct()),'progression'),
      live('🏋️','cex_title',getCustomExercises().filter(e=>!e.deleted).length,'customs')])}
    ${group('set_during',[
      live('⏱️','settings_rest',rest>0?`${restLabel(rest)} · ${t('sound_'+getRestSound())}`:t('settings_rest_off'),'rest'),
      live('🔥','warm_setting','','warm',toggleHTML(t('warm_setting'),!!s.warmup,"setSwitch('warmup',this.checked)")),
      Platform.native?live('🔒','lock_title','','lock',toggleHTML(t('lock_title'),lockScreenEnabled(),"setSwitch('lockScreen',this.checked)")):''])}
    ${group('set_app',[
      Platform.native?live('🔔','rem_title',reminder,'reminders'):'',
      live('🌐','settings_language',getLang()==='fi'?'Suomi':'English','lang'),
      live('⚖️','unit_title',getUnit(),'unit'),
      live('✏️','settings_mode',t('ob_mode_'+getMode()),'mode')])}
    ${group('settings_data',[
      live('💾','set_backup',t('set_in_out'),'backup'),
      live('📄','set_csv',t('set_in_out'),'csv')])}
    ${group('set_about',[
      live('❔','settings_how_to','','howto'),
      live('🛡️','settings_privacy','','privacy')])}
    <button class="btn-ghost" style="color:#ff4455;border-color:#ff445533;margin:20px 0 8px" onclick="clearAllData()">${t('settings_reset')}</button>
    <div style="font-size:12px;color:#9090b0;text-align:center">${t('settings_reset_warn')}</div>
    ${_appVersion?`<div style="text-align:center;font-size:12px;color:#9090b0;margin-top:20px">Rautaloki ${esc(_appVersion)}</div>`:''}
  </div>
  ${navHTML("settings")}`;
}
// How often, and how long. The length can change at any time; the days start the program again.
function programHTML(){
  const p=getProfile()||{};
  return`<div style="font-weight:600;margin-bottom:10px">${t('len_title')}</div>
    ${choices([['normal',t('len_normal')],['short',t('len_short')]],getSettings().shortWorkouts?'short':'normal','setWorkoutLength')}
    <div class="set-desc" style="margin-top:10px">${t('len_desc')}</div>
    <div style="font-weight:600;margin:22px 0 4px">${t('len_days')}: ${p.freq||3}</div>
    <button class="btn-ghost" style="margin-top:8px" onclick="closeLive();resetProfile()">${t('program_change')}</button>`;
}
function setWorkoutLength(v){saveSetting('shortWorkouts',v==='short');reloadBlocks();render();}
function goalHTML(){
  const{goal,week}=getWupState();
  return`<div class="opt-row">${[['hypertrophy','💪'],['strength','🏋'],['fat_loss','🔥']].map(([g,e])=>`<button class="ob-opt${goal===g?' selected':''}" aria-pressed="${goal===g}" onclick="setWupGoal('${g}');render()"><div style="font-size:20px">${e}</div><div style="font-size:12px;margin-top:2px">${t('goal_'+g)}</div></button>`).join('')}</div>
    <div class="set-desc" style="margin-top:14px">${t('wup_goal_desc')}<br><br>${t('wup_current_week')} ${week}/4</div>`;
}
function progressionHTML(){
  return`<div class="set-head" style="margin:0 0 10px"><label for="prog-pct" style="font-weight:600">${t('settings_progression_pct')}</label>
      <input id="prog-pct" type="number" inputmode="decimal" min="0.5" max="20" step="0.5" class="txt-inp" style="width:84px;text-align:center;color:#d4a846;font-weight:700" value="${getProgressionPct()}" onchange="setProgressionPct(this.value)"></div>
    <div class="set-desc">${t('settings_progression_desc')}</div>`;
}
function restHTML(){
  const rest=getRestDuration(),on=rest>0,snd=getRestSound();
  return`<div class="set-head" style="margin:0"><span style="font-weight:600">${t('settings_rest')}</span>${toggleHTML(t('settings_rest'),on,'toggleRestTimer(this.checked)')}</div>
    ${on?`<div class="set-desc" style="margin-bottom:10px">${t('settings_rest_desc')}</div>
    <div class="opt-row rest-opts">${[30,45,60,90,120,150,180].map(v=>`<button class="ob-opt${v===rest?' selected':''}" aria-pressed="${v===rest}" onclick="setRestTimer(${v})">${restLabel(v)}</button>`).join('')}</div>
    <div class="set-desc" style="margin:18px 0 10px">${t('rest_sound')}</div>
    <div class="opt-row">${REST_SOUNDS.map(id=>`<button class="ob-opt${id===snd?' selected':''}" data-sound="${id}" aria-pressed="${id===snd}" style="flex:0 0 auto;padding:12px 14px" onclick="setRestSound('${id}')">${t('sound_'+id)}</button>`).join('')}</div>
    <div class="set-desc" style="margin-top:12px">${t(Platform.native?'rest_volume_app':'rest_volume_web')}</div>`:''}`;
}
function remindersHTML(){
  const r=getReminder();
  return switchHTML('rem_title','rem_desc',r.on,'setReminder({on:this.checked})')+(r.on?`<div class="day-row">${[0,1,2,3,4,5,6].map(d=>`<button class="day-chip${r.days.includes(d)?' on':''}" aria-pressed="${r.days.includes(d)}" onclick="toggleReminderDay(${d})">${t('dow_'+d)}</button>`).join('')}</div>
    <label class="field" style="margin:14px 0 0"><span>${t('rem_time')}</span><input class="txt-inp" type="time" value="${r.time}" onchange="if(this.value)setReminder({time:this.value})"></label>
    ${r.days.length?'':`<div class="set-desc" style="margin-top:10px;color:#e8c55a">${t('rem_no_days')}</div>`}`:'');
}
function modeHTML(){
  const mode=getMode(),b=(id,emoji,go)=>`<button class="ob-opt${mode===id?' selected':''}" aria-pressed="${mode===id}" onclick="${go}()">${emoji} ${t('ob_mode_'+id)}<div class="ob-opt-sm">${t('ob_mode_'+id+'_desc')}</div></button>`;
  return`<div class="opt-row">${b('program','📋','switchToProgramMode')}${b('log','✏️','switchToLogMode')}</div>`;
}
function customsHTML(){
  const customs=getCustomExercises().filter(e=>!e.deleted);
  return`<div class="set-desc" style="margin-bottom:10px">${t('cex_desc')}</div>
    ${customs.map(e=>`<div class="cex-row">
      <button class="cex-name" onclick="openExerciseForm({id:'${e.id}'})">${esc(e.name)}<span>${esc(t('muscle_'+e.muscle))} · ${esc(e.sets)} × ${esc(e.repRange[0])}–${esc(e.repRange[1])}</span></button>
      <button class="icon-btn" aria-label="${esc(t('history_delete')+' '+e.name)}" onclick="deleteCustomExercise('${e.id}')">${icon('trash',18)}</button>
    </div>`).join('')}
    <button class="btn-ghost gold" onclick="openExerciseForm()">＋ ${t('cex_new')}</button>`;
}
function backupHTML(){
  return`<div class="set-desc" style="margin-bottom:14px">${t('backup_desc')}</div>
    <button class="btn-ghost gold" style="margin-bottom:8px" onclick="exportJSON()">${t('backup_export')}</button>
    <button class="btn-ghost" onclick="importJSON()">${t('backup_import')}</button>`;
}
function csvHTML(){
  return`<div class="set-desc" style="margin-bottom:14px">${t('csv_desc')}</div>
    <button class="btn-ghost gold" style="margin-bottom:8px" onclick="exportCSV()">${t('settings_export')}</button>
    <button class="btn-ghost" onclick="importCSV()">${t('settings_import')}</button>`;
}
function privacyHTML(){
  return`<div class="set-desc" style="margin-bottom:14px">${t('settings_privacy_desc')}</div>
    <a class="btn-ghost gold" style="display:block;text-align:center;text-decoration:none" href="${PRIVACY_URL}" target="_blank" rel="noopener noreferrer">${t('settings_privacy_link')}</a>`;
}
function howToHTML(){
  const line=(n,lead='')=>`<p><strong>${lead}${t('settings_how_'+n)}</strong> ${t(`settings_how_${n}b`)}</p>`;
  return`<div class="how">${[1,2,3,4,9,5,6,7].map(n=>line(n)).join('')}${line(8,`<span style="display:inline-flex;vertical-align:-2px">${icon('dumbbell',13)}</span> `)}</div>`;
}
