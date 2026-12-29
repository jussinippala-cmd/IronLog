// Which workout the home page suggests: the whole app runs here against a stand-in page.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const FILES = ['logic', 'sounds', 'data', 'platform', 'extras', 'settings', 'app'];
const SRC = FILES.map(f => readFileSync(new URL(`../${f}.js`, import.meta.url), 'utf8')).join('\n');
const SCRIPT = new vm.Script(SRC + `
;ask=async()=>true;
globalThis.app={A,BLOCKS:()=>BLOCKS,run:code=>eval(code)};`);

// `store` outlives an app, as the phone's storage does: a second open() is a cold start
function open(store, clock = {now: Date.parse('2026-01-05T10:00:00Z')}) {
  const byId = {};
  const el = () => ({
    innerHTML: '', textContent: '', style: {}, dataset: {}, classList: {add() {}, remove() {}, toggle() {}, contains: () => false},
    setAttribute() {}, getAttribute: () => null, appendChild() {}, remove() {}, focus() {}, addEventListener() {},
    contains: () => false, querySelector: () => el(), querySelectorAll: () => [], getContext: () => null
  });
  byId.app = el();
  const methods = {
    getItem: k => Object.hasOwn(store, k) ? store[k] : null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  };
  const localStorage = new Proxy(store, {get: (s, k) => methods[k] || s[k]});
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [clock.now])); }
    static now() { return clock.now; }
  }
  const ctx = {
    console, localStorage, Date: FakeDate, navigator: {}, location: {reload() {}},
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, scrollTo() {}, addEventListener() {},
    MutationObserver: class { observe() {} },
    matchMedia: () => ({matches: false, addEventListener() {}}),
    document: {
      documentElement: el(), body: el(), head: el(), activeElement: null, visibilityState: 'visible', hidden: false,
      getElementById: id => byId[id] || null, createElement: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}
    }
  };
  ctx.window = ctx;
  SCRIPT.runInNewContext(ctx);
  const {A, run, BLOCKS} = ctx.app;
  const html = () => byId.app.innerHTML;
  const api = {
    A, run, BLOCKS, html, clock,
    // What the user sees: the big card, its start button and the badge in the list must agree
    suggested() {
      run("navigate('home')");
      const button = html().match(/class="btn-primary" onclick="startWorkout\('(\w)'\)"/)[1];
      const cards = html().split('class="card day-card"').slice(1);
      const badges = cards.filter(c => c.includes('class="badge"')).map(c => c.match(/startWorkout\('(\w)'\)/)[1]);
      const title = html().match(/class="next-day">([^<]*)</)[1];
      const day = BLOCKS()[A.blockIdx].days.find(d => d.id === button);
      assert.deepEqual(badges, [button]);
      assert.ok(title.includes(day.label), `${title} / ${day.label}`);
      return button;
    },
    start(id) { run(`startWorkout('${id}')`); assert.equal(A.view, 'workout'); },
    tick(all = true) {
      const list = all ? A.sessionExercises : A.sessionExercises.slice(0, 1);
      list.forEach(ex => A.sessionSets[ex.id].forEach((s, i) => {
        if (all || !i) A.sessionSets[ex.id][i] = {...s, reps: '10', weight: '20', done: true};
      }));
      run('persistSession()');
    },
    finish() { clock.now += 36e5; api.tick(); run('finishWorkout()'); },
    quit(counted) {
      clock.now += 36e5; api.tick(false);
      byId['quit-count-cb'] = {checked: counted};
      run('confirmQuit()');
      delete byId['quit-count-cb'];
    },
    finishFree(counted) {
      run("startFreeWorkout(['lib_bench'])"); api.finish();
      byId['free-count-cb'] = {checked: counted};
      run('confirmFreeWorkout()');
      delete byId['free-count-cb'];
    }
  };
  return api;
}
const profile = (freq, sex = 'male') => ({il_profile: JSON.stringify({freq, sex, mode: 'program'}), il_settings: '{"lang":"en"}'});
const DAY = 864e5;

test('every program: the days take turns through all blocks, also over cold starts', () => {
  for (const sex of ['male', 'female']) for (const freq of [2, 3, 4, 5]) {
    const store = profile(freq, sex);
    let app = open(store);
    const ids = app.BLOCKS()[0].days.map(d => d.id), rounds = freq * 2 * app.BLOCKS().length;
    assert.ok(app.BLOCKS().every(b => b.days.map(d => d.id).join() === ids.join()));
    for (let i = 0; i < rounds + 3; i++) {
      const where = `${sex} ${freq} days, workout ${i + 1}`;
      assert.equal(app.suggested(), ids[i % ids.length], where);
      assert.equal(app.A.blockIdx, Math.floor(i / (freq * 2)) % app.BLOCKS().length, where);
      app.start(ids[i % ids.length]);
      app.finish();
      assert.equal(app.A.view, 'complete');
      assert.equal(app.suggested(), ids[(i + 1) % ids.length], where);
      app.clock.now += 2 * DAY;
      if (i % 2) app = open(store, app.clock);
    }
  }
});

test('looking at a workout and leaving it does not change the suggestion', async () => {
  for (const freq of [2, 3, 4, 5]) {
    const app = open(profile(freq));
    app.start('A'); app.finish();
    assert.equal(app.suggested(), 'B');
    for (const {id} of app.BLOCKS()[0].days) {
      app.start(id);
      await app.run('cancelWorkout()');
      assert.equal(app.A.view, 'home');
      assert.equal(app.suggested(), 'B', `${freq} days, opened ${id}`);
    }
  }
});

