export const DEFAULT_RATE_RULE = Object.freeze({
  graceMinutes: 30,
  unitMinutes: 10,
  unitWon: 500,
  dailyCapWon: 15000
});

export const QUIZ_ITEMS = Object.freeze([
  {
    id: 'observable-side-effect',
    title: '1. 어떤 부수 효과를 분리해야 할까?',
    prompt: '주차 요금을 계산하는 calculateFee(car) 안에서, 같은 차량 번호의 계산 결과를 내부 메모리 캐시에 저장해 두는 최적화는 질의(Query) 규칙을 어기는 것일까?',
    options: [
      {
        id: 'cache-ok',
        label: '외부에서 관찰할 수 있는 상태 변화가 없으므로 순수 질의로 볼 수 있다.'
      },
      {
        id: 'cache-bad',
        label: '메모리에 단 1바이트라도 쓰면 무조건 변경 함수(Modifier)로 분리해야 한다.'
      },
      {
        id: 'cache-always-charge',
        label: '캐시에 저장할 때마다 결제 함수도 함께 호출해야 일관성이 맞는다.'
      }
    ],
    answer: 'cache-ok',
    explanation: '마틴 파울러는 "관찰 가능한 부수 효과(observable side effect)"를 기준으로 삼습니다. 호출자가 몇 번을 불러도 똑같은 값을 받고 외부 상태(잔액·영수증·알림 등)가 바뀌지 않는 내부 캐싱은 질의 함수에 두어도 안전합니다.'
  },
  {
    id: 'preview-bug',
    title: '2. 혼합 함수가 실무에서 가장 먼저 터지는 순간은?',
    prompt: '주차장 키오스크의 checkAndCharge(car)가 요금을 반환하면서 동시에 카드 결제를 실행합니다. 모바일 앱에 "예상 요금 미리보기" 배너를 추가해 이 함수를 호출했다면 어떤 문제가 생길까?',
    options: [
      {
        id: 'no-problem',
        label: '요금만 화면에 표시되고 결제는 실제 출차 시점까지 보류된다.'
      },
      {
        id: 'duplicate-charge',
        label: '미리보기 배너를 열 때마다 카드 결제가 실행되어 중복 과금 사고가 난다.'
      },
      {
        id: 'syntax-error',
        label: '반환값과 결제를 함께 둔 함수는 자바스크립트 문법 오류가 발생한다.'
      }
    ],
    answer: 'duplicate-charge',
    explanation: '질의와 변경이 한 함수에 섞여 있으면, 호출자가 "답만 보고 싶어서" 불렀을 때도 숨어 있는 변경 동작이 그대로 실행됩니다. 화면 미리보기·로그·단위 테스트처럼 안전해야 할 호출이 실결제나 중복 알림으로 이어집니다.'
  },
  {
    id: 'dedup-modifier',
    title: '3. 분리한 뒤 중복 계산은 어떻게 없앨까?',
    prompt: 'calculateFee(car)(질의)와 chargeFee(car)(변경)로 나눈 뒤, 두 함수 안에 똑같은 주차 요금 계산식이 중복으로 들어 있습니다. 가장 깔끔한 마무리는?',
    options: [
      {
        id: 'reuse-query',
        label: 'chargeFee(car) 안에서 순수 질의 함수 calculateFee(car)를 호출해 중복 계산을 없앤다.'
      },
      {
        id: 'merge-back',
        label: '중복을 없애기 위해 다시 하나의 checkAndCharge(car) 함수로 합친다.'
      },
      {
        id: 'copy-forever',
        label: '분리 원칙을 지키려면 chargeFee(car)는 calculateFee(car)를 절대 호출하면 안 된다.'
      }
    ],
    answer: 'reuse-query',
    explanation: '파울러의 절차 마지막 단계는 중복 제거입니다. 변경 함수가 순수 질의 함수를 내부에서 호출하는 것은 완전히 안전하며, 요금 규칙이 바뀌어도 calculateFee 한 곳만 수정하면 됩니다.'
  }
]);

