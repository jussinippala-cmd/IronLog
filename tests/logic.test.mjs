import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../logic.js');
const {computeStartWeight, getWeekReps, est1RM, plateBreakdown, plateLayout, shouldRestAlert, isoWeekNumber, tipLeft, matchExerciseNames, exerciseKey, nextCycleReps, dailyPhraseIndex} = require('../logic.js');

test('computeStartWeight: no previous weight → empty string', () => {
  assert.equal(computeStartWeight(null, {}), '');
  assert.equal(computeStartWeight(0, {bump: true}), '');
});

test('computeStartWeight: deload week takes priority (60%)', () => {
  assert.equal(computeStartWeight(100, {deload: true, failStreak: 3, bump: true}), '60');
});

test('computeStartWeight: two fails → 10% deload', () => {
  assert.equal(computeStartWeight(100, {failStreak: 2}), '90');
  assert.equal(computeStartWeight(100, {failStreak: 1}), '100');
});

test('computeStartWeight: bump adds progression pct, rounded to a loadable weight', () => {
  assert.equal(computeStartWeight(100, {bump: true, pct: 2.5}), '102.5');
  assert.equal(computeStartWeight(80, {bump: true, pct: 2.5}), '82.5');
  assert.equal(computeStartWeight(100, {bump: true, pct: 5}), '105');
});

test('computeStartWeight: plain carry-over', () => {
  assert.equal(computeStartWeight(72.5, {}), '72.5');
});

test('getWeekReps: hypertrophy cycle for 8-12 range', () => {
  assert.equal(getWeekReps([8, 12], 1, 'hypertrophy'), 12);
  assert.equal(getWeekReps([8, 12], 2, 'hypertrophy'), 14);
  assert.equal(getWeekReps([8, 12], 3, 'hypertrophy'), 8);
  assert.equal(getWeekReps([8, 12], 4, 'hypertrophy'), 17); // deload high-rep
});

test('getWeekReps: strength cycle for 5-8 range', () => {
  assert.equal(getWeekReps([5, 8], 1, 'strength'), 7);
  assert.equal(getWeekReps([5, 8], 2, 'strength'), 6);
  assert.equal(getWeekReps([5, 8], 3, 'strength'), 5);
  assert.equal(getWeekReps([5, 8], 4, 'strength'), 8);
});

test('getWeekReps: unknown goal falls back to hypertrophy, never below 1', () => {
  assert.equal(getWeekReps([8, 12], 1, 'nonsense'), 12);
  assert.ok(getWeekReps([1, 2], 3, 'strength') >= 1);
});

test('est1RM uses Epley formula', () => {
  assert.equal(est1RM(100, 10), 133);
  assert.equal(est1RM(60, 1), 62);
});

test('plateBreakdown: 100kg on 20kg bar → 25+15 per side', () => {
  const r = plateBreakdown(100, 20);
  assert.equal(r.perSide, 40);
  assert.deepEqual(r.plates, [25, 15]);
  assert.equal(r.remainder, 0);
});

test('plateBreakdown: bar only and sub-bar weights', () => {
  assert.deepEqual(plateBreakdown(20, 20).plates, []);
  assert.equal(plateBreakdown(15, 20), null);
});

test('plateBreakdown: leftover when weight not plate-divisible', () => {
  const r = plateBreakdown(21.4, 20);
  assert.deepEqual(r.plates, []);
  assert.ok(Math.abs(r.remainder - 0.7) < 1e-9);
});

test('shouldRestAlert: fires on fresh expiry and on late notice after page suspend', () => {
  assert.equal(shouldRestAlert(0), true);
  assert.equal(shouldRestAlert(4000), true);
  assert.equal(shouldRestAlert(120000), true);
});

test('shouldRestAlert: skips negative overdue and absurdly stale (>10 min)', () => {
  assert.equal(shouldRestAlert(-100), false);
  assert.equal(shouldRestAlert(600000), false);
  assert.equal(shouldRestAlert(3600000), false);
});

test('isoWeekNumber: mid-year date', () => {
  assert.equal(isoWeekNumber(new Date(2026, 6, 19)), 29);
});

test('isoWeekNumber: ISO week 1 spans New Year', () => {
  assert.equal(isoWeekNumber(new Date(2026, 0, 1)), 1);
  assert.equal(isoWeekNumber(new Date(2024, 11, 30)), 1);
});

