import { escapeHtml, renderMarkdown } from '../markdown.js';

const STUDY_TABS = [
  { id: 'explain', label: 'Concept Explainer' },
  { id: 'notes', label: 'Study Notes & Summary' },
  { id: 'python', label: 'Python Explainer & Debug' },
  { id: 'math', label: 'Step-by-Step Math' },
  { id: 'quiz', label: 'Practice Quiz' },
  { id: 'flashcards', label: '3D Flashcards' },
  { id: 'exam', label: 'Exam Prep Coach' },
];

export function renderStudyView(container, ctx) {
  const { state, actions } = ctx;
  const activeTab = state.ui.studyTab || 'explain';
  const level = state.ui.studyLevel || 'beginner';
  const output = state.ui.studyOutput || '';
  const loading = state.ui.studyLoading || false;
  const quiz = state.ui.studyQuiz || null;
  const quizAnswers = state.ui.studyQuizAnswers || {};
  const quizSubmitted = state.ui.studyQuizSubmitted || false;

  const placeholderByTab = {
    explain: 'Enter any difficult concept (e.g., Quantum Entanglement, Neural Backpropagation, Recursion)...',
    notes: 'Paste lecture text, chapter notes, or a topic to generate structured study notes & summary...',
    python: 'Paste Python code to explain line-by-line or debug errors...',
    math: 'Enter a math problem or equation for step-by-step solving (e.g., Solve 3x^2 - 12x + 9 = 0)...',
    quiz: 'Enter a topic to generate an interactive multiple-choice practice quiz...',
    flashcards: 'Enter a topic or paste material to create encrypted 3D flip flashcards...',
    exam: 'Enter your exam subject, syllabus topics, and days remaining for a study plan & practice questions...',
  };

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h3 class="card-title">AVIGNA Study Studio</h3>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="field-label">Difficulty Mode:</span>
          <select id="study-level-select" class="glass-select" style="width:auto;">
            <option value="beginner" ${level === 'beginner' ? 'selected' : ''}>Beginner</option>
            <option value="intermediate" ${level === 'intermediate' ? 'selected' : ''}>Intermediate</option>
            <option value="advanced" ${level === 'advanced' ? 'selected' : ''}>Advanced</option>
          </select>
        </div>
      </div>

      <div class="pill-tabs">
        ${STUDY_TABS.map(
          (t) => `<button class="pill-tab ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
        ).join('')}
      </div>

      <form id="study-run-form" style="display:flex;flex-direction:column;gap:12px;">
        <textarea id="study-prompt-input" class="glass-textarea" placeholder="${escapeHtml(placeholderByTab[activeTab])}" rows="4" required>${escapeHtml(state.ui.studyPrompt || '')}</textarea>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button type="submit" class="btn btn-primary" ${loading ? 'disabled' : ''}>
            ${loading ? 'Generating...' : `Generate (${STUDY_TABS.find((t) => t.id === activeTab)?.label})`}
          </button>
          ${
            output && activeTab !== 'quiz' && activeTab !== 'flashcards'
              ? `<button type="button" id="study-save-note-btn" class="btn btn-outline-cyan">Save Note to Encrypted Vault</button>
                 <button type="button" id="study-pdf-btn" class="btn btn-ghost">📄 Download PDF</button>`
              : ''
          }
        </div>
      </form>
    </div>

    ${
      loading
        ? `<div class="card" style="display:flex;align-items:center;gap:12px;"><div class="spinner"></div><span>Synthesizing ${escapeHtml(level)} study material...</span></div>`
        : ''
    }

    ${
      activeTab === 'quiz' && quiz
        ? renderQuizCard(quiz, quizAnswers, quizSubmitted)
        : activeTab === 'flashcards'
        ? renderFlashcardsSection(state.flashcards)
        : output
        ? `<div class="card"><div class="card-header"><h3 class="card-title">Study Output (${escapeHtml(level)})</h3></div>${renderMarkdown(output)}</div>`
        : ''
    }

    ${
      state.studyNotes.length > 0 && activeTab !== 'flashcards'
        ? `
      <div class="card" style="margin-top:16px;">
        <div class="card-header">
          <h3 class="card-title">Saved Encrypted Study Notes (${state.studyNotes.length})</h3>
        </div>
        <div class="item-list">
          ${state.studyNotes
            .map(
              (n) => `
            <div class="list-row">
              <div class="list-row-main">
                <div class="list-row-title">${escapeHtml(n.data.title || 'Study Note')}</div>
                <div class="list-row-meta">${escapeHtml(n.data.level || 'beginner')} • ${new Date(n.updatedAt).toLocaleString()}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-sm btn-ghost load-study-note-btn" data-id="${escapeHtml(n.id)}">Open</button>
                <button class="btn btn-sm btn-danger del-study-note-btn" data-id="${escapeHtml(n.id)}">Delete</button>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>`
        : ''
    }
  `;

  container.querySelector('#study-level-select')?.addEventListener('change', (e) => {
    state.ui.studyLevel = e.target.value;
  });

  container.querySelectorAll('.pill-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ui.studyTab = btn.dataset.tab;
      renderStudyView(container, ctx);
    });
  });

  container.querySelector('#study-run-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const prompt = container.querySelector('#study-prompt-input').value.trim();
    if (!prompt) return;
    state.ui.studyPrompt = prompt;
    await actions.runStudyTool(activeTab, state.ui.studyLevel || 'beginner', prompt);
  });

  container.querySelector('#study-save-note-btn')?.addEventListener('click', async () => {
    await actions.saveStudyNote(
      state.ui.studyPrompt.slice(0, 60) || 'Study Note',
      state.ui.studyLevel || 'beginner',
      state.ui.studyOutput
    );
  });

  container.querySelector('#study-pdf-btn')?.addEventListener('click', () => {
    actions.downloadPdf(state.ui.studyPrompt.slice(0, 60) || 'AVIGNA Study Notes', state.ui.studyOutput);
  });

  container.querySelectorAll('.load-study-note-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const note = state.studyNotes.find((n) => n.id === btn.dataset.id);
      if (note) {
        state.ui.studyTab = 'notes';
        state.ui.studyOutput = note.data.content;
        renderStudyView(container, ctx);
      }
    });
  });

  container.querySelectorAll('.del-study-note-btn').forEach((btn) => {
    btn.addEventListener('click', () => actions.deleteStudyNote(btn.dataset.id));
  });

  // Quiz interactions
  container.querySelectorAll('.quiz-opt-radio').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.ui.studyQuizAnswers = state.ui.studyQuizAnswers || {};
      state.ui.studyQuizAnswers[radio.dataset.qidx] = Number(radio.value);
    });
  });

  container.querySelector('#submit-quiz-btn')?.addEventListener('click', () => {
    state.ui.studyQuizSubmitted = true;
    renderStudyView(container, ctx);
  });

  // Flashcard flip & delete
  container.querySelectorAll('.flashcard').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.del-card-btn')) return;
      card.classList.toggle('flipped');
    });
  });

  container.querySelectorAll('.del-card-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      actions.deleteFlashcard(btn.dataset.id);
    });
  });
}

function renderQuizCard(quiz, answers, submitted) {
  let score = 0;
  if (submitted) {
    quiz.questions.forEach((q, idx) => {
      if (answers[idx] === q.answer) score++;
    });
  }

  return `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">${escapeHtml(quiz.title || 'Practice Quiz')}</h3>
        ${submitted ? `<span class="badge badge-emerald">Score: ${score} / ${quiz.questions.length}</span>` : ''}
      </div>
      <div class="item-list">
        ${quiz.questions
          .map(
            (q, qIdx) => `
          <div class="list-row" style="flex-direction:column;align-items:flex-start;">
            <div class="list-row-title">${qIdx + 1}. ${escapeHtml(q.q)}</div>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;width:100%;">
              ${q.options
                .map((opt, oIdx) => {
                  const checked = answers[qIdx] === oIdx;
                  const isCorrect = submitted && oIdx === q.answer;
                  const isWrong = submitted && checked && oIdx !== q.answer;
                  return `
                  <label style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;cursor:pointer;border:1px solid ${
                    isCorrect ? 'var(--emerald)' : isWrong ? 'var(--rose)' : 'var(--border-subtle)'
                  };">
                    <input type="radio" name="q_${qIdx}" class="quiz-opt-radio" data-qidx="${qIdx}" value="${oIdx}" ${checked ? 'checked' : ''} ${submitted ? 'disabled' : ''} />
                    <span>${escapeHtml(opt)}</span>
                  </label>`;
                })
                .join('')}
            </div>
            ${
              submitted
                ? `<small style="color:var(--cyan);margin-top:6px;">Explanation: ${escapeHtml(q.explanation || '')}</small>`
                : ''
            }
          </div>`
          )
          .join('')}
      </div>
      ${
        !submitted
          ? `<button id="submit-quiz-btn" class="btn btn-primary" style="margin-top:14px;">Submit & Grade Quiz</button>`
          : ''
      }
    </div>`;
}

function renderFlashcardsSection(flashcards) {
  return `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Encrypted 3D Flashcards (${flashcards.length})</h3>
        <small style="color:var(--text-secondary);">Click any card to flip</small>
      </div>
      ${
        flashcards.length === 0
          ? `<p style="color:var(--text-secondary);font-size:0.88rem;margin:0;">Enter a topic above and click Generate to create encrypted flashcards.</p>`
          : `
        <div class="flashcard-grid">
          ${flashcards
            .map(
              (c) => `
            <div class="flashcard">
              <div class="flashcard-inner">
                <div class="flashcard-face">
                  <span class="badge badge-cyan" style="margin-bottom:8px;">QUESTION</span>
                  <div style="font-size:0.88rem;font-weight:600;">${escapeHtml(c.data.front)}</div>
                  <button class="btn btn-sm btn-danger del-card-btn" data-id="${escapeHtml(c.id)}" style="position:absolute;top:8px;right:8px;padding:2px 7px;">✕</button>
                </div>
                <div class="flashcard-face flashcard-back">
                  <span class="badge badge-purple" style="margin-bottom:8px;">ANSWER</span>
                  <div style="font-size:0.86rem;">${escapeHtml(c.data.back)}</div>
                </div>
              </div>
            </div>`
            )
            .join('')}
        </div>`
      }
    </div>`;
}
