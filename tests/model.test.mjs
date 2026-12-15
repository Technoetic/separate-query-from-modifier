import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  DEFAULT_RATE_RULE,
  QUIZ_ITEMS,
  calculateFee,
  createKioskState,
  evaluateQuiz,
  runMixedCheckAndCharge,
  runSeparatedModifier,
  runSeparatedQuery,
  validateScenarioPayload
} from '../src/model.js';

test('bundled scenarios.json passes strict schema validation', async () => {
  const raw = JSON.parse(await readFile(new URL('../assets/scenarios.json', import.meta.url), 'utf8'));
  const valid = validateScenarioPayload(raw);
  assert.equal(valid.scenarios.length, 4);
  assert.deepEqual(valid.rateRule, DEFAULT_RATE_RULE);
});

test('validateScenarioPayload rejects malformed schemas and out-of-range scenarios', () => {
  assert.throws(() => validateScenarioPayload({ schema: 2, rateRule: DEFAULT_RATE_RULE, scenarios: [] }));
  assert.throws(() => validateScenarioPayload({ schema: 1, rateRule: DEFAULT_RATE_RULE, scenarios: [] }));
  assert.throws(() => validateScenarioPayload({
    schema: 1,
    rateRule: DEFAULT_RATE_RULE,
    scenarios: [{ id: 'bad', title: 't', summary: 's', plate: 'p', minutes: -5, initialBalance: 1000, discountWon: 0 }]
  }));
});

test('calculateFee applies grace period, 10-min ceiling, daily cap, and discount purely', () => {
  assert.equal(calculateFee(0), 0);
  assert.equal(calculateFee(30), 0);
  assert.equal(calculateFee(31), 500);
  assert.equal(calculateFee(70), 2000);
  assert.equal(calculateFee(130), 5000);
  assert.equal(calculateFee(600), 15000);
  assert.equal(calculateFee(70, 1000), 1000);
  assert.equal(calculateFee(70, 5000), 0);
});

test('mixed checkAndCharge triggers duplicate overcharges and insufficient balance on repeated checks', () => {
  const scenario = { id: 'cap', plate: '91라 5508', minutes: 600, initialBalance: 20000, discountWon: 0 };
  let state = createKioskState(scenario);

  const first = runMixedCheckAndCharge(state, '전광판');
  assert.equal(first.fee, 15000);
  assert.equal(first.charged, 15000);
  assert.equal(first.overcharged, false);
  assert.equal(first.declined, false);
  state = first.state;
  assert.equal(state.balance, 5000);

  const second = runMixedCheckAndCharge(state, '모바일 앱');
  assert.equal(second.fee, 15000);
  assert.equal(second.charged, 0);
  assert.equal(second.declined, true);
  assert.equal(second.overcharged, true);
  assert.equal(second.state.insufficientCount, 1);
  assert.equal(second.state.balance, 5000);
});

test('separated query is idempotent with zero side effects and modifier charges explicitly once', () => {
  const scenario = { id: 'std', plate: '12가 3456', minutes: 70, initialBalance: 20000, discountWon: 0 };
  let state = createKioskState(scenario);

  for (let i = 0; i < 5; i += 1) {
    const res = runSeparatedQuery(state, `조회 ${i + 1}`);
    assert.equal(res.fee, 2000);
    state = res.state;
  }
  assert.equal(state.queryCount, 5);
  assert.equal(state.chargeCount, 0);
  assert.equal(state.balance, 20000);

  const paid = runSeparatedModifier(state, '출차 결제');
  assert.equal(paid.charged, 2000);
  assert.equal(paid.declined, false);
  assert.equal(paid.state.chargeCount, 1);
  assert.equal(paid.state.balance, 18000);
});

test('zero-fee grace vehicle skips card charge even when modifier is invoked', () => {
  const scenario = { id: 'free', plate: '73다 0912', minutes: 15, initialBalance: 20000, discountWon: 0 };
  const state = createKioskState(scenario);
  const res = runSeparatedModifier(state, '출차');
  assert.equal(res.charged, 0);
  assert.equal(res.state.chargeCount, 0);
  assert.equal(res.state.balance, 20000);
});

test('evaluateQuiz scores all 3 items accurately', () => {
  const allRight = Object.fromEntries(QUIZ_ITEMS.map(q => [q.id, q.answer]));
  const full = evaluateQuiz(allRight);
  assert.equal(full.total, 3);
  assert.equal(full.answered, 3);
  assert.equal(full.correct, 3);

  const partial = evaluateQuiz({ [QUIZ_ITEMS[0].id]: 'wrong' });
  assert.equal(partial.answered, 1);
  assert.equal(partial.correct, 0);
});