test('isoWeekNumber: early January can belong to week 52/53 of previous year', () => {
  assert.equal(isoWeekNumber(new Date(2023, 0, 1)), 52);
  assert.equal(isoWeekNumber(new Date(2027, 0, 1)), 53);
});

test('tipLeft: centers the tip on the cell when it fits', () => {
  assert.equal(tipLeft(150, 100, 300), 100);
});

test('tipLeft: clamps at container edges', () => {
  assert.equal(tipLeft(10, 100, 300), 4);
  assert.equal(tipLeft(290, 100, 300), 196);
});

test('matchExerciseNames: case-insensitive substring match', () => {
  const names = ['Kyykky', 'Penkkipunnerrus', 'Maastaveto'];
  assert.deepEqual(matchExerciseNames(names, 'kyk'), []);
  assert.deepEqual(matchExerciseNames(names, 'kyy'), ['Kyykky']);
  assert.deepEqual(matchExerciseNames(names, 'PUNN'), ['Penkkipunnerrus']);
});

test('matchExerciseNames: empty query returns all, exclusions removed', () => {
  const names = ['Kyykky', 'Penkkipunnerrus'];
  assert.deepEqual(matchExerciseNames(names, ''), ['Kyykky', 'Penkkipunnerrus']);
  assert.deepEqual(matchExerciseNames(names, '', ['Kyykky']), ['Penkkipunnerrus']);
  assert.deepEqual(matchExerciseNames(names, 'kyy', ['Kyykky']), []);
});

test('exerciseKey: libId wins, name is the fallback', () => {
  assert.equal(exerciseKey({libId: 'ex_squat', name: 'Squat'}), 'ex_squat');
  assert.equal(exerciseKey({name: 'Oma liike'}), 'Oma liike');
  assert.equal(exerciseKey({}), '');
});

test('nextCycleReps: counts down from hi, dips 2 below lo, then wraps', () => {
  assert.equal(nextCycleReps(NaN, 8, 12), 12);
  assert.equal(nextCycleReps(12, 8, 12), 11);
  assert.equal(nextCycleReps(8, 8, 12), 7);
  assert.equal(nextCycleReps(6, 8, 12), 12);
});

test('nextCycleReps: never surfaces 0 or negative reps when lo is 1 or 2', () => {
  assert.equal(nextCycleReps(1, 1, 15), 15);
  assert.equal(nextCycleReps(2, 1, 15), 1);
  assert.equal(nextCycleReps(2, 2, 15), 1);
  assert.equal(nextCycleReps(1, 2, 15), 15);
});

test('dailyPhraseIndex: same date always yields the same index', () => {
  const d = new Date(2026, 6, 21, 9, 15);
  const d2 = new Date(2026, 6, 21, 21, 55);
  assert.equal(dailyPhraseIndex(d, 50), dailyPhraseIndex(d2, 50));
});

test('dailyPhraseIndex: index stays within [0, count)', () => {
  for (let day = 1; day <= 366; day++) {
    const d = new Date(2026, 0, day);
    const idx = dailyPhraseIndex(d, 50);
    assert.ok(idx >= 0 && idx < 50, `index ${idx} out of range for day ${day}`);
  }
});

test('dailyPhraseIndex: consecutive days usually differ', () => {
  const d1 = dailyPhraseIndex(new Date(2026, 6, 21), 50);
  const d2 = dailyPhraseIndex(new Date(2026, 6, 22), 50);
  assert.notEqual(d1, d2);
});

const {countBlockSessions, deriveBlockStart} = require('../logic.js');
const sess = (blockId, iso) => ({blockId, date: iso});

test('countBlockSessions: old-cycle sessions of the same block do not count', () => {
  const h = [
    sess('1','2026-09-01T10:00:00Z'), sess('1','2026-09-03T10:00:00Z'),
    sess('2','2026-09-20T10:00:00Z'),
    sess('4','2026-11-10T10:00:00Z'),
    sess('1','2026-11-15T10:00:00Z'),
  ];
  const start = Date.parse('2026-11-12T00:00:00Z');
  assert.equal(countBlockSessions(h, '1', start), 1);
  assert.equal(countBlockSessions(h, '1', 0), 3);
});

