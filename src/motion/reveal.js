/**
 * Scroll-entrance reveal controller compliant with webapp7 motion rules:
 * - Content is complete in HTML without JS.
 * - Initial hidden offset is applied only by script, never to above-the-fold hero.
 * - Deep-linked hash targets, hashchange, scroll fallback, reduced motion, print,
 *   and BFCache restoration always settle cleanly with zero stuck invisible sections.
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
    const hashId = this.#currentHashId();

    for (const el of this.#elements) {
      const rect = el.getBoundingClientRect?.();
      const inView = rect && rect.top < (view.innerHeight || 900) * 0.94;
      if (inView || this.#matchesHash(el, hashId)) {
        el.classList.add('is-revealed');
      } else {
        el.classList.add('reveal-ready');
      }
    }

    this.#observePending();

    view.addEventListener('beforeprint', () => this.#revealAll(), { signal });
    view.addEventListener('hashchange', () => {
      this.#revealHashTarget();
      this.#checkVisible();
    }, { signal });
    view.addEventListener('scroll', () => this.#checkVisible(), { passive: true, signal });
    view.addEventListener('pageshow', event => {
      if (event.persisted) {
        this.#observer?.disconnect();
        this.#revealHashTarget();
        this.#checkVisible();
        this.#observePending();
      }
    }, { signal });
  }

  #currentHashId() {
    const raw = this.#view.location?.hash || '';
    if (!raw || raw === '#') return '';
    try {
      return decodeURIComponent(raw.slice(1));
    } catch {
      return raw.slice(1);
    }
  }

  #matchesHash(el, hashId) {
    if (!hashId) return false;
    if (el.id && el.id === hashId) return true;
    const target = this.#view.document?.getElementById?.(hashId);
    return Boolean(target && typeof el.contains === 'function' && el.contains(target));
  }

  #revealHashTarget() {
    const hashId = this.#currentHashId();
    if (!hashId) return;
    for (const el of this.#elements) {
      if (this.#matchesHash(el, hashId)) {
        this.#revealElement(el);
      }
    }
  }

  #checkVisible() {
    const thresholdY = (this.#view.innerHeight || 900) * 0.96;
    let remaining = 0;
    for (const el of this.#elements) {
      if (el.classList.contains('is-revealed')) continue;
      const rect = el.getBoundingClientRect?.();
      if (rect && rect.top < thresholdY) {
        this.#revealElement(el);
      } else {
        remaining += 1;
      }
    }
    if (remaining === 0) {
      this.#observer?.disconnect();
      this.#observer = undefined;
    }
  }

  #revealElement(el) {
    el.classList.remove('reveal-ready');
    el.classList.add('is-revealed');
    this.#observer?.unobserve(el);
  }

  #observePending() {
    const view = this.#view;
    const pending = this.#elements.filter(el => el.classList.contains('reveal-ready') && !el.classList.contains('is-revealed'));
    if (!pending.length) return;

    this.#observer = new view.IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            this.#revealElement(entry.target);
          }
        }
      },
      { threshold: 0.01 }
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