test('leaving a workout that came back after a cold start keeps the suggestion', async () => {
  const store = profile(3);
  let app = open(store);
  app.start('A'); app.finish();
  app.start('A');
  app = open(store, app.clock);
  assert.equal(app.A.view, 'workout');
  await app.run('cancelWorkout()');
  assert.equal(app.suggested(), 'B');
});

test('a workout quit halfway moves on only when it is counted', () => {
  for (const [opened, counted, next] of [['A', true, 'B'], ['A', false, 'B'], ['B', true, 'C'], ['B', false, 'B'], ['C', true, 'A'], ['C', false, 'B']]) {
    const store = profile(3), app = open(store);
    app.start('A'); app.finish();
    app.start(opened); app.quit(counted);
    const where = `opened ${opened}, counted ${counted}`;
    assert.equal(app.suggested(), next, where);
    assert.equal(open(store, app.clock).suggested(), next, where + ', reopened');
  }
});

test('free workouts: only a counted one takes the turn of the suggested day', async () => {
  const app = open(profile(3));
  app.start('A'); app.finish();
  app.start('C'); await app.run('cancelWorkout()');
  app.finishFree(false);
  assert.equal(app.suggested(), 'B');
  app.start('A'); await app.run('cancelWorkout()');
  app.finishFree(true);
  assert.equal(app.suggested(), 'C');
});

test('a workout forgotten open is counted, and the next day is suggested', () => {
  const store = profile(3);
  let app = open(store);
  app.start('A'); app.tick(false);
  app.clock.now += DAY;
  app = open(store, app.clock);
  assert.equal(app.A.view, 'home');
  assert.equal(app.suggested(), 'B');
});

test('deleting a workout gives its turn back', async () => {
  const run = (...steps) => async (freq = 3) => {
    const app = open(profile(freq));
    for (const s of steps) {
      if (typeof s === 'number') await app.run(`deleteSession(${s})`);
      else if (s === 'free') app.finishFree(true);
      else if (s === 'skip') { app.start('A'); app.quit(false); }
      else { app.start(s[0]); if (s[1]) app.quit(true); else app.finish(); }
      app.clock.now += DAY;
    }
    return app.suggested();
  };
  assert.equal(await run('A', 'B?', 1)(2), 'B', 'two days: B tried and deleted, A is not next again');
  assert.equal(await run('A', 0)(), 'A', 'the only one');
  assert.equal(await run('A', 'B', 'C', 2)(), 'C', 'the latest');
  assert.equal(await run('A', 'B', 'C', 0)(), 'A', 'an older one changes nothing');
  assert.equal(await run('A', 'free', 1)(), 'B', 'a counted free one');
  assert.equal(await run('A', 'skip', 1)(), 'B', 'one that was not counted');
  assert.equal(await run('A', 'B', 'A', 'B', 3)(2), 'A', 'the block has changed: the new one starts from its first day');
});

test('a turn left wrong by an earlier version is put right at launch', () => {
  const store = profile(2), app = open(store);
  app.start('A'); app.quit(true);
  store.il_nextDay = '"A"';
  assert.equal(open(store, app.clock).suggested(), 'B');
});

test('random use: always the day after the last counted one, whatever was opened in between', async () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  for (const freq of [2, 3, 4, 5]) {
    const store = profile(freq);
    let app = open(store), next = 'A';
    const before = {}; // the turn before each workout
    const ids = app.BLOCKS()[0].days.map(d => d.id), after = id => ids[(ids.indexOf(id) + 1) % ids.length];
    for (let i = 0; i < 120; i++) {
      const id = ids[rnd(ids.length)], what = rnd(9), turn = next;
      if (what === 0) { app.start(id); app.finish(); next = after(id); }
      else if (what === 1) { app.start(id); await app.run('cancelWorkout()'); }
      else if (what === 2) { app.start(id); app.quit(true); next = after(id); }
      else if (what === 3) { app.start(id); app.quit(false); }
      else if (what === 4) app.finishFree(false);
      else if (what === 5) { app.finishFree(true); next = after(next); }
      else if (what === 6) { app.start(id); app = open(store, app.clock); await app.run('cancelWorkout()'); }
      else if (what === 7 && app.A.history.length) {
        // The latest one deleted: back to the turn before it. When nothing else in the block
        // tells that, the deleted day itself is next.
        const last = app.A.history.at(-1), start = JSON.parse(store.il_blockStart);
        const inBlock = h => h.blockId !== 'free' && !h.uncounted && Date.parse(h.date) > start;
        if (inBlock(last)) {
          const known = app.A.history.slice(0, -1).some(h => inBlock(h) && ids.includes(h.dayId));
          next = known ? before[last.id] : last.dayId === 'free' ? ids[(ids.indexOf(next) + ids.length - 1) % ids.length] : last.dayId;
        }
        await app.run(`deleteSession(${app.A.history.length - 1})`);
      }
      else app = open(store, app.clock);
      if (what !== 7 && app.A.history.length) before[app.A.history.at(-1).id] ??= turn;
      assert.equal(app.suggested(), next, `${freq} days, step ${i}, action ${what} on ${id}`);
      app.clock.now += DAY / 2;
    }
  }
});

test('program page: every exercise has a button that opens its instructions', () => {
  const app = open(profile(3));
  for (let b = 0; b < app.BLOCKS().length; b++) {
    app.run(`setPreviewBlock(${b});navigate('program')`);
    for (const ex of app.BLOCKS()[b].days.flatMap(d => d.exercises))
      assert.ok(app.html().includes(`onclick="openDemo('${ex.libId}')"`), ex.libId);
  }
});