test('deriveBlockStart: starts after latest program session of another block', () => {
  const h = [
    sess('1','2026-09-01T10:00:00Z'),
    sess('4','2026-11-10T10:00:00Z'),
    sess('log','2026-11-11T10:00:00Z'),
    sess('free','2026-11-12T10:00:00Z'),
    sess('1','2026-11-15T10:00:00Z'),
  ];
  const start = deriveBlockStart(h, '1');
  assert.equal(start, Date.parse('2026-11-10T10:00:00Z'));
  assert.equal(countBlockSessions(h, '1', start), 1);
});

test('deriveBlockStart: first cycle → 0 (all sessions count)', () => {
  assert.equal(deriveBlockStart([sess('1','2026-09-01T10:00:00Z')], '1'), 0);
  assert.equal(deriveBlockStart([], '1'), 0);
});

const {parseCSV, sessionImportKey, normalizeDecimal} = require('../logic.js');

test('parseCSV: quotes, commas, doubled quotes and newlines inside fields', () => {
  const csv = '"a","b"\n"1","say ""hi"", ok"\n"2","line1\nline2"\r\n\n';
  assert.deepEqual(parseCSV(csv), [['a','b'],['1','say "hi", ok'],['2','line1\nline2']]);
});

test('parseCSV: unquoted fields and BOM', () => {
  assert.deepEqual(parseCSV('﻿x,y\n1,2'), [['x','y'],['1','2']]);
});

test('sessionImportKey: same session → same key', () => {
  const s = {date:'2026-11-01T10:00:00.000Z', dayLabel:'Full A', blockId:'1'};
  assert.equal(sessionImportKey(s), sessionImportKey({...s}));
  assert.notEqual(sessionImportKey(s), sessionImportKey({...s, blockId:'2'}));
});

test('normalizeDecimal: comma → dot', () => {
  assert.equal(normalizeDecimal('72,5'), '72.5');
  assert.equal(normalizeDecimal(' 80 '), '80');
  assert.equal(normalizeDecimal(''), '');
});

test('countBlockSessions: uncounted partials are skipped', () => {
  const h = [{blockId:'1',date:'2026-11-01T10:00:00Z'},{blockId:'1',date:'2026-11-02T10:00:00Z',uncounted:true}];
  assert.equal(countBlockSessions(h,'1',0), 1);
});

const {effectiveWupWeek, progressionReps, workingWeightAfterSet, moreReps, lessReps} = require('../logic.js');

test('effectiveWupWeek: the first session of a new week is already on the next step', () => {
  assert.equal(effectiveWupWeek(3, '2027-W03', '2027-W03'), 3);
  assert.equal(effectiveWupWeek(3, '2027-W03', '2027-W04'), 4);
  assert.equal(effectiveWupWeek(4, '2027-W04', '2027-W05'), 1);
});
test('effectiveWupWeek: skipped weeks move one step, no anchor stays put', () => {
  assert.equal(effectiveWupWeek(2, '2027-W03', '2027-W09'), 3);
  assert.equal(effectiveWupWeek(1, null, '2027-W09'), 1);
});
test('progressionReps: the target the session asked for, top of range without one', () => {
  assert.equal(L.progressionReps(12, [6, 10]), 12);
  assert.equal(L.progressionReps(5, [6, 10]), 5);
  assert.equal(L.progressionReps(undefined, [6, 10]), 10);
});

test('workingWeightAfterSet: deload never lowers the working weight', () => {
  assert.equal(workingWeightAfterSet(63, {deload: true, base: 105}), 105);
  assert.equal(workingWeightAfterSet(110, {deload: true, base: 105}), 110);
  assert.equal(workingWeightAfterSet(40, {deload: true, base: null}), 40);
  assert.equal(workingWeightAfterSet(100, {deload: false, base: 105}), 100);
});
test('lessReps starts from the target and stops at 1', () => {
  assert.equal(lessReps(NaN, 8), 7);
  assert.equal(lessReps(9, 8), 8);
  assert.equal(lessReps(1, 8), 1);
});

test('moreReps goes past the target', () => {
  assert.equal(moreReps(NaN, 8), 9);
  assert.equal(moreReps(9, 8), 10);
  assert.equal(moreReps(100, 8), 100);
});

