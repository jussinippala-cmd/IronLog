import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {createPlatform, REST_GRACE} = createRequire(import.meta.url)('../platform.js');

function fake({notif = 'granted', exact = 'granted', share, prompt} = {}) {
  const log = [], files = {};
  let state = notif;
  const plugins = {
    LocalNotifications: {
      checkPermissions: async () => ({display: state}),
      requestPermissions: async () => { log.push('askNotif'); if (prompt) await prompt; if (state === 'prompt') state = 'granted'; return {display: state}; },
      checkExactNotificationSetting: async () => ({exact_alarm: exact}),
      changeExactNotificationSetting: async () => { log.push('exactSettings'); return {exact_alarm: exact}; },
      createChannel: async c => { log.push('channel:' + c.importance); if (c.sound) log.push('sound:' + c.id + ':' + c.sound); },
      deleteChannel: async c => { log.push('delete:' + c.id); },
      schedule: async o => { log.push(o.notifications[0]); },
      cancel: async () => { log.push('cancel'); },
      removeAllDeliveredNotifications: async () => {},
    },
    Filesystem: {
      writeFile: async o => { files[o.directory + '/' + o.path] = o.data; return {uri: 'file://' + o.path}; },
      readFile: async o => { const d = files[o.directory + '/' + o.path]; if (d === undefined) throw new Error('missing'); return {data: d}; },
      deleteFile: async o => { delete files[o.directory + '/' + o.path]; },
    },
    Share: {share: share || (async o => { log.push(o); return {}; })},
    KeepAwake: {keepAwake: async () => log.push('awake'), allowSleep: async () => log.push('sleep')},
    LockScreen: {setVisible: async o => log.push('lock:' + o.on)},
    App: {getInfo: async () => ({version: '1.2.3', build: '9'}), addListener: async () => {}, minimizeApp: async () => log.push('min')},
  };
  return {cap: {isNativePlatform: () => true, registerPlugin: n => plugins[n]}, log, files};
}
const opts = {title: 'T', body: 'B', channel: 'C', sound: 'bell', sounds: ['beep', 'bell', 'horn'], askExact: () => false};
const scheduled = log => log.filter(x => x && x.schedule);

test('rest alarm is exact, high priority and allowed while idle', async () => {
  const {cap, log} = fake(); const p = createPlatform(cap);
  const end = Date.now() + 60000;
  await p.scheduleRest(end, opts);
  const [n] = scheduled(log);
  assert.equal(n.schedule.at.getTime(), end + REST_GRACE);
  assert.equal(n.schedule.allowWhileIdle, true);
  assert.equal(n.isExactNotification, true);
  assert.ok(log.includes('channel:4'));
  assert.ok(log.includes('sound:rest_bell:rest_bell.wav'));
  assert.deepEqual(log.filter(x => String(x).startsWith('delete:')), ['delete:rest', 'delete:rest_beep', 'delete:rest_horn']);
  assert.equal(n.channelId, 'rest_bell');
  assert.equal(p.restAlarmSet, true);
});

test('skipping while the permission dialog is open leaves no alarm', async () => {
  let answer; const prompt = new Promise(r => { answer = r; });
  const {cap, log} = fake({notif: 'prompt', prompt}); const p = createPlatform(cap);
  const s = p.scheduleRest(Date.now() + 60000, opts);
  const c = p.cancelRest();
  answer(); await s; await c;
  assert.equal(scheduled(log).length, 0);
  assert.equal(p.restAlarmSet, false);
});

test('restarting a rest leaves only the newest alarm as the last one', async () => {
  const {cap, log} = fake(); const p = createPlatform(cap);
  const a = Date.now() + 60000;
  await Promise.all([p.scheduleRest(a, opts), p.scheduleRest(a + 15000, opts)]);
  assert.equal(scheduled(log).at(-1).schedule.at.getTime(), a + 15000 + REST_GRACE);
});

test('declined exact alarms: settings not opened, inexact alarm used', async () => {
  const {cap, log} = fake({exact: 'denied'}); const p = createPlatform(cap);
  await p.scheduleRest(Date.now() + 60000, opts);
  assert.equal(log.includes('exactSettings'), false);
  assert.equal(scheduled(log)[0].isExactNotification, false);
});

test('accepted exact alarm question opens the settings once', async () => {
  const {cap, log} = fake({exact: 'denied'}); const p = createPlatform(cap);
  await p.scheduleRest(Date.now() + 60000, {...opts, askExact: () => true});
  assert.equal(log.filter(x => x === 'exactSettings').length, 1);
});

