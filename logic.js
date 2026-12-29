// ═══════════════════════════════════════════════════════════════════
// PURE LOGIC — no DOM, no localStorage. Shared by app.js and tests/.
// ═══════════════════════════════════════════════════════════════════
// Weights a gym really has. The smallest plate pair, 2 × 1.25 kg (2 × 2.5 lb), sets
// the step for a bar. Dumbbells come 1 kg apart up to 10 kg, then 2.5 kg (5 lb) apart.
const WEIGHT_STEP={kg:2.5,lb:5};
function gymWeights(unit,dumbbell){
  const step=WEIGHT_STEP[unit==='lb'?'lb':'kg'],light=dumbbell&&unit!=='lb'?10:0;
  return{
    nearest:w=>w<light?Math.max(1,Math.round(w)):Math.max(step,Math.round(w/step)*step),
    heavier:w=>w<light-0.001?Math.floor(w+0.001)+1:(Math.floor(w/step+0.001)+1)*step,
    lighter:w=>w<=light+0.001?Math.max(1,Math.ceil(w-0.001)-1):Math.max(step,(Math.ceil(w/step-0.001)-1)*step)
  };
}

// ── Weight units ── Everything is stored in kg; pounds exist only on screen.
const KG_PER_LB=0.45359237;
const lbToKg=lb=>Math.round(lb*KG_PER_LB*1e4)/1e4;
function toUnit(kg,unit){return unit==='lb'?kg/KG_PER_LB:kg;}
// Number to show: 61.235 kg → 135 (lb)
function weightNum(kg,unit){
  const n=parseFloat(kg)||0;
  return unit==='lb'?Math.round(toUnit(n,unit)*10)/10:Math.round(n*100)/100;
}
function weightText(kg,unit){return`${weightNum(kg,unit)}${unit==='lb'?' lb':'kg'}`;}
// What the user typed → stored kg string. Unfinished or invalid text passes through.
function typedToKg(v,unit){
  const s=normalizeDecimal(v);
  return unit==='lb'&&/^\d+\.?\d*$/.test(s)?String(lbToKg(parseFloat(s))):s;
}
// Stored value → text for an input field
function weightField(stored,unit){
  const n=parseWeight(stored);
  return n?String(weightNum(n,unit)):String(stored??'');
}

// The same effort at a different rep target (Epley ratio): 100 kg × 10 ≈ 95 kg × 12.
// Unknown reps on either side → weight unchanged.
function scaleWeightForReps(weight,fromReps,toReps){
  if(!fromReps||!toReps||fromReps===toReps)return weight;
  return weight*(1+fromReps/30)/(1+toReps/30);
}

// Starting weight for a session set, given last saved weight and progression state.
// Priority: deload week > fail-streak deload (-10%) > progression bump (+pct%) > last weight.
// fromReps = rep target the last weight was lifted for, toReps = this session's target.
function computeStartWeight(lastWeight,{deload=false,failStreak=0,bump=false,pct=2.5,fromReps=null,toReps=null,unit='kg',dumbbell=false}={}){
  if(!lastWeight)return"";
  const gym=gymWeights(unit,dumbbell);
  const result=w=>String(unit==='lb'?lbToKg(w):w);
  if(deload)return result(gym.nearest(toUnit(lastWeight*0.6,unit)));
  const base=scaleWeightForReps(lastWeight,fromReps,toReps),now=toUnit(base,unit);
  // 10 % down, and at least to the next lighter weight
  if(failStreak>=2)return result(Math.min(gym.nearest(now*0.9),gym.lighter(now)));
  if(bump){
    const w=gym.nearest(now*(1+pct/100));
    // Rounded back to (nearly) the same weight: take the next heavier one
    return result(w<now*1.01?gym.heavier(w):w);
  }
  return base===lastWeight?String(lastWeight):result(gym.nearest(now));
}

// Fails in a row. Reaching 2 lowers the next weight once; a fail at the lowered
// weight starts a new pair instead of lowering it again straight away.
function nextFailStreak(streak,succeeded){
  if(succeeded)return 0;
  return streak>=2?1:(streak||0)+1;
}

// Heaviest completed set (0 when none has a weight).
function topWeight(sets){
  return Math.max(0,...(sets||[]).filter(s=>s.done).map(s=>parseFloat(s.weight)||0));
}

// Is a set a better record than the best so far? Same weight needs more reps.
function isBetterSet(weight,reps,best){
  return !best||weight>best.weight||(weight===best.weight&&reps>best.reps);
}

