import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const ctx = {console, localStorage: {getItem: () => null}, navigator: {}};
const {generateBlocks, gens, AB_SWAPS, SMALL_EX} = vm.runInNewContext(`${read('logic.js')}\n${read('data.js')}
;({generateBlocks, AB_SWAPS, SMALL_EX, gens: {2: gen2Day, 3: gen3Day, 4: gen4Day, 5: gen5Day}})`, ctx);
const sets = d => d.exercises.reduce((n, e) => n + e.sets, 0);

test('ready-made programs: abs every week, and no workout gets longer for it', () => {
  for (const sex of ['male', 'female']) for (const freq of [2, 3, 4, 5]) {
    const plain = gens[freq](sex === 'female'), blocks = generateBlocks({freq, sex});
    assert.equal(AB_SWAPS[sex][freq].length, plain.length);
    blocks.forEach((b, i) => {
      const where = `${sex} ${freq} days, block ${b.id}`;
      const abs = b.days.flatMap(d => d.exercises).filter(e => e.muscle === 'Abs');
      assert.equal(abs.length, freq < 4 ? 1 : 2, where);
      b.days.forEach((d, j) => {
        assert.equal(d.exercises.length, plain[i].days[j].exercises.length, where);
        assert.ok(sets(d) <= sets(plain[i].days[j]), where);
        assert.equal(new Set(d.exercises.map(e => e.id)).size, d.exercises.length, where);
      });
    });
  }
});

test('shorter workouts: one or two small exercises less, main lifts and abs stay, no muscle left out', () => {
  for (const sex of ['male', 'female']) for (const freq of [2, 3, 4, 5]) {
    const full = generateBlocks({freq, sex}), short = generateBlocks({freq, sex}, true);
    short.forEach((b, i) => {
      const where = `${sex} ${freq} days, block ${b.id}`;
      const muscles = x => [...new Set(x.days.flatMap(d => d.exercises.map(e => e.muscle)))].sort().join();
      assert.equal(muscles(b), muscles(full[i]), where);
      b.days.forEach((d, j) => {
        const was = full[i].days[j].exercises, ids = d.exercises.map(e => e.id);
        const less = was.length - ids.length;
        assert.ok(less === 1 || less === 2, where);
        assert.equal(ids[0], was[0].id, where);
        assert.ok(was.filter(e => !ids.includes(e.id)).every(e => SMALL_EX.has(e.libId)), where);
      });
    });
  }
});