test('exact alarm question may be answered later; no means no settings', async () => {
  const {cap, log} = fake({exact: 'denied'}); const p = createPlatform(cap);
  await p.scheduleRest(Date.now() + 60000, {...opts, askExact: async () => false});
  assert.equal(log.includes('exactSettings'), false);
  assert.equal(scheduled(log)[0].isExactNotification, false);
});

test('denied notifications: no alarm, app told so', async () => {
  const {cap, log} = fake({notif: 'denied'}); const p = createPlatform(cap);
  await p.scheduleRest(Date.now() + 60000, opts);
  assert.equal(scheduled(log).length, 0);
  assert.equal(p.restAlarmSet, false);
});

test('export: true when shared, false when cancelled', async () => {
  const ok = fake();
  assert.equal(await createPlatform(ok.cap).saveFile('a.json', '{}', 'application/json'), true);
  assert.deepEqual(ok.log.at(-1).files, ['file://a.json']);
  const no = fake({share: async () => { throw new Error('Share canceled'); }});
  assert.equal(await createPlatform(no.cap).saveFile('a.json', '{}', 'application/json'), false);
});

test('mirror: round trip, cleared, broken file ignored', async () => {
  const {cap, files} = fake(); const p = createPlatform(cap);
  assert.equal(await p.readMirror(), null);
  await p.writeMirror({il_history: '[]'});
  assert.deepEqual(await p.readMirror(), {il_history: '[]'});
  files[Object.keys(files)[0]] = '{"il_his';
  assert.equal(await p.readMirror(), null);
  await p.writeMirror({a: '1'}); await p.clearMirror();
  assert.equal(await p.readMirror(), null);
});

test('plugin errors never reach the app', async () => {
  const cap = {isNativePlatform: () => true, registerPlugin: () => new Proxy({}, {get: () => async () => { throw new Error('x'); }})};
  const p = createPlatform(cap);
  await p.scheduleRest(Date.now() + 1000, opts); await p.cancelRest(); await p.writeMirror({}); await p.clearMirror(); await p.keepAwake(true); await p.showOverLock(true);
  assert.equal(await p.saveFile('a', 'b', 'c'), false);
});

test('workout over the lock screen: switched on and off', async () => {
  const {cap, log} = fake(); const p = createPlatform(cap);
  await p.showOverLock(true); await p.showOverLock(false);
  assert.deepEqual(log, ['lock:true', 'lock:false']);
});

test('installed version: from the phone, null in a browser or on error', async () => {
  assert.equal(await createPlatform(fake().cap).appVersion(), '1.2.3');
  assert.equal(await createPlatform(undefined).appVersion(), null);
  const broken = {isNativePlatform: () => true, registerPlugin: () => ({getInfo: async () => { throw new Error('x'); }})};
  assert.equal(await createPlatform(broken).appVersion(), null);
});

test('without Capacitor nothing native is used', async () => {
  const p = createPlatform(undefined);
  assert.equal(p.native, false);
  await p.scheduleRest(Date.now() + 1000, opts); await p.cancelRest(); await p.writeMirror({}); await p.showOverLock(true);
  assert.equal(await p.readMirror(), null);
  assert.equal(p.restAlarmSet, false);
});

test('reminders replace the old ones; exact only if already allowed, never asked', async () => {
  const ok = fake();
  await createPlatform(ok.cap).setReminders([new Date(Date.now() + 1e6)], opts);
  assert.equal(scheduled(ok.log)[0].isExactNotification, true);
  const {cap, log} = fake({exact: 'denied'}); const p = createPlatform(cap);
  const at = [new Date(Date.now() + 1e6), new Date(Date.now() + 2e6)];
  assert.equal(await p.setReminders(at, opts), true);
  assert.equal(log[0], 'cancel');
  const [n] = scheduled(log);
  assert.equal(n.schedule.at, at[0]);
  assert.equal(n.isExactNotification, false);
  assert.notEqual(n.id, 1001);
  assert.equal(log.includes('exactSettings'), false);
});

test('reminders: false when notifications are denied or nothing is planned', async () => {
  const no = fake({notif: 'denied'});
  assert.equal(await createPlatform(no.cap).setReminders([new Date(Date.now() + 1e6)], opts), false);
  assert.equal(scheduled(no.log).length, 0);
  const off = fake();
  assert.equal(await createPlatform(off.cap).setReminders([], opts), false);
  assert.deepEqual(off.log, ['cancel']);
});

test('exact alarm permission: known on the phone, null in a browser or on error', async () => {
  assert.equal(await createPlatform(fake().cap).exactAlarms(), true);
  assert.equal(await createPlatform(fake({exact: 'denied'}).cap).exactAlarms(), false);
  assert.equal(await createPlatform(undefined).exactAlarms(), null);
});
