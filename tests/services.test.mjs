import assert from 'node:assert/strict';
import test from 'node:test';
import { ScenarioService } from '../src/services/scenario-service.js';
import { NavigationController, UpdateService } from '../src/services/update-service.js';

const validPayload = {
  schema: 1,
  rateRule: { graceMinutes: 30, unitMinutes: 10, unitWon: 500, dailyCapWon: 15000 },
  scenarios: [
    { id: 's1', title: '일반', summary: '요약', plate: '12가 3456', minutes: 70, initialBalance: 20000, discountWon: 0 }
  ]
};

test('ScenarioService loads data, handles HTTP/JSON errors, and retries cleanly', async () => {
  let attempt = 0;
  const service = new ScenarioService('https://example.test/assets/scenarios.json', async () => {
    attempt += 1;
    if (attempt === 1) return { ok: false, status: 503 };
    if (attempt === 2) return { ok: true, json: async () => { throw new SyntaxError('bad json'); } };
    return { ok: true, json: async () => validPayload };
  });

  await assert.rejects(() => service.load(), /HTTP 503/);
  await assert.rejects(() => service.load({ force: true }), /해석할 수 없습니다/);
  const ok = await service.load({ force: true });
  assert.equal(ok.stale, false);
  assert.equal(ok.data.scenarios[0].id, 's1');
});

test('ScenarioService aborts older requests and discards stale responses', async () => {
  const resolvers = [];
  const aborted = [];
  const service = new ScenarioService('https://example.test/assets/scenarios.json', (_url, opts) => {
    return new Promise((resolve, reject) => {
      opts.signal.addEventListener('abort', () => {
        aborted.push(true);
        reject(new DOMException('aborted', 'AbortError'));
      });
      resolvers.push(resolve);
    });
  });

  const first = service.load({ force: true });
  const second = service.load({ force: true });
  assert.equal(aborted.length, 1);

  resolvers[1]({ ok: true, json: async () => validPayload });
  const [r1, r2] = await Promise.all([first, second]);
  assert.equal(r1.stale, true);
  assert.equal(r2.stale, false);
  assert.equal(r2.data.scenarios.length, 1);
});

test('UpdateService detects both forward deploy (A -> B) and rollback (B -> A), survives errors', async () => {
  let serverBuild = 'build-a';
  const updater = new UpdateService('https://example.test/app/', 'build-a', async () => ({
    ok: true,
    json: async () => ({ build: serverBuild })
  }));

  assert.equal(await updater.check(), false);
  serverBuild = 'build-b';
  assert.equal(await updater.check(), true);
  assert.equal(updater.availableBuild, 'build-b');
  assert.match(updater.targetUrl('https://example.test/app/#lab'), /__build=build-b#lab$/);

  // Rollback B -> A from a tab running B
  const rollbackUpdater = new UpdateService('https://example.test/app/', 'build-b', async () => ({
    ok: true,
    json: async () => ({ build: 'build-a' })
  }));
  assert.equal(await rollbackUpdater.check(), true);
  assert.equal(rollbackUpdater.availableBuild, 'build-a');

  // Network/invalid error keeps current app usable
  const offline = new UpdateService('https://example.test/app/', 'build-a', async () => {
    throw new Error('offline');
  });
  assert.equal(await offline.check(), false);
  assert.equal(offline.availableBuild, undefined);
});

test('NavigationController reloads on clean navigation and protects dirty drafts before transition', async () => {
  const listeners = new Map();
  const replaced = [];
  let dirty = true;
  let deferredCalls = 0;

  const doc = {
    visibilityState: 'visible',
    querySelector: () => ({ content: 'build-a' }),
    querySelectorAll: () => [],
    addEventListener(type, fn, opts) {
      listeners.set('doc:' + type, fn);
      opts?.signal?.addEventListener('abort', () => listeners.delete('doc:' + type));
    }
  };
  const view = {
    document: doc,
    location: {
      href: 'https://example.test/app/#lab',
      hash: '#lab',
      replace(url) { replaced.push(url); }
    },
    performance: { getEntriesByType: () => [] },
    addEventListener(type, fn, opts) {
      listeners.set('win:' + type, fn);
      opts?.signal?.addEventListener('abort', () => listeners.delete('win:' + type));
    }
  };

  const updater = new UpdateService('https://example.test/app/', 'build-a', async () => ({
    ok: true,
    json: async () => ({ build: 'build-b' })
  }));

  const nav = new NavigationController({
    view,
    updateService: updater,
    canReload: () => !dirty,
    onDeferredUpdate: () => { deferredCalls += 1; }
  });

  nav.start();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(replaced.length, 0);
  assert.ok(deferredCalls >= 1);

  // Navigating while dirty keeps the draft protected (no forced reload)
  view.location.hash = '#quiz';
  view.location.href = 'https://example.test/app/#quiz';
  listeners.get('win:hashchange')();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(replaced.length, 0);

  // Once clean, the very next navigation automatically transitions as a full document
  dirty = false;
  view.location.hash = '#intro';
  view.location.href = 'https://example.test/app/#intro';
  listeners.get('win:hashchange')();
  await new Promise(r => setTimeout(r, 15));
  assert.equal(replaced.length, 1);
  assert.match(replaced[0], /__build=build-b#intro$/);

  nav.dispose();
});
