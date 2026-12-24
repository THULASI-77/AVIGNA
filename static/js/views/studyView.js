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

const pomo = {
  mode: 'focus', // 'focus' | 'break'
  secondsLeft: 25 * 60,
  running: false,
  intervalId: null,
};

let tesseractLoaderPromise = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoaderPromise) return tesseractLoaderPromise;
  tesseractLoaderPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    s.async = true;
    s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error('Tesseract failed to initialize')));
    s.onerror = () => reject(new Error('Could not load Tesseract.js OCR library (check internet connection).'));
    document.head.appendChild(s);
  });
  return tesseractLoaderPromise;
}

function playPomodoroChime() {
  try {
    const AudioCtxCls = window.AudioContext || window.webkitAudioContext;
    const ac = new AudioCtxCls();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ac.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    setTimeout(() => ac.close().catch(() => {}), 1400);
  } catch {}
}

function formatPomo(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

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
    <div id="study-pomodoro-card" class="card" style="margin-bottom:14px;padding:12px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <span id="pomo-mode-badge" class="badge ${pomo.mode === 'focus' ? 'badge-cyan' : 'badge-emerald'}">
          ${pomo.mode === 'focus' ? '🎯 25m Focus Session' : '☕ 5m Break'}
        </span>
        <span id="pomo-clock" style="font-family:var(--font-mono);font-size:1.3rem;font-weight:700;letter-spacing:0.06em;color:var(--text-primary);">
          ${formatPomo(pomo.secondsLeft)}
        </span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" id="pomo-toggle-btn" class="btn btn-sm ${pomo.running ? 'btn-secondary' : 'btn-primary'}">
          ${pomo.running ? 'Pause' : 'Start Timer'}
        </button>
        <button type="button" id="pomo-reset-btn" class="btn btn-sm btn-ghost">Reset</button>
        <button type="button" id="pomo-switch-btn" class="btn btn-sm btn-outline-cyan">
          Switch to ${pomo.mode === 'focus' ? '5m Break' : '25m Focus'}
        </button>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h3 class="card-title">AVIGNA Study Studio</h3>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <input id="study-ocr-input" type="file" accept="image/*" class="hidden" />
          <button type="button" id="study-ocr-btn" class="btn btn-sm btn-outline-cyan">📷 Upload Image / Scan Notes</button>
          <span class="field-label">Difficulty:</span>
          <select id="study-level-select" class="glass-select" style="width:auto;">
            <option value="beginner" ${level === 'beginner' ? 'selected' : ''}>Beginner</option>
            <option value="intermediate" ${level === 'intermediate' ? 'selected' : ''}>Intermediate</option>
            <option value="advanced" ${level === 'advanced' ? 'selected' : ''}>Advanced</option>
          </select>
        </div>
      </div>
      <div id="study-ocr-status" style="font-size:0.8rem;color:var(--cyan);margin-bottom:8px;" class="hidden"></div>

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
                 <button type="button" id="study-copy-md-btn" class="btn btn-ghost">📋 Copy Markdown</button>
                 <button type="button" id="study-pdf-btn" class="btn btn-ghost">📄 Download as PDF</button>`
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
        ? `<div class="card">
            <div class="card-header" style="flex-wrap:wrap;">
              <h3 class="card-title">Study Output (${escapeHtml(level)})</h3>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm btn-ghost study-out-copy-btn">📋 Copy Markdown</button>
                <button type="button" class="btn btn-sm btn-outline-cyan study-out-pdf-btn">📄 Download as PDF</button>
              </div>
            </div>
            ${renderMarkdown(output)}
          </div>`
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

  const copyStudyMd = () => {
    if (state.ui.studyOutput) actions.copyText(state.ui.studyOutput);
  };
  container.querySelector('#study-copy-md-btn')?.addEventListener('click', copyStudyMd);
  container.querySelector('.study-out-copy-btn')?.addEventListener('click', copyStudyMd);
  container.querySelector('.study-out-pdf-btn')?.addEventListener('click', () => {
    actions.downloadPdf(state.ui.studyPrompt.slice(0, 60) || 'AVIGNA Study Notes', state.ui.studyOutput);
  });

  // Pomodoro Timer Controls
  const updatePomoUI = () => {
    const clock = document.getElementById('pomo-clock');
    if (clock) clock.textContent = formatPomo(pomo.secondsLeft);
  };
  const stopPomoInterval = () => {
    if (pomo.intervalId) {
      clearInterval(pomo.intervalId);
      pomo.intervalId = null;
    }
    pomo.running = false;
  };

  container.querySelector('#pomo-toggle-btn')?.addEventListener('click', () => {
    if (pomo.running) {
      stopPomoInterval();
      renderStudyView(container, ctx);
      return;
    }
    pomo.running = true;
    pomo.intervalId = setInterval(() => {
      if (pomo.secondsLeft > 0) {
        pomo.secondsLeft -= 1;
        updatePomoUI();
      } else {
        stopPomoInterval();
        playPomodoroChime();
        const doneMode = pomo.mode === 'focus' ? 'Focus session complete! Time for a 5m break.' : 'Break complete! Ready for another 25m focus session.';
        actions.toast(doneMode);
        pomo.mode = pomo.mode === 'focus' ? 'break' : 'focus';
        pomo.secondsLeft = pomo.mode === 'focus' ? 25 * 60 : 5 * 60;
        if (state.currentView === 'study') renderStudyView(container, ctx);
      }
    }, 1000);
    renderStudyView(container, ctx);
  });

  container.querySelector('#pomo-reset-btn')?.addEventListener('click', () => {
    stopPomoInterval();
    pomo.secondsLeft = pomo.mode === 'focus' ? 25 * 60 : 5 * 60;
    renderStudyView(container, ctx);
  });

  container.querySelector('#pomo-switch-btn')?.addEventListener('click', () => {
    stopPomoInterval();
    pomo.mode = pomo.mode === 'focus' ? 'break' : 'focus';
    pomo.secondsLeft = pomo.mode === 'focus' ? 25 * 60 : 5 * 60;
    renderStudyView(container, ctx);
  });

  // Tesseract.js Free Client-Side OCR Scanner
  const ocrInput = container.querySelector('#study-ocr-input');
  const ocrStatus = container.querySelector('#study-ocr-status');
  container.querySelector('#study-ocr-btn')?.addEventListener('click', () => ocrInput?.click());
  ocrInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (ocrStatus) {
      ocrStatus.classList.remove('hidden');
      ocrStatus.textContent = 'Loading Tesseract.js OCR engine...';
    }
    try {
      const Tesseract = await loadTesseract();
      const result = await Tesseract.recognize(file, 'eng', {
        logger: (m) => {
          if (ocrStatus && m?.status) {
            const pct = typeof m.progress === 'number' ? ` ${Math.round(m.progress * 100)}%` : '';
            ocrStatus.textContent = `Scanning notes (${m.status}${pct})...`;
          }
        },
      });
      const extracted = (result?.data?.text || '').trim();
      if (!extracted) {
        if (ocrStatus) ocrStatus.textContent = 'No readable text found in image. Try a clearer photo.';
        return;
      }
      state.ui.studyPrompt = extracted;
      const box = container.querySelector('#study-prompt-input');
      if (box) box.value = extracted;
      if (ocrStatus) ocrStatus.textContent = `✅ Extracted ${extracted.length} characters from "${file.name}". Ready to Generate!`;
      actions.toast('Notes scanned via Tesseract.js OCR!');
    } catch (err) {
      if (ocrStatus) ocrStatus.textContent = `OCR Error: ${err.message}`;
      actions.toast(`OCR failed: ${err.message}`);
    }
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
