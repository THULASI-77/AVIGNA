import { escapeHtml, renderMarkdown } from '../markdown.js';

const LANGUAGES = ['Python', 'JavaScript', 'HTML', 'CSS', 'Java', 'C', 'C++'];
const ACTIONS = [
  { id: 'generate', label: 'Generate Code' },
  { id: 'explain', label: 'Explain Line-by-Line' },
  { id: 'debug', label: 'Identify Errors' },
  { id: 'improve', label: 'Suggest Improvements' },
  { id: 'output', label: 'Example Outputs' },
  { id: 'concept', label: 'Explain Concept' },
];

export function renderCodingView(container, ctx) {
  const { state, actions } = ctx;
  const lang = state.ui.codingLang || 'Python';
  const action = state.ui.codingAction || 'generate';
  const codeText = state.ui.codingInput || '';
  const promptText = state.ui.codingPrompt || '';
  const output = state.ui.codingOutput || '';
  const loading = state.ui.codingLoading || false;
  const approvedPreview = state.ui.codingPreviewApproved || false;

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <h3 class="card-title">AVIGNA Coding Lab</h3>
        <span class="badge badge-amber">Safety: Manual Approval Required Before Code Execution</span>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
        <div>
          <label class="field-label" for="coding-lang-select">Language</label>
          <select id="coding-lang-select" class="glass-select" style="width:170px;">
            ${LANGUAGES.map((l) => `<option value="${l}" ${l === lang ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </div>
        <div style="flex:1;min-width:220px;">
          <label class="field-label" for="coding-action-select">Mode</label>
          <select id="coding-action-select" class="glass-select">
            ${ACTIONS.map((a) => `<option value="${a.id}" ${a.id === action ? 'selected' : ''}>${a.label}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="coding-grid">
        <div>
          <label class="field-label" for="coding-prompt-box">Task / Question</label>
          <input id="coding-prompt-box" type="text" class="glass-input" placeholder="e.g., Implement binary search or explain pointers..." value="${escapeHtml(promptText)}" style="margin-bottom:10px;" />
          <label class="field-label" for="coding-editor-box">Code Workspace (Never auto-executed)</label>
          <textarea id="coding-editor-box" class="glass-textarea code-editor" placeholder="Paste or write ${escapeHtml(lang)} code here...">${escapeHtml(codeText)}</textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button id="coding-run-ai-btn" class="btn btn-primary" ${loading ? 'disabled' : ''}>
              ${loading ? 'Analyzing...' : 'Analyze / Generate with AVIGNA'}
            </button>
            <button id="coding-save-btn" class="btn btn-outline-cyan" ${!codeText.trim() ? 'disabled' : ''}>
              Save Snippet Encrypted
            </button>
            ${
              lang === 'HTML' || lang === 'CSS' || lang === 'JavaScript'
                ? `<button id="coding-approve-preview-btn" class="btn btn-ghost">Approve & Preview (${escapeHtml(lang)})</button>`
                : ''
            }
          </div>
        </div>

        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
            <label class="field-label">AVIGNA Code Intelligence</label>
            ${output ? `<button id="coding-copy-out-btn" class="btn btn-sm btn-ghost">Copy Output</button>` : ''}
          </div>
          <div class="card" style="min-height:335px;max-height:460px;overflow-y:auto;background:var(--bg-input);">
            ${
              loading
                ? `<div style="display:flex;align-items:center;gap:10px;"><div class="spinner"></div><span>Analyzing ${escapeHtml(lang)} code...</span></div>`
                : output
                ? renderMarkdown(output)
                : `<p style="color:var(--text-secondary);font-size:0.86rem;margin:0;">Select a language (${LANGUAGES.join(', ')}), choose a mode, and click <strong>Analyze / Generate</strong>.</p>`
            }
          </div>
          ${
            approvedPreview && (lang === 'HTML' || lang === 'CSS' || lang === 'JavaScript')
              ? `
            <div style="margin-top:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <small style="color:var(--emerald);">User-Approved Sandboxed Preview</small>
                <button id="coding-close-preview-btn" class="btn btn-sm btn-ghost">Close Preview</button>
              </div>
              <iframe id="coding-sandbox-frame" class="sandbox-iframe" sandbox="allow-scripts"></iframe>
            </div>`
              : ''
          }
        </div>
      </div>
    </div>

    ${
      state.codeSnippets.length > 0
        ? `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Encrypted Code Snippets (${state.codeSnippets.length})</h3>
        </div>
        <div class="item-list">
          ${state.codeSnippets
            .map(
              (s) => `
            <div class="list-row">
              <div class="list-row-main">
                <div class="list-row-title">${escapeHtml(s.data.title)} <span class="badge badge-cyan">${escapeHtml(s.data.language)}</span></div>
                <div class="list-row-meta">${new Date(s.updatedAt).toLocaleString()}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-sm btn-ghost load-snippet-btn" data-id="${escapeHtml(s.id)}">Load</button>
                <button class="btn btn-sm btn-danger del-snippet-btn" data-id="${escapeHtml(s.id)}">Delete</button>
              </div>
            </div>`
            )
            .join('')}
        </div>
      </div>`
        : ''
    }
  `;

  const editorBox = container.querySelector('#coding-editor-box');
  const promptBox = container.querySelector('#coding-prompt-box');

  container.querySelector('#coding-lang-select')?.addEventListener('change', (e) => {
    state.ui.codingLang = e.target.value;
    state.ui.codingPreviewApproved = false;
    renderCodingView(container, ctx);
  });

  container.querySelector('#coding-action-select')?.addEventListener('change', (e) => {
    state.ui.codingAction = e.target.value;
  });

  editorBox?.addEventListener('input', (e) => {
    state.ui.codingInput = e.target.value;
  });

  promptBox?.addEventListener('input', (e) => {
    state.ui.codingPrompt = e.target.value;
  });

  container.querySelector('#coding-run-ai-btn')?.addEventListener('click', async () => {
    state.ui.codingInput = editorBox.value;
    state.ui.codingPrompt = promptBox.value;
    await actions.runCodingAssistant(
      state.ui.codingLang || 'Python',
      state.ui.codingAction || 'generate',
      state.ui.codingPrompt,
      state.ui.codingInput
    );
  });

  container.querySelector('#coding-save-btn')?.addEventListener('click', async () => {
    const code = editorBox.value.trim();
    if (!code) return;
    const title = prompt('Snippet title:', `${state.ui.codingLang || 'Python'} Snippet`);
    if (title && title.trim()) {
      await actions.saveCodeSnippet(title.trim(), state.ui.codingLang || 'Python', code);
    }
  });

  container.querySelector('#coding-copy-out-btn')?.addEventListener('click', () => {
    actions.copyText(state.ui.codingOutput || '');
  });

  container.querySelector('#coding-approve-preview-btn')?.addEventListener('click', () => {
    if (confirm('Approve running this HTML/CSS/JS snippet inside a sandboxed preview iframe?')) {
      state.ui.codingPreviewApproved = true;
      renderCodingView(container, ctx);
      const frame = container.querySelector('#coding-sandbox-frame');
      if (frame) {
        const val = editorBox.value;
        const curLang = state.ui.codingLang;
        frame.srcdoc =
          curLang === 'HTML'
            ? val
            : curLang === 'CSS'
            ? `<style>${val}</style><div class="card">CSS Preview Box</div>`
            : `<pre id="out"></pre><script>const log=(...a)=>{document.getElementById('out').textContent+=a.join(' ')+'\\n';};console.log=log;try{${val}}catch(e){log('Error:',e.message)}</script>`;
      }
    }
  });

  container.querySelector('#coding-close-preview-btn')?.addEventListener('click', () => {
    state.ui.codingPreviewApproved = false;
    renderCodingView(container, ctx);
  });

  container.querySelectorAll('.load-snippet-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = state.codeSnippets.find((item) => item.id === btn.dataset.id);
      if (s) {
        state.ui.codingLang = s.data.language;
        state.ui.codingInput = s.data.code;
        state.ui.codingPreviewApproved = false;
        renderCodingView(container, ctx);
      }
    });
  });

  container.querySelectorAll('.del-snippet-btn').forEach((btn) => {
    btn.addEventListener('click', () => actions.deleteCodeSnippet(btn.dataset.id));
  });
}
