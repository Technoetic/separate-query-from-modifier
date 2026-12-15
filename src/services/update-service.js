export class UpdateService {
  #base;
  #loaded;
  #fetch;
  #pending;
  #available;

  constructor(baseUrl, embeddedBuild, fetchVersion = globalThis.fetch.bind(globalThis)) {
    this.#base = new URL(baseUrl);
    this.#loaded = embeddedBuild;
    this.#fetch = fetchVersion;
  }

  get loadedBuild() {
    return this.#loaded;
  }

  get availableBuild() {
    return this.#available;
  }

  check() {
    if (!this.#loaded || this.#loaded === '__BUILD_ID__') return Promise.resolve(false);
    // Deduplicate concurrent checks from focus, BFCache restoration, and navigation.
    this.#pending ??= this.#readVersion().finally(() => { this.#pending = undefined; });
    return this.#pending;
  }

  async #readVersion() {
    const url = new URL('version.json', this.#base);
    url.searchParams.set('_t', Date.now().toString());
    try {
      const response = await this.#fetch(url, {
        cache: 'no-store',
        redirect: 'error',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(3000)
      });
      if (!response.ok) throw new Error('Version unavailable');
      const { build } = await response.json();
      if (typeof build !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(build)) {
        throw new Error('Invalid build identity');
      }
      // Strict inequality detects both forward deploys (A -> B) and rollbacks (B -> A).
      this.#available = build === this.#loaded ? undefined : build;
    } catch {
      this.#available = undefined;
    }
    return Boolean(this.#available);
  }

  targetUrl(input) {
    const target = new URL(input, this.#base);
    if (target.origin !== this.#base.origin) {
      throw new TypeError('Expected a same-origin navigation');
    }
    if (this.#available) {
      if (this.#base.searchParams.get('__build') === this.#available) {
        target.searchParams.set('__refresh', Date.now().toString());
      }
      target.searchParams.set('__build', this.#available);
    }
    return target.href;
  }
}

export class NavigationController {
  #view;
  #updates;
  #canReload;
  #onDeferredUpdate;
  #controller;
  #navigation = 0;

  constructor({
    view = window,
    updateService,
    canReload = () => true,
    onDeferredUpdate = () => {}
  } = {}) {
    this.#view = view;
    this.#updates = updateService ?? new UpdateService(
      view.location.href,
      view.document.querySelector('meta[name="app-build"]')?.content,
      view.fetch.bind(view)
    );
    this.#canReload = canReload;
    this.#onDeferredUpdate = onDeferredUpdate;
  }

  start() {
    this.dispose();
    const controller = new AbortController();
    this.#controller = controller;
    const { signal } = controller;
    const view = this.#view;
    const doc = view.document;

    this.markCurrentSection();

    view.addEventListener('hashchange', () => {
      this.markCurrentSection();
      void this.#checkNavigation();
    }, { signal });

    doc.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
          event.altKey || event.shiftKey) return;
      const link = event.target.closest?.('a[href^="#"]');
      if (link && !link.target && !link.hasAttribute('download') && link.href === view.location.href) {
        void this.#checkNavigation();
      }
    }, { signal });

    view.addEventListener('pagehide', () => { this.#navigation += 1; }, { signal });
    view.addEventListener('pageshow', event => {
      if (event.persisted) void this.#checkPassive();
    }, { signal });
    view.addEventListener('focus', () => { void this.#checkPassive(); }, { signal });
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'visible') void this.#checkPassive();
    }, { signal });

    const entry = view.performance?.getEntriesByType?.('navigation')?.[0];
    if (entry && ['navigate', 'reload'].includes(entry.type) && doc.visibilityState === 'visible') {
      void this.#checkNavigation(true);
    } else {
      void this.#checkPassive();
    }
  }

  markCurrentSection() {
    const rawHash = this.#view.location.hash || '#intro';
    const navHash = rawHash === '#story' ? '#intro' : rawHash;
    for (const link of this.#view.document.querySelectorAll('nav a[href^="#"]')) {
      if (link.getAttribute('href') === navHash) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }

  async #checkPassive() {
    const hasUpdate = await this.#updates.check();
    if (hasUpdate && !this.#canReload()) {
      this.#onDeferredUpdate(this.#updates.availableBuild);
    }
  }

  async #checkNavigation(initial = false) {
    const turn = ++this.#navigation;
    const view = this.#view;
    const doc = view.document;
    const url = view.location.href;
    const hasUpdate = await this.#updates.check();

    if (!hasUpdate || turn !== this.#navigation || view.location.href !== url ||
        doc.visibilityState !== 'visible') {
      return;
    }

    // Recheck dirty/in-flight work immediately before applying a full-document transition.
    if (!this.#canReload()) {
      this.#onDeferredUpdate(this.#updates.availableBuild);
      return;
    }

    const destination = new URL(this.#updates.targetUrl(url));
    if (initial && new URL(url).searchParams.get('__build') === destination.searchParams.get('__build')) {
      return;
    }
    view.location.replace(destination.href);
  }

  dispose() {
    this.#navigation += 1;
    this.#controller?.abort();
    this.#controller = undefined;
  }
}
