import assert from 'node:assert/strict';
import test from 'node:test';
import { RevealController } from '../src/motion/reveal.js';

function makeEl(id, top) {
  const classes = new Set();
  return {
    id,
    classes,
    getBoundingClientRect: () => ({ top }),
    contains: () => false,
    classList: {
      add: c => classes.add(c),
      remove: c => classes.delete(c),
      contains: c => classes.has(c)
    }
  };
}

test('RevealController settles all elements immediately when prefers-reduced-motion is enabled', () => {
  const el = makeEl('story', 1400);
  const view = {
    location: { hash: '' },
    document: { querySelectorAll: () => [el] },
    matchMedia: () => ({ matches: true }),
    IntersectionObserver: function () { throw new Error('must not instantiate observer'); }
  };

  const reveal = new RevealController(view);
  reveal.start();
  assert.equal(el.classes.has('is-revealed'), true);
  assert.equal(el.classes.has('reveal-ready'), false);
  reveal.dispose();
});

test('RevealController reveals offscreen elements on beforeprint and disconnects observer', () => {
  let disconnected = false;
  let printListener = null;
  const el = makeEl('lab', 2000);
  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() { disconnected = true; }
  }
  const view = {
    innerHeight: 800,
    location: { hash: '' },
    document: { querySelectorAll: () => [el], getElementById: () => null },
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: FakeObserver,
    addEventListener(type, fn) {
      if (type === 'beforeprint') printListener = fn;
    }
  };

  const reveal = new RevealController(view);
  reveal.start();
  assert.equal(el.classes.has('reveal-ready'), true);
  assert.equal(el.classes.has('is-revealed'), false);

  printListener();
  assert.equal(disconnected, true);
  assert.equal(el.classes.has('reveal-ready'), false);
  assert.equal(el.classes.has('is-revealed'), true);
  reveal.dispose();
});

test('RevealController reveals deep-linked hash targets immediately on load and hashchange', () => {
  const story = makeEl('story', 1200);
  const lab = makeEl('lab', 2200);
  const quiz = makeEl('quiz', 3400);
  const listeners = new Map();
  class FakeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const view = {
    innerHeight: 800,
    location: { hash: '#lab' },
    document: {
      querySelectorAll: () => [story, lab, quiz],
      getElementById: id => ({ story, lab, quiz }[id] || null)
    },
    matchMedia: () => ({ matches: false }),
    IntersectionObserver: FakeObserver,
    addEventListener(type, fn) {
      listeners.set(type, fn);
    }
  };

  const reveal = new RevealController(view);
  reveal.start();
  assert.equal(lab.classes.has('is-revealed'), true);
  assert.equal(lab.classes.has('reveal-ready'), false);
  assert.equal(quiz.classes.has('reveal-ready'), true);

  view.location.hash = '#quiz';
  listeners.get('hashchange')();
  assert.equal(quiz.classes.has('is-revealed'), true);
  assert.equal(quiz.classes.has('reveal-ready'), false);
  reveal.dispose();
});
