import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = new URL('../', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root), 'utf8');
const {LIBRARY, ANIMATIONS, T} = vm.runInNewContext(`${read('logic.js')}\n${read('data.js')}\n;({LIBRARY,ANIMATIONS,T})`, {console, localStorage: {getItem: () => null}, navigator: {}});

test('every library exercise has an animation, and every animation a video', () => {
  const ids = Object.values(LIBRARY).flat().map(e => e.id).sort();
  assert.deepEqual(Object.keys(ANIMATIONS).sort().join(), ids.join());
  for (const id of ids) assert.ok(fs.statSync(new URL(`animations/${id}.webm`, root)).size > 10000, id);
});

test('muscles shown with the animations are named in both languages', () => {
  for (const [id, a] of Object.entries(ANIMATIONS)) {
    assert.ok(a.main.length, id);
    for (const m of [...a.main, ...a.also]) for (const lang of ['en', 'fi']) assert.ok(T[lang]['mus_' + m], `${lang} ${m}`);
  }
});