// Weekly undulating periodization: target reps for week 1-4 of the cycle.
function getWeekReps(repRange,weekInCycle,goal){
  const[lo,hi]=repRange;
  const tables={
    hypertrophy:[hi,hi+2,lo,Math.max(hi+5,15)],
    strength:[lo+2,lo+1,lo,hi],
    fat_loss:[hi,hi+3,hi+1,Math.max(hi+5,15)]
  };
  const tbl=tables[goal]||tables.hypertrophy;
  return Math.max(1,tbl[weekInCycle-1]||hi);
}

// Cycle week (1-4) in effect now. `anchor` is the ISO week of the last counted
// session; the first time we look in a newer week, the cycle is one step on.
// Derived instead of advanced afterwards, so the week's first session already
// uses the right week. Skipped calendar weeks still move the cycle only once.
function effectiveWupWeek(week,anchor,currentKey){
  return anchor&&anchor!==currentKey?(week%4)+1:week;
}

// Reps every set needs before the weight goes up: the reps the session asked for.
// History saved before targets were stored falls back to the top of the range.
function progressionReps(target,repRange){return target||repRange[1];}

// Did this logged exercise earn a weight increase? `planned` is the set count the
// session asked for; a partial session without it can't prove all sets were done.
function earnedIncrease(ex,repRange,partial=false){
  if(!ex||!ex.sets||!ex.sets.length)return false;
  if(ex.planned?ex.sets.length<ex.planned:partial)return false;
  const need=progressionReps(ex.target,repRange);
  return ex.sets.every(s=>parseInt(s.reps)>=need);
}

// Working weight to remember after a set. A deload set never lowers it: `base`
// (the working weight when the session began) stands unless a heavier weight
// was lifted or there was no earlier weight at all.
function workingWeightAfterSet(weight,{deload=false,base=null}={}){
  return deload&&base?Math.max(base,weight):weight;
}

// Whether the rest-over alert should still fire, given how late it was noticed (ms).
// Overdue exceeds a few seconds only when the page was suspended (phone locked /
// app backgrounded) and just woke up — alert then too, but drop absurdly stale ones.
function shouldRestAlert(overdueMs){return overdueMs>=0&&overdueMs<600000;}

// ISO-8601 week number (1-53) of the given date. Anchors on the week's
// Thursday, which decides the ISO year — Monday-anchoring gets year
// boundaries wrong (e.g. Mon 2024-12-30 is week 1 of 2025).
function isoWeekNumber(date){
  const d=new Date(date);
  d.setHours(0,0,0,0);
  d.setDate(d.getDate()+3-((d.getDay()+6)%7));
  const week1=new Date(d.getFullYear(),0,4);
  return 1+Math.round(((d-week1)/86400000-3+((week1.getDay()+6)%7))/7);
}

// Horizontal position for a tooltip centered on `center`, clamped so a
// tip of width tipW stays `pad` px inside a container of width containerW.
// Weeks the activity grid must cover to reach the first workout (Monday weeks), at least `min`.
function heatmapWeeks(first,now,min=12){
  const monday=x=>{const d=new Date(x);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()-(d.getDay()+6)%7);};
  const n=Math.round((monday(now)-monday(first))/6048e5)+1;
  return Math.max(min,n||0);
}
function tipLeft(center,tipW,containerW,pad=4){
  return Math.max(pad,Math.min(center-tipW/2,containerW-tipW-pad));
}

// Autocomplete for log-mode exercise entry: the user's own past exercise
// names matching the query (case-insensitive substring), minus exclusions.
function matchExerciseNames(names,query,exclude=[]){
  const q=String(query||'').toLowerCase();
  const ex=new Set(exclude.map(n=>n.toLowerCase()));
  return names.filter(n=>!ex.has(n.toLowerCase())&&n.toLowerCase().includes(q));
}

// Grouping key for charts/PRs: library id when present, typed name otherwise.
function exerciseKey(ex){return ex.libId||ex.name||'';}

// Every exercise with logged reps, most trained first: best set (null when always
// without weight), most reps in a set, and its sessions oldest first (i = index in history).
function exerciseSummaries(history){
  const map=new Map();
  (history||[]).forEach((s,i)=>(s.exercises||[]).forEach(ex=>{
    const key=exerciseKey(ex),sets=ex.sets||[];
    const reps=Math.max(0,...sets.map(x=>parseInt(x.reps)||0));
    if(!key||!reps)return;
    const e=map.get(key)||{key,best:null,mostReps:null,sessions:[]};
    map.set(key,e);
    Object.assign(e,{libId:ex.libId,name:ex.name,muscle:ex.muscle||e.muscle});
    if(!e.mostReps||reps>e.mostReps.reps)e.mostReps={reps,date:s.date};
    sets.forEach(x=>{
      const w=parseFloat(x.weight)||0,r=parseInt(x.reps)||0;
      if(w>0&&r>0&&isBetterSet(w,r,e.best))e.best={weight:w,reps:r,date:s.date};
    });
    e.sessions.push({i,date:s.date,reps,sets});
  }));
  return[...map.values()].sort((a,b)=>b.sessions.length-a.sessions.length);
}

