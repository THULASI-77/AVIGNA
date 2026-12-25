import { escapeHtml, renderMarkdown } from '../markdown.js';

export function renderVoiceView(container, ctx) {
  const { state, actions, voice } = ctx;
  const vState = state.ui.voiceState || 'idle';
  const logs = state.ui.voiceLogs || [];

  container.innerHTML = `
    <div class="grid-2">
      <div class="card voice-stage">
        <span class="badge badge-cyan">J.A.R.V.I.S VOICE AI • ${escapeHtml(state.settings.apiKey ? `Gemini Audio (${state.settings.model || 'gemini-3.5-flash-lite'})` : 'Free Cloud Voice + TTS (Zero Key)')}</span>
        <div id="jarvis-main-orb" class="ai-orb ai-orb-xl brand-orb-emblem" data-state="${escapeHtml(vState)}">
          <div class="orb-ring ring-1"></div>
          <div class="orb-ring ring-2"></div>
          <div class="orb-ring ring-3"></div>
          <img src="./assets/avigna-logo.jpg" alt="AVIGNA JARVIS" class="emblem-img emblem-img-xl" />
        </div>

        <div>
          <h3 style="font-family:var(--font-display);margin:0 0 4px;">
            ${
              vState === 'listening'
                ? 'Listening for your voice...'
                : vState === 'recording'
                ? 'Recording voice clip... Tap Stop to send'
                : vState === 'thinking'
                ? 'Processing neural response...'
                : vState === 'speaking'
                ? 'AVIGNA Speaking...'
                : 'Voice Core Ready'
            }
          </h3>
          <p id="voice-interim-text" style="margin:0;color:var(--text-secondary);font-size:0.86rem;min-height:20px;">
            ${escapeHtml(state.ui.voiceInterim || 'Click "Start Listening" to grant microphone access.')}
          </p>
        </div>

        <canvas id="voice-waveform" class="waveform-canvas" width="520" height="58"></canvas>

        <div class="voice-controls">
          <button id="voice-start-btn" class="btn btn-primary" ${vState === 'thinking' ? 'disabled' : ''}>
            ${vState === 'recording' ? 'Stop & Send Audio' : 'Start Listening'}
          </button>
          <button id="voice-stop-btn" class="btn btn-danger">
            Stop
          </button>
          <button id="voice-mute-btn" class="btn ${voice.muted ? 'btn-secondary' : 'btn-ghost'}">
            ${voice.muted ? 'Unmute Voice' : 'Mute Voice'}
          </button>
        </div>

        ${
          state.ui.voiceError
            ? `<div id="voice-error-box" class="form-error" style="width:100%;word-break:break-word;">${escapeHtml(state.ui.voiceError)}</div>`
            : ''
        }

        <form id="voice-quick-backup-form" class="chat-composer" style="width:100%;border-top:none;padding-top:4px;">
          <input id="voice-quick-backup-input" type="text" class="glass-input" placeholder="Backup text input: type a message for JARVIS..." required />
          <button type="submit" class="btn btn-outline-cyan">Send</button>
        </form>

        <div class="grid-2" style="width:100%;text-align:left;margin-top:6px;">
          <div>
            <label class="field-label" for="voice-lang-select">Language</label>
            <select id="voice-lang-select" class="glass-select">
              <option value="en-US" ${voice.lang === 'en-US' ? 'selected' : ''}>English (US)</option>
              <option value="en-IN" ${voice.lang === 'en-IN' ? 'selected' : ''}>English (India)</option>
              <option value="te-IN" ${voice.lang === 'te-IN' ? 'selected' : ''}>Telugu (తెలుగు)</option>
              <option value="hi-IN" ${voice.lang === 'hi-IN' ? 'selected' : ''}>Hindi (हिन्दी)</option>
              <option value="de-DE" ${voice.lang === 'de-DE' ? 'selected' : ''}>German (Deutsch)</option>
              <option value="ja-JP" ${voice.lang === 'ja-JP' ? 'selected' : ''}>Japanese (日本語)</option>
              <option value="ar-SA" ${voice.lang === 'ar-SA' ? 'selected' : ''}>Arabic (العربية)</option>
              <option value="fr-FR" ${voice.lang === 'fr-FR' ? 'selected' : ''}>French (Français)</option>
            </select>
          </div>
          <div>
            <label class="field-label">Speech Speed</label>
            <div style="display:flex;gap:6px;margin-top:4px;flex-wrap:wrap;">
              ${[0.8, 1.0, 1.2]
                .map(
                  (spd) => `
                <button type="button" class="btn btn-sm voice-speed-btn ${Math.abs((voice.rate || 1.0) - spd) < 0.05 ? 'btn-primary' : 'btn-ghost'}" data-rate="${spd}">
                  ${spd.toFixed(1)}x
                </button>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <label class="field-label" for="voice-pitch-range">Voice Pitch (<span id="voice-pitch-val">${Number(voice.pitch || 1.0).toFixed(1)}</span>x)</label>
            <input id="voice-pitch-range" type="range" min="0.7" max="1.4" step="0.1" value="${Number(voice.pitch || 1.0).toFixed(1)}" style="width:100%;margin-top:8px;accent-color:var(--cyan);" />
          </div>
        </div>

        <small style="color:var(--text-muted);">
          Privacy Guard: AVIGNA never activates your microphone without explicit permission. Voice transcripts are encrypted in your vault.
        </small>
      </div>

      <div class="card" style="display:flex;flex-direction:column;height:100%;min-height:480px;">
        <div class="card-header">
          <h3 class="card-title">Voice Conversation Feed</h3>
          <button id="voice-clear-btn" class="btn btn-sm btn-ghost">Clear</button>
        </div>

        <div id="voice-log-feed" class="chat-messages" style="flex:1;max-height:400px;">
          ${
            logs.length === 0
              ? `<p style="color:var(--text-secondary);font-size:0.88rem;margin:auto;text-align:center;">Speak or type a voice command below to start conversing with JARVIS mode.</p>`
              : logs
                  .map(
                    (entry) => `
              <div class="msg-bubble ${entry.role === 'user' ? 'msg-user' : 'msg-assistant'}">
                <div style="font-size:0.7rem;color:var(--cyan);font-weight:700;margin-bottom:4px;">${entry.role === 'user' ? 'YOU' : 'AVIGNA'}</div>
                ${entry.role === 'user' ? escapeHtml(entry.content) : renderMarkdown(entry.content)}
              </div>`
                  )
                  .join('')
          }
        </div>

        <form id="voice-manual-form" class="chat-composer">
          <input id="voice-manual-input" type="text" class="glass-input" placeholder="Or type a command for AVIGNA to speak..." required />
          <button type="submit" class="btn btn-primary">Send & Speak</button>
        </form>
      </div>
    </div>

    <div class="grid-2" style="margin-top:16px;">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🎓 Live Lecture-to-Notes + 5 MCQs</h3>
          <span class="badge badge-cyan">Dubai &amp; AU Suite</span>
        </div>
        <p style="font-size:0.84rem;color:var(--text-secondary);margin:0 0 10px;">
          Convert spoken lectures or pasted class transcripts into crisp bullet notes and 5 practice MCQs automatically.
        </p>
        <form id="lecture-notes-form" style="display:flex;flex-direction:column;gap:8px;">
          <textarea id="lecture-input" class="glass-textarea" rows="3" placeholder="Speak in Voice AI above or paste a lecture segment here...">${escapeHtml(logs.filter((l) => l.role === 'user').map((l) => l.content).slice(-3).join('\n'))}</textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-sm btn-primary" ${state.ui.lectureLoading ? 'disabled' : ''}>
              ${state.ui.lectureLoading ? 'Generating Notes...' : 'Convert to Bullet Notes + 5 MCQs'}
            </button>
            ${
              state.ui.lectureNotes
                ? `<button type="button" id="lecture-save-study-btn" class="btn btn-sm btn-outline-cyan">Save to Study Notes</button>
                   <button type="button" id="lecture-pdf-btn" class="btn btn-sm btn-ghost">📄 PDF</button>`
                : ''
            }
          </div>
        </form>
        ${
          state.ui.lectureNotes
            ? `<div style="margin-top:12px;max-height:240px;overflow-y:auto;padding:10px;border-radius:10px;background:var(--bg-input);border:1px solid var(--border-subtle);">${renderMarkdown(state.ui.lectureNotes)}</div>`
            : ''
        }
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🌍 Global Language Tutor</h3>
          <span class="badge badge-purple">7 Languages • Speed ${Number(voice.rate || 1.0).toFixed(1)}x</span>
        </div>
        <p style="font-size:0.84rem;color:var(--text-secondary);margin:0 0 10px;">
          Learn and hear pronunciation across English, Telugu, Hindi, German, Japanese, Arabic &amp; French.
        </p>
        <form id="tutor-form" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <select id="tutor-lang-select" class="glass-select" style="flex:1;min-width:140px;">
              <option value="en-US" ${state.ui.tutorLang === 'en-US' ? 'selected' : ''}>English (US)</option>
              <option value="te-IN" ${state.ui.tutorLang === 'te-IN' ? 'selected' : ''}>Telugu (తెలుగు)</option>
              <option value="hi-IN" ${state.ui.tutorLang === 'hi-IN' ? 'selected' : ''}>Hindi (हिन्दी)</option>
              <option value="de-DE" ${!state.ui.tutorLang || state.ui.tutorLang === 'de-DE' ? 'selected' : ''}>German (Deutsch)</option>
              <option value="ja-JP" ${state.ui.tutorLang === 'ja-JP' ? 'selected' : ''}>Japanese (日本語)</option>
              <option value="ar-SA" ${state.ui.tutorLang === 'ar-SA' ? 'selected' : ''}>Arabic (العربية)</option>
              <option value="fr-FR" ${state.ui.tutorLang === 'fr-FR' ? 'selected' : ''}>French (Français)</option>
            </select>
            <input id="tutor-phrase-input" type="text" class="glass-input" placeholder="e.g., How to introduce myself in a tech interview" style="flex:2;min-width:170px;" required />
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-sm btn-primary" ${state.ui.tutorLoading ? 'disabled' : ''}>
              ${state.ui.tutorLoading ? 'Teaching...' : '🗣️ Speak & Teach'}
            </button>
            ${
              state.ui.tutorOutput
                ? `<button type="button" id="tutor-replay-btn" class="btn btn-sm btn-outline-cyan">🔊 Replay Audio</button>`
                : ''
            }
          </div>
        </form>
        ${
          state.ui.tutorOutput
            ? `<div style="margin-top:12px;max-height:240px;overflow-y:auto;padding:10px;border-radius:10px;background:var(--bg-input);border:1px solid var(--border-subtle);">${renderMarkdown(state.ui.tutorOutput)}</div>`
            : ''
        }
      </div>
    </div>
  `;

  const feed = container.querySelector('#voice-log-feed');
  if (feed) feed.scrollTop = feed.scrollHeight;
  drawWaveform(container.querySelector('#voice-waveform'), null);

  container.querySelectorAll('.voice-speed-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      voice.setRate(Number(btn.dataset.rate));
      actions.toast(`JARVIS speech speed set to ${btn.dataset.rate}x`);
      actions.renderCurrentView();
    });
  });

  container.querySelector('#voice-pitch-range')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    voice.setPitch(val);
    const lbl = container.querySelector('#voice-pitch-val');
    if (lbl) lbl.textContent = val.toFixed(1);
  });

  container.querySelector('#voice-start-btn')?.addEventListener('click', () => {
    state.ui.voiceError = '';
    voice.startListening();
  });

  container.querySelector('#voice-quick-backup-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#voice-quick-backup-input');
    const txt = input.value.trim();
    if (!txt) return;
    input.value = '';
    await actions.handleVoicePrompt(txt);
  });

  container.querySelector('#voice-stop-btn')?.addEventListener('click', () => {
    voice.stopListening();
    voice.stopSpeaking();
    state.ui.voiceInterim = 'Stopped.';
    actions.renderCurrentView();
  });

  container.querySelector('#voice-mute-btn')?.addEventListener('click', () => {
    voice.setMuted(!voice.muted);
    actions.renderCurrentView();
  });

  container.querySelector('#voice-lang-select')?.addEventListener('change', (e) => {
    voice.setLanguage(e.target.value);
    actions.toast(`Voice language set to ${e.target.options[e.target.selectedIndex].text}`);
  });

  container.querySelector('#voice-wake-toggle')?.addEventListener('click', () => {
    if (voice.wakeWordEnabled) {
      voice.stopListening();
      actions.toast('Wake word disabled.');
    } else {
      voice.wakeWordEnabled = true;
      voice.startListening({ wakeMode: true });
      actions.toast('Wake word enabled: say "Hey Avigna ..."');
    }
    actions.renderCurrentView();
  });

  container.querySelector('#voice-clear-btn')?.addEventListener('click', () => {
    state.ui.voiceLogs = [];
    actions.renderCurrentView();
  });

  container.querySelector('#voice-manual-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#voice-manual-input');
    const txt = input.value.trim();
    if (!txt) return;
    input.value = '';
    await actions.handleVoicePrompt(txt);
  });

  container.querySelector('#lecture-notes-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const txt = container.querySelector('#lecture-input')?.value || '';
    await actions.runLectureToNotes(txt);
  });

  container.querySelector('#lecture-save-study-btn')?.addEventListener('click', async () => {
    if (state.ui.lectureNotes) {
      await actions.saveStudyNote('Live Lecture Notes + MCQs', 'intermediate', state.ui.lectureNotes);
    }
  });

  container.querySelector('#lecture-pdf-btn')?.addEventListener('click', () => {
    if (state.ui.lectureNotes) actions.downloadPdf('AVIGNA Lecture Notes & MCQs', state.ui.lectureNotes);
  });

  container.querySelector('#tutor-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const targetLang = container.querySelector('#tutor-lang-select')?.value || 'de-DE';
    const phrase = container.querySelector('#tutor-phrase-input')?.value || '';
    await actions.runLanguageTutor({ targetLang, phrase });
  });

  container.querySelector('#tutor-replay-btn')?.addEventListener('click', () => {
    const match = (state.ui.tutorOutput || '').match(/Native[^:]*:\*?\*?\s*([^\n]+)/i);
    const toSpeak = (match ? match[1] : state.ui.tutorOutput || '').replace(/[*_`]/g, '').trim();
    if (!toSpeak) return;
    const prev = voice.lang;
    voice.lang = state.ui.tutorLang || 'de-DE';
    voice.speak(toSpeak);
    voice.lang = prev;
  });
}

export function drawWaveform(canvas, data) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const barCount = data ? Math.min(32, data.length) : 32;
  const barW = w / barCount;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#00e5ff');
  grad.addColorStop(0.5, '#60a5fa');
  grad.addColorStop(1, '#8b5cf6');
  ctx.fillStyle = grad;
  ctx.shadowColor = data ? 'rgba(0, 229, 255, 0.7)' : 'rgba(139, 92, 246, 0.25)';
  ctx.shadowBlur = data ? 10 : 4;

  for (let i = 0; i < barCount; i++) {
    const val = data ? Math.max(0.12, data[i] / 255) : 0.1;
    const barH = Math.max(5, val * (h - 10));
    const x = i * barW + 3;
    const y = (h - barH) / 2;
    const bw = Math.max(4, barW - 6);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, bw, barH, 4);
    else ctx.rect(x, y, bw, barH);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}