test('scaleWeightForReps: more reps → lighter, fewer → heavier, unknown → unchanged', () => {
  assert.ok(Math.abs(L.scaleWeightForReps(100, 10, 12) - 95.24) < 0.01);
  assert.ok(Math.abs(L.scaleWeightForReps(100, 10, 6) - 111.11) < 0.01);
  assert.equal(L.scaleWeightForReps(100, null, 6), 100);
  assert.equal(L.scaleWeightForReps(100, 10, null), 100);
  assert.equal(L.scaleWeightForReps(72.3, 10, 10), 72.3);
});

test('computeStartWeight: follows the rep target and still adds the increment', () => {
  assert.equal(computeStartWeight(100, {fromReps: 10, toReps: 12}), '95');
  assert.equal(computeStartWeight(100, {fromReps: 10, toReps: 12, bump: true}), '97.5');
  assert.equal(computeStartWeight(100, {fromReps: 10, toReps: 15, deload: true}), '60');
});

test('computeStartWeight: a bump always moves light weights up', () => {
  for (const w of [2.5, 5, 10, 12.5, 20, 30]) assert.equal(computeStartWeight(w, {bump: true}), String(w + 2.5));
});

test('nextFailStreak: one 10% drop per two fails, not on every later fail', () => {
  assert.equal(L.nextFailStreak(0, false), 1);
  assert.equal(L.nextFailStreak(1, false), 2);
  assert.equal(L.nextFailStreak(2, false), 1);
  assert.equal(L.nextFailStreak(2, true), 0);
});

test('earnedIncrease: every planned set must reach the target', () => {
  const sets = (...r) => r.map(reps => ({reps: String(reps), weight: '100', done: true}));
  assert.equal(L.earnedIncrease({target: 10, sets: sets(10, 10, 11)}, [6, 10]), true);
  assert.equal(L.earnedIncrease({target: 12, sets: sets(12, 10, 12)}, [6, 10]), false);
  assert.equal(L.earnedIncrease({target: 10, planned: 4, sets: sets(10)}, [6, 10], true), false);
  assert.equal(L.earnedIncrease({target: 10, planned: 2, sets: sets(10, 10)}, [6, 10], true), true);
  assert.equal(L.earnedIncrease({target: 10, sets: sets(10)}, [6, 10], true), false); // old partial, plan unknown
  assert.equal(L.earnedIncrease({target: 10, sets: []}, [6, 10]), false);
  assert.equal(L.earnedIncrease(null, [6, 10]), false);
});

test('topWeight: heaviest done set, whatever the order', () => {
  assert.equal(L.topWeight([{weight: '100', done: true}, {weight: '80', done: true}, {weight: '120', done: false}]), 100);
  assert.equal(L.topWeight([{weight: '', done: true}]), 0);
  assert.equal(L.topWeight(undefined), 0);
});

test('parseWeight: accepts normal input, rejects garbage', () => {
  assert.equal(L.parseWeight('72,5'), 72.5);
  assert.equal(L.parseWeight('80.'), 80);
  assert.equal(L.parseWeight(''), 0);
  for (const bad of ['10..5kg', 'abc', '-5', '1e5', '5000']) assert.equal(L.parseWeight(bad), null);
});

