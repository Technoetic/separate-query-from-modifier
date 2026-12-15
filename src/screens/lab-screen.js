import {
  calculateFee,
  createKioskState,
  formatWon,
  runMixedCheckAndCharge,
  runSeparatedModifier,
  runSeparatedQuery
} from '../model.js';

const MIXED_CODE = [
  { text: 'function checkAndCharge(car) {', tag: '' },
  { text: '  const fee = computeParkingFee(car.minutes);', tag: 'query' },
  { text: '  if (fee > 0) {', tag: 'modifier' },
  { text: '    cardTerminal.charge(car.card, fee); // 숨은 부수 효과!', tag: 'modifier' },
  { text: '  }', tag: 'modifier' },
  { text: '  return fee;', tag: 'query' },
  { text: '}', tag: '' }
];

const SEPARATED_CODE = [
  { text: '// 1. 순수 질의(Query) — 값만 반환, 부수 효과 0', tag: '' },
  { text: 'function calculateFee(car) {', tag: 'query' },
  { text: '  return computeParkingFee(car.minutes);', tag: 'query' },
  { text: '}', tag: 'query' },
  { text: '', tag: '' },
  { text: '// 2. 순수 변경(Modifier) — 상태 변경만 수행', tag: '' },
  { text: 'function chargeFee(car) {', tag: 'modifier' },
  { text: '  const fee = calculateFee(car); // 질의 재사용', tag: 'modifier' },
  { text: '  if (fee > 0) cardTerminal.charge(car.card, fee);', tag: 'modifier' },
  { text: '}', tag: 'modifier' }
];

export class LabScreen {
  #root;
  #service;
  #controller;
  #status = 'loading';
  #errorMessage = '';
  #payload = null;
  #selectedId = null;
  #mode = 'mixed';
  #kiosk = null;
  #lastHighlight = '';
  #draftMinutes = '';
  #dirty = false;
  #onDraftChange;

  constructor(root, scenarioService, { onDraftChange = () => {} } = {}) {
    this.#root = root;
    this.#service = scenarioService;
    this.#onDraftChange = onDraftChange;
  }

  hasDirtyDraft() {
    return this.#dirty;
  }

  async mount() {
    this.dispose();
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    this.#root.addEventListener('click', event => this.#onClick(event), { signal });
    this.#root.addEventListener('input', event => this.#onInput(event), { signal });
    await this.#loadData(false);
  }

  dispose() {
    this.#controller?.abort();
    this.#controller = undefined;
    this.#service.dispose();
  }

