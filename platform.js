// ═══════════════════════════════════════════════════════════════════
// PLATFORM — the only file that talks to the phone. In a browser the same
// functions fall back to web behaviour (or do nothing).
// ═══════════════════════════════════════════════════════════════════
const REST_ID=1001;
// The phone's alarm rings this much after the rest ends. If the app is awake, it rings
// first and cancels this one; if not, the phone always rings. No gap between the two.
const REST_GRACE=1000;
// Android never changes the sound of an existing channel, so each sound has its own.
// Only the chosen one is kept; 'rest' is the channel of versions up to 1.0.2.
const restChannel=sound=>'rest_'+sound;
const REMINDER_IDS=Array.from({length:28},(_,i)=>3000+i);
const MIRROR={path:'rautaloki-mirror.json',directory:'DATA'};

function createPlatform(cap){
  const native=!!(cap&&cap.isNativePlatform&&cap.isNativePlatform());
  const plugin=name=>native?cap.registerPlugin(name):null;
  const LN=plugin('LocalNotifications'),FS=plugin('Filesystem'),Share=plugin('Share'),
    Awake=plugin('KeepAwake'),Lock=plugin('LockScreen'),App=plugin('App');
  const quiet=async f=>{try{return await f();}catch(e){console.warn('platform',e&&e.message);return undefined;}};

  // Rest-alarm calls run one at a time; `turn` tells a waiting call it is outdated.
  let turn=0,queue=Promise.resolve(),wakeLock=null;
  const inTurn=f=>(queue=queue.then(()=>quiet(f)));

  const p={
    native,
    restAlarmSet:false, // the phone will alert even if the app is asleep

    // askExact() is called when exact alarms are off; true opens the phone's setting.
    scheduleRest(endMs,{title,body,channel,sound,sounds,askExact}){
      if(!native)return Promise.resolve();
      const mine=++turn;
      p.restAlarmSet=false;
      return inTurn(async()=>{
        if(mine!==turn)return;
        let perm=await LN.checkPermissions();
        if(perm.display!=='granted'&&perm.display!=='denied')perm=await LN.requestPermissions();
        if(perm.display!=='granted'||mine!==turn)return;
        let exact=(await LN.checkExactNotificationSetting()).exact_alarm==='granted';
        if(!exact&&await askExact())exact=(await LN.changeExactNotificationSetting()).exact_alarm==='granted';
        for(const id of['rest',...sounds.filter(s=>s!==sound).map(restChannel)])await quiet(()=>LN.deleteChannel({id}));
        await LN.createChannel({id:restChannel(sound),name:channel,importance:4,visibility:1,vibration:true,sound:`rest_${sound}.wav`});
        if(mine!==turn||endMs<=Date.now())return;
        await LN.schedule({notifications:[{
          id:REST_ID,title,body,channelId:restChannel(sound),autoCancel:true,isExactNotification:exact,
          schedule:{at:new Date(endMs+REST_GRACE),allowWhileIdle:true}
        }]});
        if(mine===turn)p.restAlarmSet=true;
      });
    },
    // Can the phone ring on time while asleep? null = not known (browser, error)
    async exactAlarms(){
      if(!native)return null;
      const r=await quiet(()=>LN.checkExactNotificationSetting());
      return r?r.exact_alarm==='granted':null;
    },
    async openExactAlarms(){if(native)await quiet(()=>LN.changeExactNotificationSetting());},
    cancelRest(){
      if(!native)return Promise.resolve();
      turn++;
      p.restAlarmSet=false;
      return inTurn(async()=>{
        await LN.cancel({notifications:[{id:REST_ID}]});
        await LN.removeAllDeliveredNotifications();
      });
    },

    // Replaces all planned reminders. Resolves false when there is nothing to
    // plan or notifications are not allowed.
    async setReminders(times,{title,body,channel}){
      if(!native)return false;
      let ok=false;
      await inTurn(async()=>{
        await LN.cancel({notifications:REMINDER_IDS.map(id=>({id}))});
        if(!times.length)return;
        let perm=await LN.checkPermissions();
        if(perm.display!=='granted'&&perm.display!=='denied')perm=await LN.requestPermissions();
        if(perm.display!=='granted')return;
        // Without exact alarms Android may be up to an hour late. Use them if the
        // rest timer already got the permission; a reminder alone doesn't ask for it.
        const exact=(await LN.checkExactNotificationSetting()).exact_alarm==='granted';
        await LN.createChannel({id:'reminder',name:channel,importance:3,visibility:1});
        await LN.schedule({notifications:times.slice(0,REMINDER_IDS.length).map((at,i)=>(
          {id:REMINDER_IDS[i],title,body,channelId:'reminder',autoCancel:true,isExactNotification:exact,schedule:{at,allowWhileIdle:true}}))});
        ok=true;
      });
      return ok;
    },

    // Resolves true once the file was handed over, false if cancelled or failed.
    async saveFile(name,text,mime){
      if(native){
        return await quiet(async()=>{
          const{uri}=await FS.writeFile({path:name,data:text,directory:'CACHE',encoding:'utf8'});
          await Share.share({title:name,files:[uri]});
          return true;
        })||false;
      }
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([text],{type:mime}));
      a.download=name;
      a.click();
      URL.revokeObjectURL(a.href);
      return true;
    },

    async keepAwake(on){
      if(native)return quiet(()=>on?Awake.keepAwake():Awake.allowSleep());
      return quiet(async()=>{
        if(on){if('wakeLock'in navigator)wakeLock=await navigator.wakeLock.request('screen');}
        else if(wakeLock){const w=wakeLock;wakeLock=null;await w.release();}
      });
    },

    // Show the app over the lock screen (a browser can't).
    async showOverLock(on){if(native)await quiet(()=>Lock.setVisible({on:!!on}));},

    // Second copy of the saved data in the app's own files.
    async writeMirror(data){
      if(native)await quiet(()=>FS.writeFile({...MIRROR,data:JSON.stringify(data),encoding:'utf8'}));
    },
    async readMirror(){
      if(!native)return null;
      try{return JSON.parse((await FS.readFile({...MIRROR,encoding:'utf8'})).data);}catch{return null;}
    },
    async clearMirror(){if(native)await quiet(()=>FS.deleteFile(MIRROR));},

    // Version of the installed app, e.g. "1.0.2"; null in a browser.
    async appVersion(){
      if(!native)return null;
      const info=await quiet(()=>App.getInfo());
      return(info&&info.version)||null;
    },

    onBack(fn){if(native)quiet(()=>App.addListener('backButton',fn));},
    minimize(){if(native)quiet(()=>App.minimizeApp());}
  };
  return p;
}

if(typeof module!=='undefined'&&module.exports)module.exports={createPlatform,REST_GRACE};