export function formatWon(amount) {
  return `${Number(amount).toLocaleString('ko-KR')}원`;
}

export function validateRateRule(rule) {
  return Boolean(
    rule &&
    typeof rule === 'object' &&
    Number.isInteger(rule.graceMinutes) && rule.graceMinutes >= 0 &&
    Number.isInteger(rule.unitMinutes) && rule.unitMinutes > 0 &&
    Number.isInteger(rule.unitWon) && rule.unitWon > 0 &&
    Number.isInteger(rule.dailyCapWon) && rule.dailyCapWon > 0
  );
}

export function validateScenario(scenario) {
  return Boolean(
    scenario &&
    typeof scenario === 'object' &&
    typeof scenario.id === 'string' && scenario.id.trim().length > 0 &&
    typeof scenario.title === 'string' && scenario.title.trim().length > 0 &&
    typeof scenario.summary === 'string' && scenario.summary.trim().length > 0 &&
    typeof scenario.plate === 'string' && scenario.plate.trim().length > 0 &&
    Number.isInteger(scenario.minutes) && scenario.minutes >= 0 && scenario.minutes <= 1440 &&
    Number.isInteger(scenario.initialBalance) && scenario.initialBalance >= 0 &&
    Number.isInteger(scenario.discountWon) && scenario.discountWon >= 0
  );
}

export function validateScenarioPayload(payload) {
  if (!payload || typeof payload !== 'object' || payload.schema !== 1) {
    throw new Error('지원하지 않는 시나리오 데이터 형식입니다.');
  }
  if (!validateRateRule(payload.rateRule)) {
    throw new Error('주차 요금 규칙 형식이 올바르지 않습니다.');
  }
  if (!Array.isArray(payload.scenarios) || payload.scenarios.length === 0) {
    throw new Error('시나리오 목록이 비어 있습니다.');
  }
  if (!payload.scenarios.every(validateScenario)) {
    throw new Error('차량 시나리오 항목 형식이 손상되었습니다.');
  }
  return {
    schema: payload.schema,
    rateRule: { ...payload.rateRule },
    scenarios: payload.scenarios.map(item => ({ ...item }))
  };
}

/**
 * Pure Query: computes the parking fee without mutating any state.
 */
export function calculateFee(minutes, discountWon = 0, rateRule = DEFAULT_RATE_RULE) {
  const safeMinutes = Math.max(0, Math.floor(Number(minutes) || 0));
  const safeDiscount = Math.max(0, Math.floor(Number(discountWon) || 0));
  if (safeMinutes <= rateRule.graceMinutes) return 0;
  const billable = safeMinutes - rateRule.graceMinutes;
  const units = Math.ceil(billable / rateRule.unitMinutes);
  const raw = Math.min(units * rateRule.unitWon, rateRule.dailyCapWon);
  return Math.max(0, raw - safeDiscount);
}

export function createKioskState(scenario, rateRule = DEFAULT_RATE_RULE) {
  return {
    scenarioId: scenario.id,
    plate: scenario.plate,
    minutes: scenario.minutes,
    discountWon: scenario.discountWon,
    initialBalance: scenario.initialBalance,
    balance: scenario.initialBalance,
    queryCount: 0,
    chargeCount: 0,
    totalCharged: 0,
    lastDisplayedFee: null,
    insufficientCount: 0,
    rateRule: { ...rateRule },
    logs: []
  };
}

/**
 * BEFORE refactoring: mixed function that both returns the fee AND charges the card.
 */
