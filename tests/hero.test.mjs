import assert from 'node:assert/strict';
import test from 'node:test';
import { RevealController } from '../src/motion/reveal.js';

test('RevealController settles all elements immediately when prefers-reduced-motion is enabled', () => {
  const classes = new Set();
  const el = {
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c)
    }
  };
  const view = {
    document: { querySelectorAll: () => [el] },
    matchMedia: () => ({ matches: true }),
    IntersectionObserver: function () { throw new Error('must not instantiate observer'); }
  };

  const reveal = new RevealController(view);
  reveal.start();
  assert.equal(classes.has('is-revealed'), true);
  assert.equal(classes.has('reveal-ready'), false);
  reveal.dispose();
});

test('RevealController reveals offscreen elements on beforeprint and disconnects observer', () => {
  const classes = new Set();
  let disconnected = false;
  let printListener = null;
  const el = {
    getBoundingClientRect: () => ({ top: 2000 }),
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c)
    }
  };
  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() { disconnected = true; }
  }
  const view = {
    innerHeight: 800,
    document: { querySelectorAll: () => [el] },
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: FakeObserver,
    addEventListener(type, fn) {
      if (type === 'beforeprint') printListener = fn;
    }
  };

  const reveal = new RevealController(view);
  reveal.start();
  assert.equal(classes.has('reveal-ready'), true);
  assert.equal(classes.has('is-revealed'), false);

  printListener();
  assert.equal(disconnected, true);
  assert.equal(classes.has('reveal-ready'), false);
  assert.equal(classes.has('is-revealed'), true);
  reveal.dispose();
});
