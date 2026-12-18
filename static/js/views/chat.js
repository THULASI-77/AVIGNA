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
              ${((state.settings.model || '').toLowerCase().startsWith('gpt-') ? state.settings.openaiApiKey : state.settings.apiKey) ? `${(state.settings.model || '').toLowerCase().startsWith('gpt-') ? 'OpenAI' : 'Gemini'} (${escapeHtml(state.settings.model || 'gemini-3.5-flash-lite')})` : 'Local Neural Fallback Mode'} • AES-256-GCM Encrypted
            </small>
          </div>
          ${
            state.settings.memoryEnabled
              ? `<span class="badge badge-purple">Memory Active (${state.memories.length})</span>`
              : `<span class="badge badge-amber">Memory Paused</span>`
          }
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
                Ask questions, write code, brainstorm ideas, or say "Remember that I prefer concise Python examples."
              </p>
            </div>`
              : messages
                  .map(
                    (m, idx) => `
              <div class="msg-bubble ${m.data.role === 'user' ? 'msg-user' : 'msg-assistant'}">
                <div style="font-size:0.72rem;font-weight:700;letter-spacing:0.06em;color:var(--cyan);margin-bottom:6px;">
                  ${m.data.role === 'user' ? escapeHtml(state.settings.userName || 'YOU').toUpperCase() : 'AVIGNA'}
                </div>
                ${m.data.role === 'user' ? `<div>${escapeHtml(m.data.content).replace(/\n/g, '<br/>')}</div>` : renderMarkdown(m.data.content)}
                ${
                  m.data.role === 'assistant'
                    ? `
                  <div class="msg-actions">
                    <button type="button" class="btn btn-sm btn-ghost copy-msg-btn" data-idx="${idx}">Copy</button>
                    <button type="button" class="btn btn-sm btn-ghost speak-msg-btn" data-idx="${idx}">Speak</button>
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
              ? `
            <div class="msg-bubble msg-assistant">
              <div class="typing-dots"><span></span><span></span><span></span></div>
              <small style="color:var(--text-secondary);margin-left:8px;">Synthesizing encrypted response...</small>
            </div>`
              : ''
          }
          ${
            state.ui.chatError
              ? `<div class="form-error">${escapeHtml(state.ui.chatError)}</div>`
              : ''
          }
        </div>

        <form id="chat-send-form" class="chat-composer">
          <textarea id="chat-input-box" class="glass-textarea" placeholder="Message AVIGNA... (Shift+Enter for new line)" rows="2" ${state.ui.chatLoading ? 'disabled' : ''}></textarea>
          <button type="button" id="chat-mic-btn" class="icon-btn" title="Voice input" style="height:46px;width:46px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
          </button>
          <button type="submit" class="btn btn-primary" style="height:46px;" ${state.ui.chatLoading ? 'disabled' : ''}>Send</button>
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

  container.querySelector('.regen-msg-btn')?.addEventListener('click', () => {
    actions.regenerateLastResponse();
  });

  const inputBox = container.querySelector('#chat-input-box');
  inputBox?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      container.querySelector('#chat-send-form')?.requestSubmit();
    }
  });

  container.querySelector('#chat-send-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = inputBox.value.trim();
    if (!text || state.ui.chatLoading) return;
    inputBox.value = '';
    await actions.sendChatMessage(text);
  });

  container.querySelector('#chat-mic-btn')?.addEventListener('click', () => {
    actions.dictateIntoChat();
  });
}