// Next value when tapping the rep-cycle button: counts down from hi, dips
// up to 2 reps below lo to show a "missed by N" state, then wraps to hi.
// Never surfaces reps below 1 — programmed ranges never have lo<3 so this
// never bit before, but log-mode's wide-open range can start at lo=1.
function nextCycleReps(current,lo,hi){
  const floor=Math.max(lo-2,1);
  if(current===null||Number.isNaN(current)||current<=floor)return hi;
  return current-1;
}

// Next value for the "+" button: one more rep than shown, starting from the
// target, so sets that beat the target can be logged.
function moreReps(current,hi){
  return Math.min((Number.isFinite(current)?current:hi)+1,100);
}

// Next value for the "−" button: one rep fewer than shown, starting from the
// target. Stops at 1 instead of wrapping like the rep number does.
function lessReps(current,hi){
  return Math.max((Number.isFinite(current)?current:hi)-1,1);
}

// Reps that ✓ logs for a set: the user's own number, else the target, else
// (no target in log mode) the same as the set before. null when nothing is known.
function repsToLog(sets,idx,target){
  for(let i=idx;i>=0;i--){
    const r=parseInt(sets[i].reps);
    if(r>0)return r;
    if(target)return target;
  }
  return null;
}

// Whether the ✓ of an undone set can be used. Only the first undone set can be
// ready: 'ok', or why not: 'order', 'weight' or 'reps'. Without a weight
// (pull-ups) choosing the reps is enough, and later sets follow the first.
function setState(sets,idx,target){
  if(sets.findIndex(s=>!s.done)!==idx)return'order';
  if(!repsToLog(sets,idx,target))return'reps';
  const s=sets[idx];
  return String(s.weight??'').trim()!==''||parseInt(s.reps)>0||sets.some(x=>x.done)?'ok':'weight';
}

// Which item of a rotating list to show today — stable all day, changes
// tomorrow. Day-of-year mod list length, so it cycles predictably.
function dailyPhraseIndex(date,count){
  const d=new Date(date);
  d.setHours(0,0,0,0);
  const start=new Date(d.getFullYear(),0,0);
  const dayOfYear=Math.round((d-start)/86400000);
  return dayOfYear%count;
}

// Program-block session counting. A block's count only includes sessions
// done since that block became active (startMs) — blocks rotate, so the
// same blockId recurs every cycle and old sessions must not count again.
const NON_PROGRAM_BLOCKS=['free','log'];
function sessionTime(s){const t=Date.parse(s&&s.date);return Number.isNaN(t)?0:t;}
function countBlockSessions(history,blockId,startMs){
  return (history||[]).filter(h=>h.blockId===blockId&&!h.uncounted&&sessionTime(h)>(startMs||0)).length;
}
// The program day whose turn it is, from the block's counted sessions. null = history
// can't tell: nothing counted yet, or only free workouts and rows imported from CSV.
function nextDayFromHistory(history,dayIds,blockId,startMs){
  const step=id=>dayIds[(dayIds.indexOf(id)+1)%dayIds.length];
  return (history||[]).filter(h=>h.blockId===blockId&&!h.uncounted&&sessionTime(h)>(startMs||0))
    .sort((a,b)=>sessionTime(a)-sessionTime(b))
    .reduce((next,h)=>dayIds.includes(h.dayId)?step(h.dayId):h.dayId==='free'&&next?step(next):null,null);
}
// Migration for data saved before a block start was stored: the current
// block began right after the most recent program session of another block.
function deriveBlockStart(history,blockId){
  let start=0;
  (history||[]).forEach(h=>{
    if(!h.blockId||h.blockId===blockId||NON_PROGRAM_BLOCKS.includes(h.blockId))return;
    start=Math.max(start,sessionTime(h));
  });
  return start;
}