test('localDateKey: uses the local day, not UTC', () => {
  assert.equal(L.localDateKey(new Date(2026, 11, 23, 0, 30)), '2026-12-23');
  assert.equal(L.localDateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('isBetterSet: heavier wins, same weight needs more reps', () => {
  assert.equal(L.isBetterSet(100, 10, {weight: 100, reps: 5}), true);
  assert.equal(L.isBetterSet(100, 5, {weight: 100, reps: 5}), false);
  assert.equal(L.isBetterSet(95, 20, {weight: 100, reps: 5}), false);
  assert.equal(L.isBetterSet(50, 1, undefined), true);
});

test('linkExercise: library names get their id back, others stay free-form', () => {
  const lib = {Quads: [{id: 'lib_squat', name: 'Squat'}]};
  assert.deepEqual(L.linkExercise('Squat', lib), {id: 'lib_squat', libId: 'lib_squat', name: 'Squat', muscle: 'Quads'});
  assert.deepEqual(L.linkExercise('lib_squat', lib), {id: 'lib_squat', libId: 'lib_squat', name: 'Squat', muscle: 'Quads'});
  assert.deepEqual(L.linkExercise('Oma liike', lib), {id: 'Oma liike', name: 'Oma liike', muscle: 'Other'});
});

test('sanitizeStorage: keeps a normal backup as it was', () => {
  const s = {
    il_history: JSON.stringify([{id: 1, date: '2026-12-20T10:00:00.000Z', blockId: 1, blockLabel: 'Block 1', dayLabel: 'Full Body A', duration: 50, notes: 'Hyvä "treeni" <3',
      exercises: [{id: 'b1_squat', libId: 'lib_squat', name: 'Squat', muscle: 'Quads', target: 10, sets: [{reps: '10', weight: '72.5', done: true}]}, {id: 'log1ab', name: "Oma 'liike'", muscle: 'Other', sets: [{reps: '8', weight: '', done: true}]}]}]),
    il_weights: '{"lib_squat":72.5}', il_profile: '{"freq":3,"sex":"male","mode":"program"}', il_settings: '{"restSeconds":90,"lang":"fi"}',
    il_wup_goal: 'strength', il_wup_week: '2', il_wup_anchor: '2026-W51', il_nextDay: '"B"', il_blockStart: '1766000000000',
    il_customworkouts: '[{"id":"custom_1","name":"Jalat & selkä","exerciseIds":["lib_squat"],"createdAt":1}]',
    il_activesession: '{"exercises":[{"id":"b1_squat","sets":4,"repRange":[6,10],"wupTargetReps":10,"startWeight":"102.5","baseReps":null}],"sets":{"b1_squat":[{"reps":"","weight":"100","done":false}]},"start":1}',
  };
  const out = L.sanitizeStorage(s);
  assert.deepEqual(Object.keys(out).sort(), Object.keys(s).sort());
  for (const k of Object.keys(s)) if (!k.startsWith('il_wup')) assert.deepEqual(JSON.parse(out[k]), JSON.parse(s[k]), k);
  assert.equal(out.il_wup_goal, 'strength');
});

test('sanitizeStorage: nothing that could run as code gets through', () => {
  const x = '<img src=x onerror=alert(1)>';
  const out = L.sanitizeStorage({
    evil: '1', il_unknown: '1', il_wup_goal: x, il_wup_week: x,
    il_weights: JSON.stringify({lib_squat: x, [x]: 5}), il_settings: JSON.stringify({restSeconds: x, lang: x}), il_profile: JSON.stringify({freq: x, sex: 'male'}),
    il_bodyweight: JSON.stringify([{date: x, kg: x}]),
    il_history: JSON.stringify([{blockId: x, duration: x, exercises: [{id: "a');alert(1)//", muscle: x, sets: [{reps: x, weight: x}]}]}]),
    il_activesession: JSON.stringify({exercises: [{id: 'a', repRange: ['alert(1)', 2], sets: 'alert(1)', wupTargetReps: 'alert(1)'}], sets: {[x]: []}}),
  });
  const all = JSON.stringify(out);
  assert.equal(/alert|</.test(all), false, all);
  assert.equal('evil' in out || 'il_unknown' in out, false);
});

test('sanitizeStorage: broken JSON is an error, not half a restore', () => {
  assert.throws(() => L.sanitizeStorage({il_history: '[{'}));
  assert.throws(() => L.sanitizeStorage({il_history: '{}'}));
});

test('weights: pounds survive the trip through stored kilograms', () => {
  for (const lb of [2.5, 45, 135, 137.5, 225, 317.5, 1000]) {
    assert.equal(L.weightField(L.typedToKg(String(lb), 'lb'), 'lb'), String(lb));
  }
  assert.equal(L.weightText('61.235', 'lb'), '135 lb');
  assert.equal(L.weightText('72.5', 'kg'), '72.5kg');
  assert.equal(L.typedToKg('72,5', 'kg'), '72.5');
  assert.equal(L.typedToKg('abc', 'lb'), 'abc');
  assert.equal(L.weightField('', 'lb'), '');
});

test('computeStartWeight in pounds moves in 5 lb steps', () => {
  const lb = (w, o) => L.weightNum(computeStartWeight(+L.typedToKg(String(w), 'lb'), {unit: 'lb', ...o}), 'lb');
  assert.equal(lb(135, {bump: true}), 140);
  assert.equal(lb(20, {bump: true}), 25);
  assert.equal(lb(135, {deload: true}), 80);
  assert.equal(lb(200, {failStreak: 2}), 180);
  assert.equal(lb(135, {}), 135);
});

test('bestEst1RM: more reps at the same weight is progress', () => {
  assert.ok(L.bestEst1RM([{weight: '100', reps: '8'}]) > L.bestEst1RM([{weight: '100', reps: '6'}]));
  assert.equal(L.bestEst1RM([{weight: '', reps: '8'}, {weight: '50', reps: ''}]), 0);
  assert.equal(L.bestEst1RM([]), 0);
});

test('warmupSets: 40/60/80 %, loadable and below the working weight', () => {
  assert.deepEqual(L.warmupSets(100, 'kg').map(s => [s.weight, s.reps]), [[40, 8], [60, 5], [80, 3]]);
  assert.deepEqual(L.warmupSets(L.typedToKg('225', 'lb'), 'lb').map(s => s.weight), [90, 135, 180]);
  assert.deepEqual(L.warmupSets(15, 'kg'), []);
  assert.deepEqual(L.warmupSets(null, 'kg'), []);
  for (let w = 20; w < 60; w += 0.5) {
    const s = L.warmupSets(w, 'kg').map(x => x.weight);
    assert.ok(s.every((x, i) => x < w && (!i || x > s[i - 1])), String(w));
  }
});

test('reminderTimes: chosen days only, today skipped when trained or late', () => {
  const wed = new Date(2026, 11, 23, 12, 0);
  const days = r => r.map(d => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${d.getMinutes()}`);
  assert.deepEqual(days(L.reminderTimes([0, 2], '17:30', wed, false, 1)), ['12/23 17:30', '12/28 17:30']);
  assert.deepEqual(days(L.reminderTimes([0, 2], '17:30', wed, true, 1)), ['12/28 17:30']);
  assert.deepEqual(days(L.reminderTimes([2], '09:00', wed, false, 2)), ['12/30 9:0']);
  assert.equal(L.reminderTimes([0, 1, 2, 3, 4, 5, 6], '23:00', wed, false).length, 28);
  assert.deepEqual(L.reminderTimes([0], '25:00', wed, false), []);
  assert.deepEqual(L.reminderTimes([], '17:00', wed, false), []);
});

test('reminderTimes keeps the clock time over a daylight-saving change', () => {
  const r = L.reminderTimes([0, 1, 2, 3, 4, 5, 6], '17:00', new Date(2027, 2, 26, 12), false, 1);
  assert.equal(r.length, 7);
  assert.ok(r.every(d => d.getHours() === 17));
});

test('matchesSearch ignores case, accents and word order', () => {
  assert.ok(L.matchesSearch('kasipaino vino', 'Vinopenkkipunnerrus käsipainoilla'));
  assert.ok(L.matchesSearch('', 'anything'));
  assert.ok(!L.matchesSearch('kyykky', 'Penkkipunnerrus', 'Bench Press'));
});

test('sanitizeStorage: own exercises and notes', () => {
  const out = L.sanitizeStorage({
    il_custom_ex: JSON.stringify([{id: 'lib_c_1', name: "O'Brien <b>", muscle: 'Chest', sets: 3, repRange: [8, 12]}, {id: '"><img>', name: 'x'}]),
    il_ex_notes: JSON.stringify({"Penkki & 'vino'": 'Korkeus <4>', bad: {a: 1}})
  });
  const ex = JSON.parse(out.il_custom_ex);
  assert.deepEqual([ex[0].id, ex[0].name, ex[0].repRange, ex[1].id], ['lib_c_1', "O'Brien <b>", [8, 12], '']);
  assert.deepEqual(JSON.parse(out.il_ex_notes), {"Penkki & 'vino'": 'Korkeus <4>'});
  assert.throws(() => L.sanitizeStorage({il_ex_notes: '[]'}));
});

test('every automatic weight exists in the gym', () => {
  for (const unit of ['kg', 'lb']) {
    const step = L.WEIGHT_STEP[unit];
    for (let w = step / 2; w <= 300; w += step / 10) {
      const kg = Number(L.typedToKg(String(Math.round(w * 100) / 100), unit));
      for (const pct of [0.5, 1, 2.5, 5, 10]) for (const [fromReps, toReps] of [[null, null], [6, 12], [12, 6], [10, 12], [8, 7], [15, 8]]) {
        for (const o of [{deload: true}, {failStreak: 2}, {bump: true}, {}]) {
          const same = !fromReps && !o.deload && !o.failStreak && !o.bump;
          if (same) continue; // the user's own weight is kept as typed
          const out = L.weightNum(computeStartWeight(kg, {unit, pct, fromReps, toReps, ...o}), unit);
          assert.ok(out >= step && Math.abs(out / step - Math.round(out / step)) < 1e-6, `${unit} ${w} ${pct} ${fromReps}-${toReps} ${JSON.stringify(o)} -> ${out}`);
        }
      }
    }
  }
});

test('up is heavier and two fails is lighter, on every dumbbell', () => {
  for (let w = 2.5; w <= 60; w += 2.5) {
    assert.equal(Number(computeStartWeight(w, {bump: true})), w + 2.5, 'bump ' + w);
    if (w > 2.5) assert.ok(Number(computeStartWeight(w, {failStreak: 2})) < w, 'fail ' + w);
  }
  assert.equal(computeStartWeight(20.5, {bump: true}), '22.5'); // odd weight from an earlier version
  assert.equal(computeStartWeight(100, {bump: true}), '102.5');
  assert.equal(computeStartWeight(200, {bump: true}), '205');
});

test('plate calculator uses only common plates, down to 1.25 kg', () => {
  assert.deepEqual(plateBreakdown(102.5, 20).plates, [25, 15, 1.25]);
  assert.equal(plateBreakdown(101, 20).remainder, 0.5);
});

test('dumbbells: 1 kg steps up to 10 kg, then 2.5 kg', () => {
  const rack = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30];
  const go = (w, o) => Number(computeStartWeight(w, {dumbbell: true, ...o}));
  rack.slice(0, -1).forEach((w, i) => assert.equal(go(w, {bump: true}), rack[i + 1], 'up from ' + w));
  rack.slice(1).forEach((w, i) => assert.equal(go(w, {failStreak: 2}), rack[i], 'down from ' + w));
  for (let w = 0.5; w <= 30; w += 0.25) for (const pct of [0.5, 2.5, 10, 20]) for (const [fromReps, toReps] of [[6, 12], [12, 6], [8, 7]])
    for (const o of [{deload: true}, {failStreak: 2}, {bump: true}, {}]) {
      const out = go(w, {pct, fromReps, toReps, ...o});
      assert.ok(out > 30 ? out % 2.5 === 0 : rack.includes(out), `${w} ${JSON.stringify(o)} -> ${out}`);
    }
  assert.deepEqual(L.warmupSets(20, 'kg', true).map(s => s.weight), [8, 12.5, 15]);
  assert.equal(L.weightNum(computeStartWeight(+L.typedToKg('10', 'lb'), {unit: 'lb', bump: true, dumbbell: true}), 'lb'), 15);
});

test('plateLayout: in loading order, never overlapping, always on the sleeve', () => {
  for (const plates of [[], [25, 15], [25, 20, 15, 10, 5, 2.5, 1.25], Array(12).fill(25), Array(500).fill(25)]) {
    const l = plateLayout(plates, undefined, 108);
    l.forEach((d, i) => {
      assert.equal(d.p, plates[i]);
      if (i) assert.ok(d.x >= l[i - 1].x + l[i - 1].w);
      assert.ok(d.x + d.w <= 108 && d.w > 0 && d.h <= 100);
    });
  }
});
test('plateLayout: heavier plates are never smaller', () => {
  for (const sizes of [[25, 20, 15, 10, 5, 2.5, 1.25], [45, 35, 25, 10, 5, 2.5]]) {
    const h = plateLayout(sizes, sizes, 200).map(d => d.h);
    h.forEach((v, i) => { if (i) assert.ok(v < h[i - 1]); });
  }
});

test('rest sounds: loud and short', () => {
  const {REST_SOUNDS, SOUND_RATE, renderRestSound} = require('../sounds.js');
  for (const id of REST_SOUNDS) {
    const d = renderRestSound(id), peak = d.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    assert.ok(peak >= 0.85 && peak <= 0.91, id);
    assert.ok(d.length / SOUND_RATE < 2.2, id);
  }
});

test('heatmapWeeks: covers the first workout, whole Monday weeks, at least 12', () => {
  const now = new Date(2026, 11, 29); // Tuesday
  assert.equal(L.heatmapWeeks(now, now), 12);
  assert.equal(L.heatmapWeeks(new Date(2026, 9, 12), now), 12); // Monday 11 weeks back
  assert.equal(L.heatmapWeeks(new Date(2026, 9, 11, 23, 59), now), 13); // the Sunday before it
  assert.equal(L.heatmapWeeks(new Date(2025, 11, 29), now), 53);
  assert.equal(L.heatmapWeeks(new Date(NaN), now), 12);
});

test('exerciseSummaries: record, reps and sessions per exercise, most trained first', () => {
  const s = (date, ...exercises) => ({date, exercises});
  const sq = (...sets) => ({libId: 'lib_squat', muscle: 'Quads', sets: sets.map(([weight, reps]) => ({weight, reps}))});
  const h = [
    s('d1', {name: 'Oma', sets: [{weight: '10', reps: 8}]}, sq(['80', 5], ['80', 6])),
    s('d2', sq(['82.5', 5]), {libId: 'lib_pullup', sets: [{weight: '', reps: 9}, {weight: '', reps: 7}]}),
    s('d3', sq(['70', 12], ['', '']), {libId: 'lib_bench', sets: [{weight: '60', reps: ''}]}),
  ];
  const r = L.exerciseSummaries(h);
  assert.deepEqual(r.map(e => e.key), ['lib_squat', 'Oma', 'lib_pullup']); // bench has no reps
  assert.deepEqual(r[0].best, {weight: 82.5, reps: 5, date: 'd2'});
  assert.deepEqual(r[0].mostReps, {reps: 12, date: 'd3'});
  assert.deepEqual(r[0].sessions.map(x => x.i), [0, 1, 2]);
  assert.equal(r[2].best, null);
  assert.deepEqual(r[2].mostReps, {reps: 9, date: 'd2'});
  assert.deepEqual(L.exerciseSummaries([]), []);
});

test('setState: only the next undone set is ready, and a weight is enough', () => {
  const {setState, repsToLog} = L;
  const s = (weight, reps = '', done = false) => ({weight, reps, done});
  let sets = [s('60'), s('60'), s('60')];
  assert.deepEqual(sets.map((_, i) => setState(sets, i, 8)), ['ok', 'order', 'order']);
  assert.equal(repsToLog(sets, 0, 8), 8);
  sets = [s('60', '7', true), s('60'), s('60')];
  assert.deepEqual([1, 2].map(i => setState(sets, i, 8)), ['ok', 'order']);
  assert.equal(repsToLog(sets, 1, 8), 8); // the target, not what the last set fell to
  // no weight: reps chosen by hand are enough, later sets follow
  sets = [s(''), s('')];
  assert.equal(setState(sets, 0, 8), 'weight');
  assert.equal(setState([s('', '8'), s('')], 0, 8), 'ok');
  assert.equal(setState([s('', '8', true), s('')], 1, 8), 'ok');
  // log mode: no target, so the first set needs reps and the next ones copy it
  assert.equal(setState([s('60'), s('60')], 0, null), 'reps');
  assert.equal(repsToLog([s('60', '10', true), s('60')], 1, null), 10);
  assert.equal(setState([s('60', '10', true), s('60')], 1, null), 'ok');
});

test('nextDayFromHistory: the day after the latest counted workout of the block', () => {
  const {nextDayFromHistory: f} = require('../logic.js');
  const h = (day, dayId, more) => ({date: `2026-01-0${day}T10:00:00Z`, blockId: 1, dayId, ...more});
  const ids = ['A', 'B', 'C'];
  assert.equal(f([], ids, 1, 0), null);
  assert.equal(f([h(1, 'A')], ids, 1, 0), 'B');
  assert.equal(f([h(2, 'C'), h(1, 'A')], ids, 1, 0), 'A');
  assert.equal(f([h(1, 'A'), h(2, 'B', {uncounted: true}), h(3, 'free', {blockId: 'free'})], ids, 1, 0), 'B');
  assert.equal(f([h(1, 'A'), h(2, 'free')], ids, 1, 0), 'C');
  assert.equal(f([h(1, 'free')], ids, 1, 0), null);
  assert.equal(f([h(1, 'A'), h(2, 'Full Body B')], ids, 1, 0), null);
  assert.equal(f([h(1, 'A')], ids, 1, Date.parse('2026-01-02')), null);
  assert.equal(f([h(1, 'A', {blockId: 2})], ids, 1, 0), null);
});
