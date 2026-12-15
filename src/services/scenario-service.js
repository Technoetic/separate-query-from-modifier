import { validateScenarioPayload } from '../model.js';

export class ScenarioService {
  #sourceUrl;
  #fetch;
  #controller;
  #requestId = 0;
  #cache;

  constructor(
    sourceUrl = new URL('../../assets/scenarios.json', import.meta.url),
    fetchImpl = globalThis.fetch.bind(globalThis)
  ) {
    this.#sourceUrl = sourceUrl instanceof URL ? sourceUrl : new URL(String(sourceUrl), import.meta.url);
    this.#fetch = fetchImpl;
  }

  async load({ force = false } = {}) {
    if (!force && this.#cache) {
      return { stale: false, data: this.#clone(this.#cache) };
    }

    this.#controller?.abort();
    const controller = new AbortController();
    this.#controller = controller;
    const requestId = ++this.#requestId;

    const url = new URL(this.#sourceUrl.href);
    if (force) url.searchParams.set('_retry', Date.now().toString());

    let response;
    try {
      response = await this.#fetch(url, {
        cache: force ? 'no-store' : 'default',
        credentials: 'same-origin',
        signal: controller.signal
      });
    } catch (error) {
      if (requestId !== this.#requestId || controller.signal.aborted) {
        return { stale: true, data: null };
      }
      throw new Error('네트워크 오류로 주차장 시나리오를 불러오지 못했습니다.', { cause: error });
    }

    if (requestId !== this.#requestId || controller.signal.aborted) {
      return { stale: true, data: null };
    }

    if (!response.ok) {
      throw new Error(`주차장 시나리오를 불러오지 못했습니다 (HTTP ${response.status}).`);
    }

    let raw;
    try {
      raw = await response.json();
    } catch (error) {
      if (requestId !== this.#requestId || controller.signal.aborted) {
        return { stale: true, data: null };
      }
      throw new Error('시나리오 JSON 형식을 해석할 수 없습니다.', { cause: error });
    }

    if (requestId !== this.#requestId || controller.signal.aborted) {
      return { stale: true, data: null };
    }

    const validated = validateScenarioPayload(raw);
    this.#cache = validated;
    return { stale: false, data: this.#clone(validated) };
  }

  dispose() {
    this.#requestId += 1;
    this.#controller?.abort();
    this.#controller = undefined;
  }

  #clone(data) {
    return {
      schema: data.schema,
      rateRule: { ...data.rateRule },
      scenarios: data.scenarios.map(item => ({ ...item }))
    };
  }
}