// RFC-4180 CSV parser: quoted fields may contain commas, newlines and
// doubled quotes (""). Returns rows of strings; blank lines are dropped.
function parseCSV(text){
  const rows=[];let row=[],field='',q=false;
  const src=String(text).replace(/^\uFEFF/,'');
  for(let i=0;i<src.length;i++){
    const c=src[i];
    if(q){
      if(c==='"'){if(src[i+1]==='"'){field+='"';i++;}else q=false;}
      else field+=c;
    }else if(c==='"')q=true;
    else if(c===','){row.push(field);field='';}
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&src[i+1]==='\n')i++;
      row.push(field);field='';
      if(row.some(f=>f!==''))rows.push(row);
      row=[];
    }else field+=c;
  }
  row.push(field);
  if(row.some(f=>f!==''))rows.push(row);
  return rows;
}
// Identity of a session across export/import, for skipping duplicates.
function sessionImportKey(s){return`${s.date}|${s.dayLabel||s.dayId||''}|${s.blockId||''}`;}

// Weight typed with a decimal comma ("72,5") → "72.5"; strips stray spaces.
function normalizeDecimal(v){return String(v??'').trim().replace(/\s/g,'').replace(',','.');}

// Typed weight as a number: empty → 0, anything that isn't a sensible weight → null.
function parseWeight(v){
  const s=normalizeDecimal(v);
  if(s==='')return 0;
  if(!/^\d+\.?\d*$/.test(s))return null;
  const n=parseFloat(s);
  return n<=1000?n:null;
}

