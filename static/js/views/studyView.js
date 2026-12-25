import { escapeHtml, renderMarkdown } from '../markdown.js';

const STUDY_TABS = [
  { id: 'explain', label: 'Concept Explainer' },
  { id: 'notes', label: 'Study Notes & Summary' },
  { id: 'mindmap', label: 'Visual Mind-Map' },
  { id: 'python', label: 'Python Explainer & Debug' },
  { id: 'math', label: 'Step-by-Step Math' },
  { id: 'quiz', label: 'Practice Quiz' },
  { id: 'flashcards', label: '3D Flashcards (SM-2)' },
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
    mindmap: 'Enter any topic or lecture notes to turn it into an interactive SVG Mind-Map & Flowchart...',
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
          <button type="button" id="study-socratic-btn" class="btn btn-sm ${state.settings.socraticMode ? 'btn-primary' : 'btn-ghost'}" title="Guides step-by-step with hints before revealing final answers">
            🧠 Socratic Mode: ${state.settings.socraticMode ? 'ON' : 'OFF'}
          </button>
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
      activeTab === 'mindmap' && state.ui.studyMindMap
        ? renderMindMapCard(state.ui.studyMindMap, false)
        : activeTab === 'quiz' && quiz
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

  container.querySelector('#study-socratic-btn')?.addEventListener('click', () => {
    actions.updateSettings({ socraticMode: !state.settings.socraticMode });
    actions.toast(state.settings.socraticMode ? 'Socratic AI Tutor ON (hints before answers).' : 'Socratic AI Tutor OFF.');
  });

  container.querySelector('#mindmap-dl-svg-btn')?.addEventListener('click', () => {
    const svgEl = container.querySelector('#study-mindmap-svg');
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'avigna-mindmap.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  container.querySelector('#mindmap-dl-png-btn')?.addEventListener('click', () => {
    const svgEl = container.querySelector('#study-mindmap-svg');
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 580;
      c.getContext('2d').drawImage(img, 0, 0, 960, 580);
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = 'avigna-mindmap.png';
      a.click();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });

  container.querySelectorAll('.mm-node').forEach((node) => {
    node.addEventListener('click', () => {
      const label = node.dataset.label;
      if (label) actions.toast(`Focus node: ${label}`);
    });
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

  // Flashcard flip, SM-2 ratings & delete
  container.querySelectorAll('.flashcard').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.del-card-btn') || e.target.closest('.sm2-rate-btn')) return;
      card.classList.toggle('flipped');
    });
  });

  container.querySelectorAll('.sm2-rate-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      actions.rateFlashcardSM2(btn.dataset.id, btn.dataset.rate);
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
        <h3 class="card-title">Kaizen SM-2 Spaced-Repetition Flashcards (${flashcards.length})</h3>
        <small style="color:var(--text-secondary);">Click card to flip • Rate Hard/Good/Easy to auto-schedule</small>
      </div>
      ${
        flashcards.length === 0
          ? `<p style="color:var(--text-secondary);font-size:0.88rem;margin:0;">Enter a topic above and click Generate to create SM-2 flashcards.</p>`
          : `
        <div class="flashcard-grid">
          ${flashcards
            .map((c) => {
              const interval = c.data.intervalDays || 1;
              const nextStr = c.data.nextReviewAt ? new Date(c.data.nextReviewAt).toLocaleDateString() : 'Today';
              return `
            <div class="flashcard" style="height:205px;">
              <div class="flashcard-inner">
                <div class="flashcard-face">
                  <span class="badge badge-cyan" style="margin-bottom:6px;">QUESTION • In ${interval}d</span>
                  <div style="font-size:0.88rem;font-weight:600;">${escapeHtml(c.data.front)}</div>
                  <small style="color:var(--text-muted);margin-top:6px;">Next review: ${escapeHtml(nextStr)}</small>
                  <button class="btn btn-sm btn-danger del-card-btn" data-id="${escapeHtml(c.id)}" style="position:absolute;top:8px;right:8px;padding:2px 7px;">✕</button>
                </div>
                <div class="flashcard-face flashcard-back" style="justify-content:space-between;padding:14px 12px;">
                  <span class="badge badge-purple">ANSWER</span>
                  <div style="font-size:0.84rem;overflow-y:auto;max-height:92px;">${escapeHtml(c.data.back)}</div>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;justify-content:center;">
                    <button type="button" class="btn btn-sm btn-danger sm2-rate-btn" data-id="${escapeHtml(c.id)}" data-rate="hard">Hard</button>
                    <button type="button" class="btn btn-sm btn-outline-cyan sm2-rate-btn" data-id="${escapeHtml(c.id)}" data-rate="good">Good</button>
                    <button type="button" class="btn btn-sm btn-primary sm2-rate-btn" data-id="${escapeHtml(c.id)}" data-rate="easy">Easy</button>
                  </div>
                </div>
              </div>
            </div>`;
            })
            .join('')}
        </div>`
      }
    </div>`;
}

function renderMindMapCard(mm, isPastel) {
  const branches = (mm?.branches || []).slice(0, 4);
  const bg = isPastel ? '#fdfcfb' : '#060a18';
  const lineCol = isPastel ? '#8b5cf6' : '#38bdf8';
  const rootFill = isPastel ? '#6d28d9' : '#0284c7';
  const branchFill = isPastel ? '#eef2ff' : '#111c33';
  const branchStroke = isPastel ? '#a5b4fc' : '#38bdf8';
  const textCol = isPastel ? '#1e293b' : '#f1f5f9';
  const subFill = isPastel ? '#ecfdf5' : '#0b1326';
  const subStroke = isPastel ? '#6ee7b7' : '#8b5cf6';

  const anchors = [
    { bx: 215, by: 120, sx: 85, sy: 65, sy2: 175 },
    { bx: 745, by: 120, sx: 875, sy: 65, sy2: 175 },
    { bx: 215, by: 450, sx: 85, sy: 395, sy2: 505 },
    { bx: 745, by: 450, sx: 875, sy: 395, sy2: 505 },
  ];

  const branchSvg = branches
    .map((b, idx) => {
      const a = anchors[idx % anchors.length];
      const nodes = (b.nodes || []).slice(0, 2);
      const subSvg = nodes
        .map((n, nIdx) => {
          const ny = nIdx === 0 ? a.sy : a.sy2;
          return `
            <path d="M ${a.bx} ${a.by} Q ${(a.bx + a.sx) / 2} ${ny}, ${a.sx} ${ny}" fill="none" stroke="${subStroke}" stroke-width="1.8" stroke-dasharray="4 3" />
            <g class="mm-node" data-label="${escapeHtml(n)}" style="cursor:pointer;">
              <rect x="${a.sx - 76}" y="${ny - 20}" width="152" height="40" rx="10" fill="${subFill}" stroke="${subStroke}" stroke-width="1.5" />
              <text x="${a.sx}" y="${ny + 4}" text-anchor="middle" fill="${textCol}" font-size="11.5" font-weight="600" font-family="sans-serif">${escapeHtml(String(n).slice(0, 20))}</text>
            </g>`;
        })
        .join('');
      return `
        <path d="M 480 290 C ${(480 + a.bx) / 2} 290, ${(480 + a.bx) / 2} ${a.by}, ${a.bx} ${a.by}" fill="none" stroke="${lineCol}" stroke-width="2.4" />
        ${subSvg}
        <g class="mm-node" data-label="${escapeHtml(b.title)}" style="cursor:pointer;">
          <rect x="${a.bx - 88}" y="${a.by - 24}" width="176" height="48" rx="13" fill="${branchFill}" stroke="${branchStroke}" stroke-width="2" />
          <text x="${a.bx}" y="${a.by + 5}" text-anchor="middle" fill="${textCol}" font-size="13" font-weight="700" font-family="sans-serif">${escapeHtml(String(b.title || '').slice(0, 22))}</text>
        </g>`;
    })
    .join('');

  return `
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;">
        <h3 class="card-title">Interactive AI Visual Mind-Map: ${escapeHtml(mm.root || '')}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="mindmap-dl-svg-btn" class="btn btn-sm btn-ghost">⬇ Download SVG</button>
          <button type="button" id="mindmap-dl-png-btn" class="btn btn-sm btn-primary">⬇ Download PNG</button>
        </div>
      </div>
      <div style="overflow-x:auto;border-radius:14px;border:1px solid var(--border-subtle);background:${bg};">
        <svg id="study-mindmap-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 580" style="width:100%;min-width:640px;height:auto;display:block;">
          <rect width="960" height="580" fill="${bg}" />
          ${branchSvg}
          <g class="mm-node" data-label="${escapeHtml(mm.root)}" style="cursor:pointer;">
            <rect x="372" y="254" width="216" height="72" rx="18" fill="${rootFill}" />
            <text x="480" y="295" text-anchor="middle" fill="#ffffff" font-size="15" font-weight="800" font-family="sans-serif">${escapeHtml(String(mm.root || '').slice(0, 24))}</text>
          </g>
        </svg>
      </div>
    </div>`;
}
