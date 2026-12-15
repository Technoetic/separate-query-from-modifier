import {
  DEFAULT_RATE_RULE,
  createKioskState,
  formatWon,
  runMixedCheckAndCharge,
  runSeparatedModifier,
  runSeparatedQuery
} from '../model.js';

const HERO_SCENARIO = Object.freeze({
  id: 'hero-demo',
  plate: '12가 3456',
  minutes: 70,
  initialBalance: 20000,
  discountWon: 0
});

export class HeroStageScreen {
  #root;
  #controller;
  #mode = 'mixed';
  #state = createKioskState(HERO_SCENARIO, DEFAULT_RATE_RULE);
  #lastEvent = null;
  #shakeToken = 0;

  constructor(root) {
    this.#root = root;
  }

  get state() {
    return this.#state;
  }

  get mode() {
    return this.#mode;
  }

  mount() {
    this.dispose();
    this.#controller = new AbortController();
    this.#root.addEventListener('click', event => this.#onClick(event), {
      signal: this.#controller.signal
    });
    this.#render();
  }

  dispose() {
    this.#controller?.abort();
    this.#controller = undefined;
  }

  #onClick(event) {
    const modeBtn = event.target.closest?.('button[data-hero-mode]');
    if (modeBtn) {
      const next = modeBtn.dataset.heroMode;
      if (next === 'mixed' || next === 'separated') {
        this.#mode = next;
        this.#state = createKioskState(HERO_SCENARIO, DEFAULT_RATE_RULE);
        this.#lastEvent = {
          kind: next === 'separated' ? 'safe' : 'neutral',
          badge: next === 'separated' ? 'CQS 분리 완료' : '혼합 함수 모드',
          delta: '',
          note: next === 'separated'
            ? '이제 요금 확인(Query)을 아무리 눌러도 카드가 결제되지 않습니다.'
            : '버튼을 눌러 요금을 확인해 보세요. 숨은 카드 결제가 함께 터집니다.'
        };
        this.#render();
      }
      return;
    }

    const actionBtn = event.target.closest?.('button[data-hero-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.heroAction;

    if (action === 'mixed-tap') {
      const res = runMixedCheckAndCharge(this.#state, '히어로 키오스크');
      this.#state = res.state;
      this.#shakeToken += 1;
      this.#lastEvent = {
        kind: 'danger',
        badge: res.declined
          ? '잔액 부족 오류!'
          : this.#state.chargeCount > 1
            ? `중복 결제 경보 ×${this.#state.chargeCount}`
            : '조회했는데 즉시 결제됨!',
        delta: res.charged > 0 ? `-${formatWon(res.charged)}` : '결제 거절',
        note: res.declined
          ? '조회만 하려다 카드 한도까지 바닥났습니다.'
          : `요금 ${formatWon(res.fee)}을 확인했을 뿐인데 카드에서 ${formatWon(res.charged)}이 빠졌습니다.`
      };
      this.#render(true);
      return;
    }

    if (action === 'sep-query') {
      const res = runSeparatedQuery(this.#state, '히어로 질의');
      this.#state = res.state;
      this.#lastEvent = {
        kind: 'safe',
        badge: `순수 조회 ${this.#state.queryCount}회 · 결제 0원`,
        delta: '0원 출금 ✓',
        note: `calculateFee(car) → ${formatWon(res.fee)} 반환. 잔액은 그대로 철벽 유지!`
      };
      this.#render(true);
      return;
    }

    if (action === 'sep-modifier') {
      const res = runSeparatedModifier(this.#state, '히어로 결제');
      this.#state = res.state;
      this.#lastEvent = {
        kind: res.declined ? 'danger' : 'modifier',
        badge: res.declined ? '잔액 부족' : `명시적 결제 ${this.#state.chargeCount}회 완료`,
        delta: res.charged > 0 ? `-${formatWon(res.charged)}` : '결제 없음',
        note: res.declined
          ? '카드 잔액이 부족해 결제가 거절되었습니다.'
          : `원하는 순간에만 chargeFee(car)로 정확히 ${formatWon(res.charged)}을 결제했습니다.`
      };
      this.#render(true);
      return;
    }

    if (action === 'reset') {
      this.#state = createKioskState(HERO_SCENARIO, DEFAULT_RATE_RULE);
      this.#lastEvent = null;
      this.#render();
    }
  }

  #render(animatePulse = false) {
    const isSeparated = this.#mode === 'separated';
    const isChaos = !isSeparated && (this.#state.chargeCount >= 1 || this.#state.insufficientCount > 0);
    const isCritical = !isSeparated && (this.#state.chargeCount >= 2 || this.#state.insufficientCount > 0);

    const shell = document.createElement('div');
    shell.className = `cyber-kiosk ${isSeparated ? 'is-separated' : 'is-mixed'}${isCritical ? ' is-critical' : ''}`;
    if (animatePulse && isChaos) {
      shell.classList.add(this.#shakeToken % 2 === 0 ? 'pulse-shake-a' : 'pulse-shake-b');
    }

    // Header bar with live mode switcher
    const top = document.createElement('div');
    top.className = 'ck-head';

    const statusWrap = document.createElement('div');
    statusWrap.className = 'ck-status';
    const dot = document.createElement('span');
    dot.className = 'ck-dot';
    dot.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.textContent = isSeparated ? 'TERMINAL · CQS SEPARATED' : 'TERMINAL · MIXED HAZARD';
    statusWrap.append(dot, title);

    const switcher = document.createElement('div');
    switcher.className = 'ck-switch';
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', '히어로 키오스크 모드 전환');

    const btnMixed = document.createElement('button');
    btnMixed.type = 'button';
    btnMixed.className = 'ck-tab is-mixed';
    btnMixed.dataset.heroMode = 'mixed';
    btnMixed.setAttribute('aria-pressed', String(!isSeparated));
    btnMixed.textContent = '변경 전 (위험)';

    const btnSep = document.createElement('button');
    btnSep.type = 'button';
    btnSep.className = 'ck-tab is-sep';
    btnSep.dataset.heroMode = 'separated';
    btnSep.setAttribute('aria-pressed', String(isSeparated));
    btnSep.textContent = '✂️ 분리 후 (안전)';

    switcher.append(btnMixed, btnSep);
    top.append(statusWrap, switcher);

    // LCD telemetry deck
    const deck = document.createElement('div');
    deck.className = 'ck-deck';

    const plateRow = document.createElement('div');
    plateRow.className = 'ck-plate-row';
    const plate = document.createElement('span');
    plate.className = 'ck-plate';
    plate.textContent = `차량 ${this.#state.plate} · 70분 주차`;
    const alertBadge = document.createElement('span');
    alertBadge.className = `ck-badge is-${this.#lastEvent?.kind || (isSeparated ? 'safe' : 'neutral')}`;
    alertBadge.textContent = this.#lastEvent?.badge || (isSeparated ? '질의·변경 분리됨' : '버튼을 눌러 테스트');
    plateRow.append(plate, alertBadge);

    const balanceWrap = document.createElement('div');
    balanceWrap.className = 'ck-balance-wrap';

    const balBlock = document.createElement('div');
    const balLabel = document.createElement('span');
    balLabel.className = 'ck-label';
    balLabel.textContent = '내 카드 잔액';
    const balVal = document.createElement('strong');
    balVal.className = `ck-balance${isCritical ? ' is-danger' : isSeparated ? ' is-safe' : ''}`;
    balVal.textContent = formatWon(this.#state.balance);
    balBlock.append(balLabel, balVal);

    const counterBlock = document.createElement('div');
    counterBlock.className = 'ck-counters';
    counterBlock.append(
      this.#miniStat('조회 횟수', `${this.#state.queryCount}회`, isSeparated && this.#state.queryCount > 0 ? 'is-cyan' : ''),
      this.#miniStat('카드 결제', `${this.#state.chargeCount}회`, this.#state.chargeCount > 1 ? 'is-danger' : this.#state.chargeCount === 1 && isSeparated ? 'is-emerald' : '')
    );

    if (animatePulse && this.#lastEvent?.delta) {
      const spark = document.createElement('span');
      spark.className = `ck-spark is-${this.#lastEvent.kind}`;
      spark.setAttribute('aria-hidden', 'true');
      spark.textContent = this.#lastEvent.delta;
      balanceWrap.append(spark);
    }

    balanceWrap.append(balBlock, counterBlock);
    deck.append(plateRow, balanceWrap);

    // Interactive arcade buttons
    const controls = document.createElement('div');
    controls.className = 'ck-actions';

    if (!isSeparated) {
      const tapBtn = document.createElement('button');
      tapBtn.type = 'button';
      tapBtn.className = 'ck-btn ck-btn-hazard';
      tapBtn.dataset.heroAction = 'mixed-tap';
      tapBtn.textContent = this.#state.chargeCount === 0
        ? '⚡ 요금 확인 눌러보기 (2,000원)'
        : `⚡ 한 번 더 확인해보기 (현재 ${this.#state.chargeCount}회 결제됨!)`;

      const splitHint = document.createElement('button');
      splitHint.type = 'button';
      splitHint.className = 'ck-btn ck-btn-split';
      splitHint.dataset.heroMode = 'separated';
      splitHint.textContent = '✂️ 질의·변경으로 분리해 고치기';

      controls.append(tapBtn, splitHint);
    } else {
      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'ck-btn ck-btn-query';
      qBtn.dataset.heroAction = 'sep-query';
      qBtn.textContent = '🔍 calculateFee() · 요금 확인 (0원)';

      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = 'ck-btn ck-btn-modifier';
      mBtn.dataset.heroAction = 'sep-modifier';
      mBtn.textContent = '💳 chargeFee() · 출차 결제 (1회)';

      controls.append(qBtn, mBtn);
    }

    // Live single-line code trace
    const trace = document.createElement('div');
    trace.className = `ck-trace is-${this.#lastEvent?.kind || (isSeparated ? 'safe' : 'neutral')}`;
    trace.setAttribute('role', 'status');
    trace.setAttribute('aria-live', 'polite');

    const codeLine = document.createElement('code');
    if (!isSeparated) {
      codeLine.textContent = isChaos
        ? 'checkAndCharge(car) → charge(2000) + return 2000  // 부수 효과 발동!'
        : 'function checkAndCharge(car) { charge(fee); return fee; }';
    } else if (this.#lastEvent?.kind === 'modifier') {
      codeLine.textContent = 'chargeFee(car) → cardTerminal.charge(2000)  // 명시적 변경';
    } else {
      codeLine.textContent = 'calculateFee(car) → return 2000  // 부수 효과 0 · 안전 반복 조회';
    }

    const noteLine = document.createElement('span');
    noteLine.className = 'ck-note';
    noteLine.textContent = this.#lastEvent?.note || '지금 버튼을 2~3번 연타해 혼합 함수의 중복 결제 사고를 직접 터뜨려 보세요.';

    const footerRow = document.createElement('div');
    footerRow.className = 'ck-foot';
    footerRow.append(noteLine);

    if (this.#state.queryCount > 0 || this.#state.chargeCount > 0) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'ck-reset';
      resetBtn.dataset.heroAction = 'reset';
      resetBtn.textContent = '초기화';
      footerRow.append(resetBtn);
    }

    trace.append(codeLine, footerRow);
    shell.append(top, deck, controls, trace);
    this.#root.replaceChildren(shell);
  }

  #miniStat(label, value, cls) {
    const box = document.createElement('div');
    box.className = `ck-stat ${cls}`.trim();
    const l = document.createElement('span');
    l.textContent = label;
    const v = document.createElement('strong');
    v.textContent = value;
    box.append(l, v);
    return box;
  }
}
