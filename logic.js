// ═══════════════════════════════════════════════════════════════════
// PURE LOGIC — no DOM, no localStorage. Shared by app.js and tests/.
// ═══════════════════════════════════════════════════════════════════
function roundToHalf(w){return Math.round(w/0.5)*0.5;}

// Starting weight for a session set, given last saved weight and progression state.
// Priority: deload week > fail-streak deload (-10%) > progression bump (+pct%) > last weight.
function computeStartWeight(lastWeight,{deload=false,failStreak=0,bump=false,pct=2.5}={}){
  if(!lastWeight)return"";
  if(deload)return String(roundToHalf(lastWeight*0.6));
  if(failStreak>=2)return String(roundToHalf(lastWeight*0.9));
  if(bump)return String(roundToHalf(lastWeight*(1+pct/100)));
  return String(lastWeight);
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

// Reps every set needs before the weight goes up: the reps the session asked
// for, kept inside the exercise's current rep range (ranges differ by block).
// History saved before targets were stored falls back to the top of the range.
function progressionReps(target,repRange){
  const[lo,hi]=repRange;
  return target?Math.max(lo,Math.min(target,hi)):hi;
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

// Epley estimate
function est1RM(weight,reps){return Math.round(weight*(1+reps/30));}

// Plates per side for a barbell load. Returns null if total < bar.
function plateBreakdown(total,barWeight,plateSizes){
  const sizes=plateSizes||[25,20,15,10,5,2.5,1.25,0.5];
  const perSide=(total-barWeight)/2;
  if(perSide<0)return null;
  const plates=[];
  let rem=perSide;
  for(const p of sizes){
    while(rem>=p-1e-9){plates.push(p);rem=Math.round((rem-p)*100)/100;}
  }
  return{perSide,plates,remainder:rem};
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={roundToHalf,computeStartWeight,getWeekReps,est1RM,plateBreakdown,shouldRestAlert,isoWeekNumber,tipLeft,matchExerciseNames,exerciseKey,nextCycleReps,moreReps,lessReps,repsToLog,setState,effectiveWupWeek,progressionReps,workingWeightAfterSet,dailyPhraseIndex,countBlockSessions,deriveBlockStart,parseCSV,sessionImportKey,normalizeDecimal};
}
