import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {roundToHalf, computeStartWeight, getWeekReps, est1RM, plateBreakdown, shouldRestAlert, isoWeekNumber, tipLeft, matchExerciseNames, exerciseKey, nextCycleReps, dailyPhraseIndex} = require('../logic.js');

test('roundToHalf rounds to nearest 0.5', () => {
  assert.equal(roundToHalf(61.2), 61);
  assert.equal(roundToHalf(61.3), 61.5);
  assert.equal(roundToHalf(102.5), 102.5);
});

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

test('computeStartWeight: bump adds progression pct, rounded to 0.5', () => {
  assert.equal(computeStartWeight(100, {bump: true, pct: 2.5}), '102.5');
  assert.equal(computeStartWeight(80, {bump: true, pct: 2.5}), '82');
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
  assert.deepEqual(r.plates, [0.5]);
  assert.ok(r.remainder > 0 && r.remainder < 0.5);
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
test('progressionReps: hitting the target is enough, inside the current range', () => {
  assert.equal(progressionReps(8, [6, 10]), 8);   // strength week 1
  assert.equal(progressionReps(12, [6, 10]), 10); // above-range target
  assert.equal(progressionReps(6, [15, 20]), 15); // last block was heavier
  assert.equal(progressionReps(undefined, [6, 10]), 10); // old history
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

test('setState: only the next undone set is ready, and a weight is enough', () => {
  const {setState, repsToLog} = require('../logic.js');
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