export function runMixedCheckAndCharge(state, callerLabel = '키오스크 버튼') {
  const fee = calculateFee(state.minutes, state.discountWon, state.rateRule);
  const next = { ...state, logs: [...state.logs] };
  next.queryCount += 1;
  next.lastDisplayedFee = fee;

  if (fee === 0) {
    next.logs.unshift({
      kind: 'query',
      caller: callerLabel,
      call: 'checkAndCharge(car)',
      detail: `요금 0원 반환 (회차 무료 · 결제 없음)`
    });
    return { state: next, fee, charged: 0, overcharged: false, declined: false };
  }

  if (next.balance < fee) {
    next.insufficientCount += 1;
    next.logs.unshift({
      kind: 'danger',
      caller: callerLabel,
      call: 'checkAndCharge(car)',
      detail: `요금 ${formatWon(fee)} 반환 시도 중 카드 잔액 부족 (남은 잔액 ${formatWon(next.balance)})`
    });
    return { state: next, fee, charged: 0, overcharged: next.chargeCount >= 1, declined: true };
  }

  next.balance -= fee;
  next.chargeCount += 1;
  next.totalCharged += fee;
  const overcharged = next.chargeCount > 1;
  next.logs.unshift({
    kind: overcharged ? 'danger' : 'modifier',
    caller: callerLabel,
    call: 'checkAndCharge(car)',
    detail: overcharged
      ? `요금 ${formatWon(fee)} 확인과 동시에 ${next.chargeCount}회차 중복 결제 (-${formatWon(fee)})`
      : `요금 ${formatWon(fee)} 반환 + 카드 즉시 결제 (-${formatWon(fee)})`
  });
  return { state: next, fee, charged: fee, overcharged, declined: false };
}

/**
 * AFTER refactoring — Pure Query only: zero side effects no matter how many times called.
 */
export function runSeparatedQuery(state, callerLabel = '요금 확인(Query)') {
  const fee = calculateFee(state.minutes, state.discountWon, state.rateRule);
  const next = { ...state, logs: [...state.logs] };
  next.queryCount += 1;
  next.lastDisplayedFee = fee;
  next.logs.unshift({
    kind: 'query',
    caller: callerLabel,
    call: 'calculateFee(car)',
    detail: `요금 ${formatWon(fee)}만 반환 · 카드 결제 0원 (상태 변화 없음)`
  });
  return { state: next, fee };
}

/**
 * AFTER refactoring — Pure Modifier only: performs the charge explicitly (returns void/status).
 */
export function runSeparatedModifier(state, callerLabel = '결제 실행(Modifier)') {
  const fee = calculateFee(state.minutes, state.discountWon, state.rateRule);
  const next = { ...state, logs: [...state.logs] };

  if (fee === 0) {
    next.logs.unshift({
      kind: 'query',
      caller: callerLabel,
      call: 'chargeFee(car)',
      detail: '요금이 0원이라 카드 결제를 건너뛰고 차단기를 열었습니다.'
    });
    return { state: next, charged: 0, declined: false };
  }

  if (next.balance < fee) {
    next.insufficientCount += 1;
    next.logs.unshift({
      kind: 'danger',
      caller: callerLabel,
      call: 'chargeFee(car)',
      detail: `결제 실패 — 카드 잔액 부족 (필요 ${formatWon(fee)}, 남은 잔액 ${formatWon(next.balance)})`
    });
    return { state: next, charged: 0, declined: true };
  }

  next.balance -= fee;
  next.chargeCount += 1;
  next.totalCharged += fee;
  next.logs.unshift({
    kind: 'modifier',
    caller: callerLabel,
    call: 'chargeFee(car)',
    detail: `명시적 결제 실행 (-${formatWon(fee)}, 누적 ${next.chargeCount}회)`
  });
  return { state: next, charged: fee, declined: false };
}

export function evaluateQuiz(answers) {
  let correct = 0;
  const details = QUIZ_ITEMS.map(item => {
    const picked = answers?.[item.id] ?? null;
    const isCorrect = picked === item.answer;
    if (isCorrect) correct += 1;
    return { id: item.id, picked, answer: item.answer, isCorrect };
  });
  return {
    total: QUIZ_ITEMS.length,
    answered: details.filter(d => d.picked !== null).length,
    correct,
    details
  };
}