  async #loadData(force) {
    this.#status = 'loading';
    this.#errorMessage = '';
    this.#render();
    try {
      const { stale, data } = await this.#service.load({ force });
      if (stale) return;
      if (!data.scenarios.length) {
        this.#status = 'empty';
        this.#payload = null;
        this.#kiosk = null;
      } else {
        this.#status = 'ready';
        this.#payload = data;
        this.#selectScenario(data.scenarios[0].id);
      }
    } catch (error) {
      this.#status = 'error';
      this.#errorMessage = error?.message || '시나리오를 불러오지 못했습니다.';
    }
    this.#render();
  }

  #selectScenario(id) {
    const scenario = this.#payload?.scenarios.find(s => s.id === id) ?? this.#payload?.scenarios[0];
    if (!scenario) return;
    this.#selectedId = scenario.id;
    this.#kiosk = createKioskState(scenario, this.#payload.rateRule);
    this.#draftMinutes = String(scenario.minutes);
    this.#setDirty(false);
    this.#lastHighlight = '';
  }

  #setDirty(flag) {
    if (this.#dirty !== flag) {
      this.#dirty = flag;
      this.#onDraftChange(flag);
    }
  }

  #onInput(event) {
    const input = event.target.closest?.('input[data-lab-minutes]');
    if (!input) return;
    this.#draftMinutes = input.value;
    const isChanged = Number(input.value) !== this.#kiosk?.minutes;
    this.#setDirty(isChanged);
    const applyBtn = this.#root.querySelector('button[data-lab-action="apply-minutes"]');
    const cancelBtn = this.#root.querySelector('button[data-lab-action="cancel-minutes"]');
    const tag = this.#root.querySelector('[data-draft-tag]');
    if (applyBtn) applyBtn.disabled = !isChanged;
    if (cancelBtn) cancelBtn.hidden = !isChanged;
    if (tag) tag.hidden = !isChanged;
  }

  #onClick(event) {
    const retryBtn = event.target.closest?.('button[data-lab-action="retry"]');
    if (retryBtn) {
      void this.#loadData(true);
      return;
    }

    const scenarioBtn = event.target.closest?.('button[data-scenario-id]');
    if (scenarioBtn) {
      this.#selectScenario(scenarioBtn.dataset.scenarioId);
      this.#render();
      return;
    }

    const modeBtn = event.target.closest?.('button[data-mode]');
    if (modeBtn) {
      const nextMode = modeBtn.dataset.mode;
      if (nextMode !== this.#mode) {
        this.#mode = nextMode;
        const scenario = this.#payload.scenarios.find(s => s.id === this.#selectedId);
        const minutes = this.#kiosk.minutes;
        this.#kiosk = createKioskState({ ...scenario, minutes }, this.#payload.rateRule);
        this.#lastHighlight = '';
        this.#render();
      }
      return;
    }

    const actionBtn = event.target.closest?.('button[data-lab-action]');
    if (!actionBtn || !this.#kiosk) return;

    const action = actionBtn.dataset.labAction;
    if (action === 'apply-minutes') {
      const parsed = Math.max(0, Math.min(1440, Math.floor(Number(this.#draftMinutes) || 0)));
      const scenario = this.#payload.scenarios.find(s => s.id === this.#selectedId);
      this.#kiosk = createKioskState({ ...scenario, minutes: parsed }, this.#payload.rateRule);
      this.#draftMinutes = String(parsed);
      this.#setDirty(false);
      this.#lastHighlight = '';
      this.#render();
      return;
    }
    if (action === 'cancel-minutes') {
      this.#draftMinutes = String(this.#kiosk.minutes);
      this.#setDirty(false);
      this.#render();
      return;
    }
    if (action === 'reset') {
      this.#selectScenario(this.#selectedId);
      this.#render();
      return;
    }
    if (action === 'mixed-call') {
      this.#kiosk = runMixedCheckAndCharge(this.#kiosk, '운전자 버튼').state;
      this.#lastHighlight = 'both';
      this.#render();
      return;
    }
    if (action === 'mixed-preview-3x') {
      for (const label of ['전광판 표시', '모바일 앱 미리보기', '운전자 재확인']) {
        this.#kiosk = runMixedCheckAndCharge(this.#kiosk, label).state;
      }
      this.#lastHighlight = 'both';
      this.#render();
      return;
    }
    if (action === 'sep-query') {
      this.#kiosk = runSeparatedQuery(this.#kiosk, '요금 확인 버튼').state;
      this.#lastHighlight = 'query';
      this.#render();
      return;
    }
    if (action === 'sep-preview-3x') {
      for (const label of ['전광판 표시', '모바일 앱 미리보기', '운전자 재확인']) {
        this.#kiosk = runSeparatedQuery(this.#kiosk, label).state;
      }
      this.#lastHighlight = 'query';
      this.#render();
      return;
    }
    if (action === 'sep-modifier') {
      this.#kiosk = runSeparatedModifier(this.#kiosk, '결제 실행 버튼').state;
      this.#lastHighlight = 'modifier';
      this.#render();
      return;
    }
    if (action === 'sep-checkout') {
      this.#kiosk = runSeparatedQuery(this.#kiosk, '출차 1단계(질의)').state;
      this.#kiosk = runSeparatedModifier(this.#kiosk, '출차 2단계(변경)').state;
      this.#lastHighlight = 'both';
      this.#render();
    }
  }

  #render() {
    if (this.#status === 'loading') {
      const box = document.createElement('div');
      box.className = 'status-box';
      box.textContent = '주차장 정산 시나리오를 불러오는 중입니다…';
      this.#root.replaceChildren(box);
      return;
    }

    if (this.#status === 'error') {
      const box = document.createElement('div');
      box.className = 'status-box is-error';
      const msg = document.createElement('span');
      msg.textContent = this.#errorMessage;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn btn-secondary';
      retry.dataset.labAction = 'retry';
      retry.textContent = '다시 불러오기';
      box.append(msg, retry);
      this.#root.replaceChildren(box);
      return;
    }

    if (this.#status === 'empty' || !this.#kiosk) {
      const box = document.createElement('div');
      box.className = 'status-box';
      box.textContent = '표시할 주차장 시나리오가 없습니다.';
      this.#root.replaceChildren(box);
      return;
    }

    const frag = document.createDocumentFragment();
    const scenario = this.#payload.scenarios.find(s => s.id === this.#selectedId);
    const expectedFee = calculateFee(this.#kiosk.minutes, this.#kiosk.discountWon, this.#kiosk.rateRule);

    // Controls: scenarios + mode
    const controls = document.createElement('div');
    controls.className = 'lab-controls';

    const scenarioTabs = document.createElement('div');
    scenarioTabs.className = 'scenario-tabs';
    scenarioTabs.setAttribute('role', 'group');
    scenarioTabs.setAttribute('aria-label', '주차 차량 시나리오 선택');
    for (const item of this.#payload.scenarios) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab-btn';
      btn.dataset.scenarioId = item.id;
      btn.setAttribute('aria-pressed', String(item.id === this.#selectedId));
      btn.textContent = item.title;
      scenarioTabs.append(btn);
    }

    const modeTabs = document.createElement('div');
    modeTabs.className = 'mode-tabs';
    modeTabs.setAttribute('role', 'group');
    modeTabs.setAttribute('aria-label', '리팩토링 전후 모드 선택');

    const mixedTab = document.createElement('button');
    mixedTab.type = 'button';
    mixedTab.className = 'tab-btn is-modifier';
    mixedTab.dataset.mode = 'mixed';
    mixedTab.setAttribute('aria-pressed', String(this.#mode === 'mixed'));
    mixedTab.textContent = '변경 전 · 혼합 함수 (checkAndCharge)';

    const sepTab = document.createElement('button');
    sepTab.type = 'button';
    sepTab.className = 'tab-btn is-query';
    sepTab.dataset.mode = 'separated';
    sepTab.setAttribute('aria-pressed', String(this.#mode === 'separated'));
    sepTab.textContent = '변경 후 · 질의 / 변경 분리 (calculateFee + chargeFee)';

    modeTabs.append(mixedTab, sepTab);
    controls.append(scenarioTabs, modeTabs);
    frag.append(controls);

    // Main 2-column grid
    const grid = document.createElement('div');
    grid.className = 'lab-grid';

    // Left: interactive kiosk console
    const left = document.createElement('div');
    left.className = 'card kiosk-panel';

    const summaryP = document.createElement('p');
    summaryP.textContent = scenario.summary;
    left.append(summaryP);

    // Custom minutes input (dirty-draft demonstration for Rule 6)
    const customBar = document.createElement('div');
    customBar.className = 'custom-bar';
    const minLabel = document.createElement('label');
    minLabel.htmlFor = 'custom-minutes';
    minLabel.textContent = '주차 시간(분):';
    const minInput = document.createElement('input');
    minInput.id = 'custom-minutes';
    minInput.type = 'number';
    minInput.min = '0';
    minInput.max = '1440';
    minInput.step = '10';
    minInput.dataset.labMinutes = '1';
    minInput.value = this.#draftMinutes;

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-secondary';
    applyBtn.dataset.labAction = 'apply-minutes';
    applyBtn.textContent = '시간 적용';
    applyBtn.disabled = !this.#dirty;

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.dataset.labAction = 'cancel-minutes';
    cancelBtn.textContent = '취소';
    cancelBtn.hidden = !this.#dirty;

    const draftTag = document.createElement('span');
    draftTag.className = 'draft-tag';
    draftTag.dataset.draftTag = '1';
    draftTag.textContent = '편집 중 (미적용)';
    draftTag.hidden = !this.#dirty;

    customBar.append(minLabel, minInput, applyBtn, cancelBtn, draftTag);
    left.append(customBar);

    // Kiosk LCD readout
    const screen = document.createElement('div');
    screen.className = 'kiosk-screen';

    const topBar = document.createElement('div');
    topBar.className = 'kiosk-top';
    const plateSpan = document.createElement('span');
    plateSpan.className = 'kiosk-plate';
    plateSpan.textContent = `차량 ${this.#kiosk.plate} · ${this.#kiosk.minutes}분`;
    const modeSpan = document.createElement('span');
    modeSpan.textContent = this.#mode === 'mixed' ? '단일 혼합 버튼' : '질의 / 변경 분리 키오스크';
    topBar.append(plateSpan, modeSpan);

    const metrics = document.createElement('div');
    metrics.className = 'metrics-row';

    const isOvercharged = this.#kiosk.chargeCount > 1 || this.#kiosk.insufficientCount > 0;
    const isQueryOnlySafe = this.#kiosk.queryCount > 0 && this.#kiosk.chargeCount === 0;

    metrics.append(
      this.#metricTile(
        '표시된 요금 (질의 결과)',
        this.#kiosk.lastDisplayedFee === null ? `대기 (${formatWon(expectedFee)})` : formatWon(this.#kiosk.lastDisplayedFee),
        ''
      ),
      this.#metricTile(
        '카드 잔액 (초기 ' + formatWon(this.#kiosk.initialBalance) + ')',
        formatWon(this.#kiosk.balance),
        isOvercharged ? 'is-alert' : isQueryOnlySafe ? 'is-safe' : ''
      ),
      this.#metricTile(
        '조회 / 결제 횟수',
        `조회 ${this.#kiosk.queryCount}회 · 결제 ${this.#kiosk.chargeCount}회`,
        isOvercharged ? 'is-alert' : isQueryOnlySafe ? 'is-safe' : ''
      )
    );

    screen.append(topBar, metrics);
    left.append(screen);

    // Action buttons
    const actions = document.createElement('div');
    actions.className = 'action-row';
    if (this.#mode === 'mixed') {
      actions.append(
        this.#button('요금 확인 및 결제 호출', 'mixed-call', 'btn btn-modifier'),
        this.#button('전광판·앱 3회 조회 시뮬레이션', 'mixed-preview-3x', 'btn btn-secondary'),
        this.#button('초기화', 'reset', 'btn btn-ghost')
      );
    } else {
      actions.append(
        this.#button('1. 요금 확인 (Query)', 'sep-query', 'btn btn-primary'),
        this.#button('전광판·앱 3회 조회 (Query × 3)', 'sep-preview-3x', 'btn btn-secondary'),
        this.#button('2. 결제 실행 (Modifier)', 'sep-modifier', 'btn btn-modifier'),
        this.#button('출차 정산 (질의 → 변경)', 'sep-checkout', 'btn btn-secondary'),
        this.#button('초기화', 'reset', 'btn btn-ghost')
      );
    }
    left.append(actions);

    // Verdict bar
    const verdict = document.createElement('div');
    verdict.className = 'verdict-box';
    verdict.setAttribute('role', 'status');
    verdict.setAttribute('aria-live', 'polite');
    if (isOvercharged) {
      verdict.classList.add('is-danger');
      verdict.textContent = `부수 효과 사고 발생: 요금을 확인하려고 호출했는데 결제가 ${this.#kiosk.chargeCount}회(${formatWon(this.#kiosk.totalCharged)}) 실행${this.#kiosk.insufficientCount ? ` 및 잔액 부족 ${this.#kiosk.insufficientCount}회` : ''}되었습니다.`;
    } else if (this.#mode === 'separated' && this.#kiosk.queryCount >= 2 && this.#kiosk.chargeCount <= 1) {
      verdict.classList.add('is-pass');
      verdict.textContent = this.#kiosk.chargeCount === 0
        ? `질의 안전성 입증: calculateFee를 ${this.#kiosk.queryCount}번 연속 호출해도 카드 결제 0원, 잔액은 그대로입니다.`
        : `안전한 정산 완료: 조회 ${this.#kiosk.queryCount}회와 무관하게 결제는 명시 호출한 딱 1회(${formatWon(this.#kiosk.totalCharged)})만 실행되었습니다.`;
    } else if (this.#mode === 'mixed') {
      verdict.textContent = '위 버튼을 여러 번 눌러 보세요. 요금만 확인하고 싶어도 누를 때마다 카드가 다시 결제됩니다.';
    } else {
      verdict.textContent = '파란 Query 버튼은 몇 번 눌러도 잔액이 줄지 않습니다. 실제 결제는 주황 Modifier 버튼을 누를 때만 실행됩니다.';
    }
    left.append(verdict);

    // Execution log
    const logHeading = document.createElement('strong');
    logHeading.textContent = '호출 및 카드 단말기 기록';
    left.append(logHeading);

    const logList = document.createElement('ul');
    logList.className = 'log-list';
    if (this.#kiosk.logs.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'log-item';
      empty.textContent = '아직 호출 기록이 없습니다. 위 버튼을 눌러 동작을 비교해 보세요.';
      logList.append(empty);
    } else {
      for (const entry of this.#kiosk.logs) {
        const li = document.createElement('li');
        li.className = `log-item is-${entry.kind}`;
        const leftText = document.createElement('span');
        leftText.textContent = `[${entry.caller}] ${entry.detail}`;
        const codeSpan = document.createElement('span');
        codeSpan.className = 'log-code';
        codeSpan.textContent = entry.call;
        li.append(leftText, codeSpan);
        logList.append(li);
      }
    }
    left.append(logList);

    // Right: synchronized code view
    const right = document.createElement('div');
    right.className = 'code-box';

    const codeHead = document.createElement('div');
    codeHead.className = 'code-head';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = this.#mode === 'mixed'
      ? '변경 전 · 혼합 함수 (Query + Modifier 혼재)'
      : '변경 후 · 질의 함수와 변경 함수 분리';
    const badge = document.createElement('span');
    badge.className = this.#mode === 'mixed' ? 'pill pill-modifier' : 'pill pill-pass';
    badge.textContent = this.#mode === 'mixed' ? '부수 효과 숨어 있음' : 'CQS 원칙 준수';
    codeHead.append(titleSpan, badge);

    const pre = document.createElement('pre');
    pre.className = 'code-lines';
    const lines = this.#mode === 'mixed' ? MIXED_CODE : SEPARATED_CODE;
    for (const line of lines) {
      const span = document.createElement('span');
      span.className = 'code-line';
      if (line.tag === 'query' && (this.#lastHighlight === 'query' || this.#lastHighlight === 'both')) {
        span.classList.add('hl-query');
      } else if (line.tag === 'modifier' && (this.#lastHighlight === 'modifier' || this.#lastHighlight === 'both')) {
        span.classList.add('hl-modifier');
      }
      span.textContent = line.text || ' ';
      pre.append(span);
    }

    const caption = document.createElement('div');
    caption.className = 'code-caption';
    caption.textContent = this.#mode === 'mixed'
      ? 'checkAndCharge는 값을 반환(return fee)하면서 동시에 카드 결제(charge)를 실행합니다. 전광판·앱 미리보기·테스트처럼 값만 필요한 호출자까지 결제를 일으킵니다.'
      : 'calculateFee는 몇 번 호출해도 상태 변화가 없는 순수 질의입니다. chargeFee는 내부에서 calculateFee를 재사용해 중복 계산을 없애고, 상태 변경만 명시적으로 맡습니다.';

    right.append(codeHead, pre, caption);
    grid.append(left, right);
    frag.append(grid);
    this.#root.replaceChildren(frag);
  }

  #metricTile(label, value, extraClass) {
    const tile = document.createElement('div');
    tile.className = `metric-tile ${extraClass}`.trim();
    const l = document.createElement('span');
    l.className = 'metric-label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'metric-value';
    v.textContent = value;
    tile.append(l, v);
    return tile;
  }

  #button(label, action, className) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.dataset.labAction = action;
    btn.textContent = label;
    return btn;
  }
}
