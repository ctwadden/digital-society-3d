// quiz.js: retrieval questions with "why" feedback; a wrong answer can be retried.
// questions: [{ id, stem, options: [text], answer: index, why: { right, wrong: [text per option] } }]
export function renderQuiz(host, questions, { onComplete, storeKey } = {}) {
  const saved = storeKey ? JSON.parse(localStorage.getItem(storeKey) || '{}') : {};
  const state = {}; // id -> { first: bool|null, solved: bool }
  host.innerHTML = '';
  questions.forEach((q, qi) => {
    state[q.id] = saved[q.id] || { first: null, solved: false };
    const box = document.createElement('fieldset');
    box.className = 'q'; box.style.border = '0';
    box.innerHTML = `<legend class="sr-only">Question ${qi + 1}</legend>
      <div class="qn">Question ${qi + 1} of ${questions.length}</div>
      <div class="stem">${q.stem}</div>
      ${q.options.map((o, i) => `<label><input type="radio" name="${q.id}" value="${i}"><span>${o}</span></label>`).join('')}
      <div class="why" role="status" aria-live="polite"></div>
      <div class="key">Answer: ${q.options[q.answer]}</div>`;
    const why = box.querySelector('.why');
    box.addEventListener('change', (e) => {
      const i = +e.target.value;
      const st = state[q.id];
      box.querySelectorAll('label').forEach((l) => l.classList.remove('right', 'wrong'));
      const lab = e.target.closest('label');
      if (st.first === null) st.first = i === q.answer;
      if (i === q.answer) {
        lab.classList.add('right'); st.solved = true;
        why.className = 'why show ok'; why.innerHTML = `<b>Yes.</b> ${q.why.right}`;
      } else {
        lab.classList.add('wrong');
        why.className = 'why show no'; why.innerHTML = `<b>Not quite.</b> ${q.why.wrong[i] || ''} Try again.`;
      }
      persist(); check();
    });
    if (state[q.id].solved) {
      const inp = box.querySelector(`input[value="${q.answer}"]`); inp.checked = true;
      inp.closest('label').classList.add('right');
      why.className = 'why show ok'; why.innerHTML = `<b>Yes.</b> ${q.why.right}`;
    }
    host.appendChild(box);
  });
  const score = document.createElement('div'); score.className = 'score'; score.setAttribute('aria-live', 'polite');
  host.after(score);
  function persist() { storeKey && localStorage.setItem(storeKey, JSON.stringify(state)); }
  function check() {
    const solved = questions.filter((q) => state[q.id].solved).length;
    const first = questions.filter((q) => state[q.id].first === true).length;
    score.textContent = solved === questions.length
      ? `All ${questions.length} done. Right first time: ${first} of ${questions.length}. Put your answers in the Google Form at the end.`
      : `${solved} of ${questions.length} answered correctly.`;
    if (solved === questions.length && onComplete) onComplete({ first, total: questions.length });
  }
  check();
  return { state };
}