// YYYY-MM-DD of the local day (toISOString would give the UTC day).
function localDateKey(date){
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

// Exercise identity for a name read from CSV: library names (or ids) get their
// library id back so history, charts and progression stay connected.
function linkExercise(name,library){
  for(const[muscle,list]of Object.entries(library)){
    const hit=list.find(e=>e.name===name||e.id===name);
    if(hit)return{id:hit.id,libId:hit.id,name:hit.name,muscle};
  }
  return{id:name,name,muscle:'Other'};
}

// ── Cleaning data that comes from a file ──
// Views build HTML from saved data, so a doctored backup must not be able to
// smuggle markup or code in. Free text stays (views escape it); every other
// field has to be a number or a plain identifier.
const STORAGE_KEYS={il_weights:'map',il_weight_reps:'map',il_failstreaks:'map',il_history:'list',il_customworkouts:'list',il_bodyweight:'list',
  il_swaps:'object',il_activesession:'object',il_settings:'object',il_profile:'object',il_nextDay:'value',il_blockStart:'number',il_blockIdx:'number',
  il_custom_ex:'list',il_ex_notes:'texts',
  il_wup_goal:'raw',il_wup_week:'raw',il_wup_anchor:'raw'};
const FREE_TEXT=new Set(['name','notes','dayLabel','blockLabel','cues']);
const NUMERIC=new Set(['repRange','wupTargetReps','target','planned','duration','kg','start','saved','restEnd','startWeight','baseWeight','baseReps',
  'weight','reps','createdAt','restSeconds','_lastRestSeconds','progressionPct','freq','blockIdx']);
const isPlain=s=>!/[<>"'`&\\]/.test(s);
function cleanNumber(v){
  if(v===null||v===''||typeof v==='number')return v;
  return typeof v==='string'&&/^\d+([.,]\d*)?$/.test(v)?v:'';
}
function cleanValue(v,key){
  if(Array.isArray(v))return v.map(x=>cleanValue(x,key));
  if(v&&typeof v==='object'){
    return Object.fromEntries(Object.entries(v).filter(([k])=>isPlain(k)).map(([k,x])=>[k,cleanValue(x,k)]));
  }
  // `sets` is a list in history but a count in a running session
  if(NUMERIC.has(key)||key==='sets')return cleanNumber(v);
  if(typeof v==='string'&&!FREE_TEXT.has(key)&&!isPlain(v))return'';
  return v;
}
// Backup contents {key: raw localStorage string} → same shape, safe to store.
// Throws when a value isn't what its key requires.
function sanitizeStorage(storage){
  const out={};
  for(const[k,raw]of Object.entries(storage)){
    const kind=Object.hasOwn(STORAGE_KEYS,k)?STORAGE_KEYS[k]:null;
    if(!kind||typeof raw!=='string')continue;
    if(kind==='raw'){if(/^[\w-]+$/.test(raw))out[k]=raw;continue;}
    const v=JSON.parse(raw);
    const isObj=v!==null&&typeof v==='object'&&!Array.isArray(v);
    if(kind==='list'?!Array.isArray(v):kind==='map'||kind==='object'||kind==='texts'?!isObj:kind==='number'?typeof v!=='number':typeof v!=='string')throw new Error('bad '+k);
    if(kind==='texts'){ // free text by free-text name; views escape both
      out[k]=JSON.stringify(Object.fromEntries(Object.entries(v).filter(([,x])=>typeof x==='string')));
      continue;
    }
    out[k]=JSON.stringify(kind==='map'
      ?Object.fromEntries(Object.entries(v).filter(([id,n])=>isPlain(id)&&Number.isFinite(Number(n))).map(([id,n])=>[id,Number(n)]))
      :cleanValue(v,k));
  }
  return out;
}

// Epley estimate
function est1RM(weight,reps){return Math.round(weight*(1+reps/30));}

// Best estimated one-rep max among sets, unrounded kg (0 when nothing to estimate from)
function bestEst1RM(sets){
  return Math.max(0,...(sets||[]).map(s=>{
    const w=parseFloat(s.weight)||0,r=parseInt(s.reps)||0;
    return w>0&&r>0?w*(1+r/30):0;
  }));
}

// Warm-up sets towards a working weight, as numbers in the user's unit.
// Light weights need none; steps that round to the same load are dropped.
function warmupSets(kg,unit,dumbbell){
  if(!(kg>=20))return[];
  const total=toUnit(kg,unit),gym=gymWeights(unit,dumbbell);
  const out=[];
  [[40,8],[60,5],[80,3]].forEach(([pct,reps])=>{
    const weight=gym.nearest(total*pct/100);
    if(weight>0&&weight<total&&!out.some(s=>s.weight===weight))out.push({pct,reps,weight});
  });
  return out;
}

// Moments for the coming workout reminders. days: 0 = Monday … 6 = Sunday.
// Today is left out once a workout is done or the time has passed.
function reminderTimes(days,time,now,trainedToday,weeks=4){
  const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(time||'');
  if(!m||!Array.isArray(days))return[];
  const out=[];
  for(let i=0;i<weeks*7;i++){
    const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i,+m[1],+m[2]);
    if(!days.includes((d.getDay()+6)%7)||d<=now||(i===0&&trainedToday))continue;
    out.push(d);
  }
  return out;
}

// Search that ignores case and accents; every word must be found somewhere.
function foldText(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
function matchesSearch(query,...texts){
  const hay=foldText(texts.join(' '));
  return foldText(query).split(/\s+/).every(w=>hay.includes(w));
}

// Plates per side for a barbell load. Returns null if total < bar.
function plateBreakdown(total,barWeight,plateSizes){
  const sizes=plateSizes||[25,20,15,10,5,2.5,1.25];
  const perSide=(total-barWeight)/2;
  if(perSide<0)return null;
  const plates=[];
  let rem=perSide;
  for(const p of sizes){
    while(rem>=p-1e-9){plates.push(p);rem=Math.round((rem-p)*100)/100;}
  }
  return{perSide,plates,remainder:rem};
}

// Where the plates of one side go in the barbell picture: x = distance from the
// collar, heaviest innermost. Many plates get thinner so they stay on the sleeve.
function plateLayout(plates,sizes,sleeve){
  const all=sizes||[25,20,15,10,5,2.5,1.25],max=all[0],gap=1.5;
  const shown=plates.slice(0,14); // over 700 kg: the picture is full
  const natural=shown.map(p=>11+9*Math.sqrt(p/max));
  const sum=natural.reduce((a,b)=>a+b,0),room=sleeve-gap*shown.length;
  const scale=sum>room?room/sum:1;
  let x=0;
  return shown.map((p,i)=>{
    const w=natural[i]*scale,at=x;
    x+=w+gap;
    return{p,x:at,w,h:p>=max*0.4?100-(1-p/max)*30:34+p/max*100};
  });
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={toUnit,weightNum,weightText,typedToKg,weightField,bestEst1RM,warmupSets,reminderTimes,matchesSearch,WEIGHT_STEP,computeStartWeight,getWeekReps,est1RM,plateBreakdown,plateLayout,shouldRestAlert,isoWeekNumber,heatmapWeeks,tipLeft,matchExerciseNames,exerciseKey,exerciseSummaries,nextCycleReps,moreReps,lessReps,repsToLog,setState,effectiveWupWeek,progressionReps,workingWeightAfterSet,dailyPhraseIndex,countBlockSessions,nextDayFromHistory,deriveBlockStart,parseCSV,sessionImportKey,normalizeDecimal,scaleWeightForReps,nextFailStreak,topWeight,isBetterSet,earnedIncrease,parseWeight,localDateKey,linkExercise,sanitizeStorage,cleanValue};
}
