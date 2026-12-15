import { QUIZ_ITEMS, evaluateQuiz } from '../model.js';

export class QuizScreen {
  #root;
  #answers = {};
  #submitted = false;
  #controller;

  constructor(root) {
    this.#root = root;
  }

  hasDirtyDraft() {
    const answered = Object.keys(this.#answers).length;
    return answered > 0 && !this.#submitted;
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
    const optBtn = event.target.closest?.('button[data-quiz-id]');
    if (optBtn) {
      const { quizId, optionId } = optBtn.dataset;
      this.#answers[quizId] = optionId;
      this.#render();
      return;
    }
    const actionBtn = event.target.closest?.('button[data-quiz-action]');
    if (!actionBtn) return;
    const action = actionBtn.dataset.quizAction;
    if (action === 'submit') {
      this.#submitted = true;
      this.#render();
    } else if (action === 'reset') {
      this.#answers = {};
      this.#submitted = false;
      this.#render();
    }
  }

  #render() {
    const result = evaluateQuiz(this.#answers);
    const list = document.createElement('div');
    list.className = 'quiz-list';

    for (const item of QUIZ_ITEMS) {
      const card = document.createElement('article');
      card.className = 'quiz-card';

      const heading = document.createElement('h3');
      heading.textContent = item.title;
      card.append(heading);

      const prompt = document.createElement('p');
      prompt.className = 'quiz-prompt';
      prompt.textContent = item.prompt;
      card.append(prompt);

      const options = document.createElement('div');
      options.className = 'quiz-options';
      const picked = this.#answers[item.id] ?? null;

      for (const opt of item.options) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quiz-opt';
        btn.dataset.quizId = item.id;
        btn.dataset.optionId = opt.id;
        btn.textContent = opt.label;
        btn.setAttribute('aria-pressed', String(picked === opt.id));

        if (this.#submitted) {
          if (opt.id === item.answer) btn.classList.add('is-correct');
          else if (picked === opt.id) btn.classList.add('is-wrong');
        } else if (picked === opt.id) {
          btn.classList.add('is-selected');
        }
        options.append(btn);
      }
      card.append(options);

      if (this.#submitted) {
        const fb = document.createElement('div');
        fb.className = 'quiz-feedback';
        const isCorrect = picked === item.answer;
        fb.textContent = `${isCorrect ? '정답입니다. ' : '다시 확인해 보세요. '}${item.explanation}`;
        card.append(fb);
      }

      list.append(card);
    }

    const summary = document.createElement('div');
    summary.className = 'quiz-summary';

    const status = document.createElement('span');
    if (this.#submitted) {
      status.textContent = `채점 결과: ${result.total}문항 중 ${result.correct}문항 정답`;
    } else if (result.answered > 0) {
      status.textContent = `선택 진행 중: ${result.answered}/${result.total}문항 (채점하기를 누르면 해설이 열립니다)`;
    } else {
      status.textContent = '3문항을 고른 뒤 채점해 보세요.';
    }

    const actions = document.createElement('div');
    actions.className = 'action-row';

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'btn btn-primary';
    submitBtn.dataset.quizAction = 'submit';
    submitBtn.textContent = '채점하기';
    submitBtn.disabled = result.answered < result.total;

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-ghost';
    resetBtn.dataset.quizAction = 'reset';
    resetBtn.textContent = '초기화';
    resetBtn.disabled = result.answered === 0 && !this.#submitted;

    actions.append(submitBtn, resetBtn);
    summary.append(status, actions);

    this.#root.replaceChildren(list, summary);
  }
}
