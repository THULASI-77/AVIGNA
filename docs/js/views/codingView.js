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
                ? `<button id="coding-run-code-btn" class="btn btn-secondary">▶ Run Code</button>`
                : `<button id="coding-run-code-btn" class="btn btn-ghost" title="Live preview supports HTML, CSS, and JavaScript">▶ Run Code (HTML/CSS/JS)</button>`
            }
          </div>
        </div>

        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
            <label class="field-label">AVIGNA Code Intelligence & Live Preview</label>
            ${output ? `<button id="coding-copy-out-btn" class="btn btn-sm btn-ghost">Copy Output</button>` : ''}
          </div>
          <div class="card" style="min-height:220px;max-height:360px;overflow-y:auto;background:var(--bg-input);">
            ${
              loading
                ? `<div style="display:flex;align-items:center;gap:10px;"><div class="spinner"></div><span>Analyzing ${escapeHtml(lang)} code...</span></div>`
                : output
                ? renderMarkdown(output)
                : `<p style="color:var(--text-secondary);font-size:0.86rem;margin:0;">Select a language (${LANGUAGES.join(', ')}), choose a mode, and click <strong>Analyze / Generate</strong>, or paste HTML/CSS/JS and click <strong>Run Code</strong>.</p>`
            }
          </div>
          <div id="coding-preview-panel" style="margin-top:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <small style="color:${approvedPreview ? 'var(--emerald)' : 'var(--text-secondary)'};">
                ${approvedPreview ? 'Live Sandboxed Preview (Active)' : 'Sandboxed Preview Panel (Click "Run Code" to test HTML/CSS/JS)'}
              </small>
              ${approvedPreview ? `<button id="coding-close-preview-btn" class="btn btn-sm btn-ghost">Clear Preview</button>` : ''}
            </div>
            ${
              approvedPreview && (lang === 'HTML' || lang === 'CSS' || lang === 'JavaScript')
                ? `<iframe id="coding-sandbox-frame" class="sandbox-iframe" sandbox="allow-scripts"></iframe>`
                : `<div class="list-row" style="justify-content:center;min-height:90px;color:var(--text-muted);font-size:0.84rem;">No code executed yet. AI output never runs automatically.</div>`
            }
          </div>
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

  container.querySelector('#coding-run-code-btn')?.addEventListener('click', () => {
    const val = editorBox.value;
    const curLang = state.ui.codingLang || 'Python';
    if (!['HTML', 'CSS', 'JavaScript'].includes(curLang)) {
      actions.toast(`Live iframe Run Code supports HTML, CSS, and JavaScript. Use "Analyze / Generate" for ${curLang}.`);
      return;
    }
    if (!val.trim()) {
      actions.toast('Enter HTML, CSS, or JavaScript code in the editor first.');
      return;
    }
    state.ui.codingInput = val;
    state.ui.codingPreviewApproved = true;
    renderCodingView(container, ctx);
    const frame = container.querySelector('#coding-sandbox-frame');
    if (frame) {
      frame.srcdoc =
        curLang === 'HTML'
          ? val
          : curLang === 'CSS'
          ? `<style>${val}</style><div class="card"><h2>AVIGNA CSS Preview</h2><p>Styled element preview box</p></div>`
          : `<style>body{font-family:monospace;background:#070c1b;color:#e2e8f0;padding:12px;margin:0;}</style><pre id="out"></pre><script>const log=(...a)=>{document.getElementById('out').textContent+=a.map(v=>typeof v==='object'?JSON.stringify(v):String(v)).join(' ')+'\\n';};console.log=log;console.error=(...a)=>log('ERROR:',...a);try{${val}}catch(e){log('Error:',e.message)}</script>`;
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
