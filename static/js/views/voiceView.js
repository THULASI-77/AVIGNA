import { escapeHtml, renderMarkdown } from '../markdown.js';

export function renderVoiceView(container, ctx) {
  const { state, actions, voice } = ctx;
  const vState = state.ui.voiceState || 'idle';
  const logs = state.ui.voiceLogs || [];

  container.innerHTML = `
    <div class="grid-2">
      <div class="card voice-stage">
        <span class="badge badge-cyan">J.A.R.V.I.S VOICE INTERFACE • ${escapeHtml(((state.settings.model || '').toLowerCase().startsWith('gpt-') ? state.settings.openaiApiKey : state.settings.apiKey) ? (state.settings.model || 'gemini-3.5-flash-lite') : 'Local Neural Mode')}</span>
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
          <button id="voice-start-btn" class="btn btn-primary" ${vState === 'listening' || vState === 'recording' ? 'disabled' : ''}>
            Start Listening
          </button>
          <button id="voice-record-btn" class="btn btn-outline-cyan" ${vState === 'listening' || vState === 'recording' ? 'disabled' : ''} title="Universal microphone recorder (works in any browser)">
            Record Voice Clip
          </button>
          <button id="voice-stop-btn" class="btn btn-danger">
            ${vState === 'recording' ? 'Stop & Send' : 'Stop'}
          </button>
          <button id="voice-mute-btn" class="btn ${voice.muted ? 'btn-secondary' : 'btn-ghost'}">
            ${voice.muted ? 'Unmute Voice' : 'Mute Voice'}
          </button>
        </div>

        ${
          voice.isInAppBrowser()
            ? `<div class="form-error" style="width:100%;">Opened inside an in-app browser (WhatsApp/Instagram). Tap <strong>⋮ → Open in Chrome</strong> or Safari so your microphone works.</div>`
            : ''
        }

        <div class="grid-2" style="width:100%;text-align:left;margin-top:6px;">
          <div>
            <label class="field-label" for="voice-lang-select">Language</label>
            <select id="voice-lang-select" class="glass-select">
              <option value="en-US" ${voice.lang === 'en-US' ? 'selected' : ''}>English (US)</option>
              <option value="en-IN" ${voice.lang === 'en-IN' ? 'selected' : ''}>English (India)</option>
              <option value="te-IN" ${voice.lang === 'te-IN' ? 'selected' : ''}>Telugu (తెలుగు)</option>
              <option value="hi-IN" ${voice.lang === 'hi-IN' ? 'selected' : ''}>Hindi (हिन्दी)</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="voice-wake-toggle">Optional Wake Word</label>
            <button id="voice-wake-toggle" class="btn btn-full ${voice.wakeWordEnabled ? 'btn-outline-cyan' : 'btn-ghost'}" style="margin-top:2px;">
              ${voice.wakeWordEnabled ? 'Wake Word Active ("Avigna")' : 'Enable "Hey Avigna"'}
            </button>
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
  `;

  const feed = container.querySelector('#voice-log-feed');
  if (feed) feed.scrollTop = feed.scrollHeight;

  container.querySelector('#voice-start-btn')?.addEventListener('click', () => {
    voice.wakeWordEnabled = false;
    voice.startListening({ wakeMode: false });
  });

  container.querySelector('#voice-record-btn')?.addEventListener('click', () => {
    voice.wakeWordEnabled = false;
    voice.startAudioRecording();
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
}

export function drawWaveform(canvas, data) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const barCount = data ? Math.min(32, data.length) : 32;
  const barW = w / barCount;
  for (let i = 0; i < barCount; i++) {
    const val = data ? data[i] / 255 : 0.08;
    const barH = Math.max(4, val * (h - 10));
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#00e5ff');
    grad.addColorStop(1, '#8b5cf6');
    ctx.fillStyle = grad;
    ctx.fillRect(i * barW + 3, (h - barH) / 2, Math.max(3, barW - 6), barH);
  }
}
