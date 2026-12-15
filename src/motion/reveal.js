/**
 * Scroll-entrance reveal controller compliant with webapp7 motion rules:
 * - Content is complete in HTML without JS.
 * - Initial hidden offset is applied only by script, never to above-the-fold hero.
 * - Reduced motion, print, and BFCache restoration always settle cleanly.
 */
export class RevealController {
  #view;
  #observer;
  #controller;
  #elements = [];

  constructor(view = window) {
    this.#view = view;
  }

  start() {
    this.dispose();
    const view = this.#view;
    const doc = view.document;
    this.#elements = Array.from(doc.querySelectorAll('[data-reveal]'));
    if (!this.#elements.length) return;

    const reduced = view.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced || typeof view.IntersectionObserver !== 'function') {
      this.#revealAll();
      return;
    }

    this.#controller = new AbortController();
    const { signal } = this.#controller;

    for (const el of this.#elements) {
      const rect = el.getBoundingClientRect?.();
      if (rect && rect.top < view.innerHeight * 0.92) {
        el.classList.add('is-revealed');
      } else {
        el.classList.add('reveal-ready');
      }
    }

    this.#observePending();

    view.addEventListener('beforeprint', () => this.#revealAll(), { signal });
    view.addEventListener('pageshow', event => {
      if (event.persisted) {
        this.#observer?.disconnect();
        this.#observePending();
      }
    }, { signal });
  }

  #observePending() {
    const view = this.#view;
    const pending = this.#elements.filter(el => el.classList.contains('reveal-ready') && !el.classList.contains('is-revealed'));
    if (!pending.length) return;

    this.#observer = new view.IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            this.#observer?.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08 }
    );
    for (const el of pending) this.#observer.observe(el);
  }

  #revealAll() {
    this.#observer?.disconnect();
    this.#observer = undefined;
    for (const el of this.#elements) {
      el.classList.remove('reveal-ready');
      el.classList.add('is-revealed');
    }
  }

  dispose() {
    this.#observer?.disconnect();
    this.#observer = undefined;
    this.#controller?.abort();
    this.#controller = undefined;
  }
}
