import { escapeHtml, renderMarkdown } from '../markdown.js';

export function renderChat(container, ctx) {
  const { state, actions } = ctx;
  const searchTerm = (state.ui.chatSearch || '').toLowerCase();
  const filteredSessions = state.conversations.filter((c) =>
    (c.data.title || '').toLowerCase().includes(searchTerm)
  );
  const activeId = state.ui.activeChatId;
  const activeSession = state.conversations.find((c) => c.id === activeId);
  const messages = state.chatMessages[activeId] || [];
  const pendingAtts = state.ui.pendingAttachments || [];
  const modelVal = String(state.settings.model || 'free-cloud');
  const modelLower = modelVal.toLowerCase();
  const isOpenAI = modelLower.startsWith('gpt-');
  const isWebLLM = modelLower.startsWith('webllm:');
  const isOllama = modelLower.startsWith('ollama:');
  const hasProxy = Boolean((state.settings.proxyUrl || '').trim());
  const hasKey = isOpenAI ? Boolean(state.settings.openaiApiKey) : Boolean(state.settings.apiKey);
  const engineSubtitle = isWebLLM
    ? (navigator.gpu ? `Built-In WebGPU AI (${escapeHtml(modelVal.slice(7))})` : 'Free Cloud AI (Zero Key)')
    : isOllama
      ? `Local Ollama (${escapeHtml(modelVal.slice(7))})`
      : hasProxy && !hasKey
        ? `Shared Cloud Proxy (${escapeHtml(modelVal)})`
        : hasKey && modelLower !== 'free-cloud'
          ? `${isOpenAI ? 'OpenAI' : 'Gemini'} (${escapeHtml(modelVal)})`
          : 'Free Cloud AI (Zero Key)';

  container.innerHTML = `
    <div class="chat-layout">
      <div class="card chat-sessions-panel">
        <button id="chat-new-btn" class="btn btn-primary btn-full">+ New Encrypted Chat</button>
        <input id="chat-search-input" type="search" class="glass-input" placeholder="Search encrypted chats..." value="${escapeHtml(state.ui.chatSearch || '')}" />
        <div class="chat-session-list">
          ${
            filteredSessions.length === 0
              ? `<p style="color:var(--text-secondary);font-size:0.84rem;text-align:center;padding:12px;">No matching conversations.</p>`
              : filteredSessions
                  .map(
                    (s) => `
              <div class="session-item ${s.id === activeId ? 'active' : ''}" data-session-id="${escapeHtml(s.id)}">
                <span class="session-title" title="${escapeHtml(s.data.title)}">${escapeHtml(s.data.title || 'Untitled Chat')}</span>
                <div class="session-actions">
                  <button type="button" class="icon-btn rename-chat-btn" data-id="${escapeHtml(s.id)}" title="Rename" style="width:26px;height:26px;">✎</button>
                  <button type="button" class="icon-btn delete-chat-btn" data-id="${escapeHtml(s.id)}" title="Delete" style="width:26px;height:26px;color:var(--rose);">✕</button>
                </div>
              </div>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="card chat-main-panel">
        <div class="card-header" style="margin-bottom:8px;padding-bottom:10px;border-bottom:1px solid var(--border-subtle);">
          <div>
            <h3 class="card-title">${escapeHtml(activeSession?.data?.title || 'AVIGNA Neural Chat')}</h3>
            <small style="color:var(--text-secondary);">
              ${engineSubtitle} • AES-256-GCM Encrypted
            </small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${
              isWebLLM && navigator.gpu
                ? `<span class="badge badge-emerald">⚡ WebGPU Offline AI Active</span>`
                : navigator.gpu
                  ? `<button type="button" id="chat-enable-webllm-btn" class="badge badge-cyan" style="border:none;cursor:pointer;" title="Switch to built-in offline WebGPU AI (downloads once to browser GPU)">⚡ Use WebGPU Offline AI</button>`
                  : ''
            }
            <button type="button" id="chat-socratic-btn" class="badge ${state.settings.socraticMode ? 'badge-emerald' : 'badge-purple'}" style="border:none;cursor:pointer;" title="Silicon Valley Socratic AI Tutor (hints step-by-step before final answers)">
              🧠 Socratic: ${state.settings.socraticMode ? 'ON' : 'OFF'}
            </button>
            <button type="button" id="chat-research-toggle-btn" class="badge ${state.ui.researchMode ? 'badge-emerald' : 'badge-cyan'}" style="border:none;cursor:pointer;" title="UK Academic Summary, Exam Rubric Tips & Verifiable Citations">
              ${state.ui.researchMode ? '🇬🇧 Research Mode: ON' : '🇬🇧 Research & Citations'}
            </button>
            <button type="button" id="chat-web-search-btn" class="badge ${state.settings.webSearchEnabled !== false ? 'badge-emerald' : 'badge-amber'}" style="border:none;cursor:pointer;" title="Toggle real-time Google Search grounding">
              ${state.settings.webSearchEnabled !== false ? '🌐 Live Web Search: ON' : '🌐 Live Web Search: OFF'}
            </button>
            ${
              state.settings.memoryEnabled
                ? `<span class="badge badge-purple">Memory Active (${state.memories.length})</span>`
                : `<span class="badge badge-amber">Memory Paused</span>`
            }
          </div>
        </div>
        <div id="chat-messages-box" class="chat-messages">
          ${
            messages.length === 0
              ? `
            <div style="margin:auto;text-align:center;max-width:460px;padding:24px;">
              <div class="ai-orb ai-orb-lg brand-orb-emblem" style="margin:0 auto 14px;" data-state="idle">
                <div class="orb-ring ring-1"></div>
                <div class="orb-ring ring-2"></div>
                <img src="./assets/avigna-logo.jpg" alt="AVIGNA Logo" class="emblem-img emblem-img-lg" />
              </div>
              <h3 style="font-family:var(--font-display);margin:0 0 8px;">Start an Encrypted Conversation</h3>
              <p style="color:var(--text-secondary);font-size:0.88rem;margin:0;">
                Ask anything, attach a <strong>PDF / Image</strong>, click <strong>🎨 Image</strong> to generate art, or type <em>"Create a PDF on..."</em> for instant PDF download!
              </p>
            </div>`
              : messages
                  .map(
                    (m, idx) => `
              <div class="msg-bubble ${m.data.role === 'user' ? 'msg-user' : 'msg-assistant'}">
                <div style="font-size:0.72rem;font-weight:700;letter-spacing:0.06em;color:var(--cyan);margin-bottom:6px;">
                  ${m.data.role === 'user' ? escapeHtml(state.settings.userName || 'YOU').toUpperCase() : 'AVIGNA'}
                </div>
                ${
                  Array.isArray(m.data.attachmentsMeta) && m.data.attachmentsMeta.length > 0
                    ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
                        ${m.data.attachmentsMeta
                          .map((a) =>
                            a.previewUrl
                              ? `<img src="${a.previewUrl}" alt="${escapeHtml(a.name)}" style="max-width:160px;max-height:110px;border-radius:10px;border:1px solid var(--border-subtle);" />`
                              : `<span class="badge badge-purple">📎 ${escapeHtml(a.name)}</span>`
                          )
                          .join('')}
                      </div>`
                    : ''
                }
                ${
                  m.data.imageDataUrl
                    ? `<div style="margin-bottom:10px;">
                        <div class="avigna-generated-img-wrap">
                          <img src="${m.data.imageDataUrl}" alt="${escapeHtml(m.data.imageCaption || 'Generated image')}" class="avigna-generated-img" />
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
                          <a href="${m.data.imageDataUrl}" download="avigna-ai-image-${idx + 1}.png" class="btn btn-sm btn-outline-cyan" style="display:inline-flex;text-decoration:none;">⬇ Download PNG</a>
                          <button type="button" class="btn btn-sm btn-ghost regen-img-btn" data-prompt="${escapeHtml(m.data.imagePrompt || m.data.imageCaption || '')}">✨ New Variation</button>
                          <button type="button" class="btn btn-sm btn-primary puter-flux-btn" data-prompt="${escapeHtml(m.data.imagePrompt || m.data.imageCaption || '')}">⚡ FLUX HD (Puter Free)</button>
                        </div>
                      </div>`
                    : ''
                }
                ${m.data.role === 'user' ? `<div>${escapeHtml(m.data.content).replace(/\n/g, '<br/>')}</div>` : renderMarkdown(m.data.content)}
                ${
                  m.data.role === 'assistant'
                    ? `
                  <div class="msg-actions" style="flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-ghost copy-msg-btn" data-idx="${idx}">Copy</button>
                    <button type="button" class="btn btn-sm btn-ghost speak-msg-btn" data-idx="${idx}">Speak</button>
                    <button type="button" class="btn btn-sm btn-ghost pdf-msg-btn" data-idx="${idx}">📄 PDF</button>
                    ${idx === messages.length - 1 ? `<button type="button" class="btn btn-sm btn-outline-cyan regen-msg-btn">Regenerate</button>` : ''}
                  </div>`
                    : ''
                }
              </div>`
                  )
                  .join('')
          }
          ${
            state.ui.chatLoading
              ? state.ui.chatLoadingImage
                ? `
            <div class="msg-bubble msg-assistant">
              <div class="img-gen-stage">
                <div class="img-gen-canvas-box">
                  <div class="img-gen-canvas-inner">
                    <div class="img-gen-scanline"></div>
                    <div class="img-gen-core-ring">
                      <span class="img-gen-core-glyph">✨</span>
                    </div>
                    <div class="img-gen-title">AVIGNA AI Image Studio</div>
                    <div class="img-gen-prompt-pill">${escapeHtml(state.ui.chatLoadingImagePrompt || 'Rendering visual artwork...')}</div>
                    <div class="img-gen-progress-track">
                      <div class="img-gen-progress-bar"></div>
                    </div>
                    <small id="chat-loading-text" style="color:#94a3b8;margin-top:10px;display:block;">${escapeHtml(state.ui.chatLoadingText || 'Synthesizing image...')}</small>
                  </div>
                </div>
              </div>
            </div>`
                : `
            <div class="msg-bubble msg-assistant">
              <div class="typing-dots"><span></span><span></span><span></span></div>
              <small id="chat-loading-text" style="color:var(--text-secondary);margin-left:8px;">${escapeHtml(state.ui.chatLoadingText || 'Synthesizing encrypted response...')}</small>
            </div>`
              : ''
          }
          ${
            state.ui.chatError
              ? `<div class="form-error">
                  <div>${escapeHtml(state.ui.chatError)}</div>
                  ${
                    state.ui.lastImagePrompt
                      ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">
                          <button type="button" id="err-puter-flux-btn" class="btn btn-sm btn-primary">⚡ Try FLUX HD (Puter Free)</button>
                          <button type="button" id="err-retry-img-btn" class="btn btn-sm btn-outline-cyan">🔄 Retry Free Image</button>
                        </div>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>

        ${
          pendingAtts.length > 0
            ? `<div style="display:flex;flex-direction:column;gap:8px;padding:8px 2px 0;">
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                  ${pendingAtts
                    .map(
                      (a, idx) => `
                    <span class="badge badge-purple" style="gap:6px;padding:5px 10px;">
                      📎 ${escapeHtml(a.name)}
                      <button type="button" class="remove-att-btn" data-att-idx="${idx}" style="border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px;">✕</button>
                    </span>`
                    )
                    .join('')}
                </div>
                ${
                  pendingAtts.some((a) => a.mimeType === 'application/pdf')
                    ? `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;background:#0b1120;color:#e2e8f0;padding:8px 12px;border-radius:12px;border:1px solid rgba(56,189,248,0.32);">
                        <span style="font-size:0.8rem;font-weight:600;">📄 Dark PDF Studio: Ask anything about this file</span>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" id="chat-pdf-preview-btn" class="btn btn-sm btn-ghost" style="color:#7dd3fc;">👁️ View Dark PDF</button>
                          <button type="button" id="chat-pdf-sum-btn" class="btn btn-sm btn-primary">✨ Summarize PDF</button>
                          <button type="button" id="chat-pdf-quiz-btn" class="btn btn-sm btn-outline-cyan">🧠 Create Quiz from PDF</button>
                        </div>
                      </div>`
                    : ''
                }
              </div>`
            : ''
        }

        <form id="chat-send-form" class="chat-composer" style="flex-wrap:wrap;">
          <input id="chat-file-input" type="file" accept=".pdf,image/*,.txt,.md,.py,.js,.ts,.html,.css,.json,.csv" class="hidden" multiple />
          <textarea id="chat-input-box" class="glass-textarea" style="flex:1;min-width:200px;" placeholder="Ask anything, attach a PDF/image, or say 'Generate an image of...' / 'Make a PDF on...'" rows="2" ${state.ui.chatLoading ? 'disabled' : ''}>${escapeHtml(state.ui.chatDraft || '')}</textarea>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <button type="button" id="chat-attach-btn" class="icon-btn" title="Attach PDF, Image, or Document" style="height:44px;width:44px;" ${state.ui.chatLoading ? 'disabled' : ''}>📎</button>
            <button type="button" id="chat-gen-image-btn" class="btn btn-sm btn-outline-cyan" title="Generate AI Image from prompt" style="height:44px;padding:0 12px;" ${state.ui.chatLoading ? 'disabled' : ''}>🎨 Image</button>
            <button type="button" id="chat-make-pdf-btn" class="btn btn-sm btn-ghost" title="Answer & Download as PDF" style="height:44px;padding:0 12px;" ${state.ui.chatLoading ? 'disabled' : ''}>📄 PDF</button>
            <button type="button" id="chat-mic-btn" class="icon-btn" title="Voice input" style="height:44px;width:44px;" ${state.ui.chatLoading ? 'disabled' : ''}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
            </button>
            <button type="submit" class="btn btn-primary" style="height:44px;" ${state.ui.chatLoading ? 'disabled' : ''}>Send</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const msgBox = container.querySelector('#chat-messages-box');
  if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

  container.querySelector('#chat-new-btn')?.addEventListener('click', () => actions.createConversation());

  const searchInput = container.querySelector('#chat-search-input');
  searchInput?.addEventListener('input', (e) => {
    state.ui.chatSearch = e.target.value;
    renderChat(container, ctx);
    const next = container.querySelector('#chat-search-input');
    if (next) {
      next.focus();
      next.setSelectionRange(next.value.length, next.value.length);
    }
  });

  container.querySelectorAll('.session-item').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.rename-chat-btn') || e.target.closest('.delete-chat-btn')) return;
      actions.selectConversation(el.dataset.sessionId);
    });
  });

  container.querySelectorAll('.rename-chat-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const s = state.conversations.find((c) => c.id === btn.dataset.id);
      const next = prompt('Rename encrypted conversation:', s?.data?.title || '');
      if (next && next.trim()) {
        await actions.renameConversation(btn.dataset.id, next.trim());
      }
    });
  });

  container.querySelectorAll('.delete-chat-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (confirm('Delete this encrypted conversation permanently?')) {
        await actions.deleteConversation(btn.dataset.id);
      }
    });
  });

  container.querySelectorAll('.copy-msg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.idx)];
      if (m) actions.copyText(m.data.content);
    });
  });

  container.querySelectorAll('.speak-msg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.idx)];
      if (m) actions.speakText(m.data.content);
    });
  });

  container.querySelectorAll('.pdf-msg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.idx)];
      if (m) actions.downloadPdf(activeSession?.data?.title || 'AVIGNA Chat Response', m.data.content);
    });
  });

  container.querySelectorAll('.remove-att-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.removeChatAttachment(Number(btn.dataset.attIdx));
    });
  });

  container.querySelector('.regen-msg-btn')?.addEventListener('click', () => {
    actions.regenerateLastResponse();
  });

  container.querySelectorAll('.regen-img-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.prompt;
      if (p && !state.ui.chatLoading) {
        actions.sendChatMessage(p, { generateImage: true, seed: Math.floor(Math.random() * 999999) + 1 });
      }
    });
  });

  container.querySelectorAll('.puter-flux-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      actions.generateImageWithPuter(btn.dataset.prompt);
    });
  });

  container.querySelector('#err-puter-flux-btn')?.addEventListener('click', () => {
    actions.generateImageWithPuter(state.ui.lastImagePrompt);
  });

  container.querySelector('#err-retry-img-btn')?.addEventListener('click', () => {
    if (state.ui.lastImagePrompt && !state.ui.chatLoading) {
      actions.sendChatMessage(state.ui.lastImagePrompt, { generateImage: true });
    }
  });

  const inputBox = container.querySelector('#chat-input-box');
  inputBox?.addEventListener('input', () => {
    state.ui.chatDraft = inputBox.value;
  });
  inputBox?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      container.querySelector('#chat-send-form')?.requestSubmit();
    }
  });

  const fileInput = container.querySelector('#chat-file-input');
  container.querySelector('#chat-attach-btn')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', async (e) => {
    for (const f of Array.from(e.target.files || [])) {
      await actions.attachChatFile(f);
    }
    e.target.value = '';
  });

  container.querySelector('#chat-gen-image-btn')?.addEventListener('click', async () => {
    const promptVal = (inputBox?.value || '').trim() || prompt('Describe the image you want AVIGNA to generate:');
    if (!promptVal || state.ui.chatLoading) return;
    inputBox.value = '';
    state.ui.chatDraft = '';
    await actions.sendChatMessage(promptVal, { generateImage: true });
  });

  container.querySelector('#chat-make-pdf-btn')?.addEventListener('click', async () => {
    const promptVal = (inputBox?.value || '').trim();
    if (!promptVal || state.ui.chatLoading) {
      actions.toast('Type a topic or question first, then click 📄 PDF!');
      return;
    }
    inputBox.value = '';
    state.ui.chatDraft = '';
    await actions.sendChatMessage(promptVal, { forcePdf: true });
  });

  container.querySelector('#chat-send-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = (inputBox?.value || '').trim();
    if ((!text && (state.ui.pendingAttachments || []).length === 0) || state.ui.chatLoading) return;
    inputBox.value = '';
    state.ui.chatDraft = '';
    await actions.sendChatMessage(text);
  });

  container.querySelector('#chat-mic-btn')?.addEventListener('click', () => {
    actions.dictateIntoChat();
  });

  container.querySelector('#chat-socratic-btn')?.addEventListener('click', () => {
    actions.updateSettings({ socraticMode: !state.settings.socraticMode });
    actions.toast(state.settings.socraticMode ? 'Socratic AI Tutor ON (guides with hints first).' : 'Socratic AI Tutor OFF.');
  });

  container.querySelector('#chat-research-toggle-btn')?.addEventListener('click', () => {
    state.ui.researchMode = !state.ui.researchMode;
    renderChat(container, ctx);
  });

  container.querySelector('#chat-pdf-preview-btn')?.addEventListener('click', () => {
    actions.openPdfPreviewModal();
  });

  container.querySelector('#chat-pdf-sum-btn')?.addEventListener('click', async () => {
    const pdf = (state.ui.pendingAttachments || []).find((a) => a.mimeType === 'application/pdf');
    if (pdf && !state.ui.chatLoading) {
      await actions.sendChatMessage(`Summarize "${pdf.name}" cleanly with Key Takeaways, Section Breakdown, and Important Definitions.`);
    }
  });

  container.querySelector('#chat-pdf-quiz-btn')?.addEventListener('click', async () => {
    const pdf = (state.ui.pendingAttachments || []).find((a) => a.mimeType === 'application/pdf');
    if (pdf && !state.ui.chatLoading) {
      await actions.sendChatMessage(`Create an interactive 5-question multiple-choice quiz with answers and explanations based on "${pdf.name}".`);
    }
  });

  container.querySelector('#chat-web-search-btn')?.addEventListener('click', () => {
    actions.updateSettings({ webSearchEnabled: state.settings.webSearchEnabled === false });
  });

  container.querySelector('#chat-enable-webllm-btn')?.addEventListener('click', async () => {
    await actions.updateSettings({ model: 'webllm:Qwen2.5-0.5B-Instruct-q4f16_1-MLC' });
    actions.toast('Enabled Built-In WebGPU AI (Zero API Key)! Ask a question now.');
  });

  container.querySelector('#chat-open-settings-btn')?.addEventListener('click', () => {
    actions.navigate('settings');
  });
}
