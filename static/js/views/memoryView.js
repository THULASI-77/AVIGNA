import { escapeHtml } from '../markdown.js';

export function renderMemoryView(container, ctx) {
  const { state, actions, vault } = ctx;
  const enabled = state.settings.memoryEnabled !== false;

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Personal AI Memory Controls</h3>
          <span class="badge ${enabled ? 'badge-emerald' : 'badge-amber'}">${enabled ? 'Active' : 'Disabled'}</span>
        </div>
        <p style="font-size:0.88rem;color:var(--text-secondary);margin:0 0 14px;">
          Memory is transparent, optional, and encrypted with <strong>AES-256-GCM</strong>. When enabled, AVIGNA injects your saved preferences and goals into prompts for personalized answers.
        </p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="mem-toggle-btn" class="btn ${enabled ? 'btn-outline-cyan' : 'btn-primary'}">
            ${enabled ? 'Disable Memory Injection' : 'Enable Memory Injection'}
          </button>
          <button type="button" id="mem-export-avigna-btn" class="btn btn-outline-cyan" title="Germany BSI / GDPR Zero-Cloud AES-256-GCM Encrypted Backup">
            📦 Export Encrypted Backup (.avigna)
          </button>
          <label class="btn btn-ghost" style="cursor:pointer;" title="Restore .avigna or .json encrypted backup locally">
            ♻️ Restore Backup
            <input id="mem-import-avigna-input" type="file" accept=".avigna,.json" class="hidden" />
          </label>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Add Encrypted Memory</h3>
        </div>
        <form id="mem-add-form" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;gap:10px;">
            <select id="mem-category" class="glass-select" style="max-width:170px;">
              <option value="preference">Preference</option>
              <option value="goal">Goal</option>
              <option value="learning">Learning Style</option>
              <option value="fact">Personal Context</option>
            </select>
            <input id="mem-content" type="text" class="glass-input" placeholder="e.g., I am preparing for Python & AI interviews" required />
          </div>
          <button type="submit" class="btn btn-primary">Save Encrypted Memory</button>
        </form>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Saved Memories (${state.memories.length})</h3>
        <span class="badge badge-purple">Inspectable & Editable</span>
      </div>
      <div class="item-list">
        ${
          state.memories.length === 0
            ? `<p style="color:var(--text-secondary);font-size:0.88rem;margin:0;">No memories saved yet. Add a preference or goal above, or tell AVIGNA in chat "Remember that...".</p>`
            : state.memories
                .map(
                  (m) => `
            <div class="list-row">
              <div class="list-row-main">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                  <span class="badge badge-cyan">${escapeHtml(m.data.category || 'note')}</span>
                  <small style="color:var(--text-muted);">${new Date(m.updatedAt).toLocaleString()}</small>
                </div>
                <div class="list-row-title">${escapeHtml(m.data.content)}</div>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn btn-sm btn-ghost mem-edit-btn" data-id="${escapeHtml(m.id)}">Edit</button>
                <button class="btn btn-sm btn-danger mem-del-btn" data-id="${escapeHtml(m.id)}">Delete</button>
              </div>
            </div>`
                )
                .join('')
        }
      </div>
    </div>
  `;

  container.querySelector('#mem-toggle-btn')?.addEventListener('click', async () => {
    await actions.updateSettings({ memoryEnabled: !enabled });
    actions.toast(enabled ? 'Personal AI Memory paused.' : 'Personal AI Memory enabled.');
  });

  container.querySelector('#mem-export-avigna-btn')?.addEventListener('click', async () => {
    try {
      const data = await vault.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `avigna-memory-backup-${new Date().toISOString().slice(0, 10)}.avigna`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      actions.toast('BSI/GDPR AES-256-GCM encrypted backup (.avigna) exported!');
    } catch (err) {
      actions.toast(`Export error: ${err.message}`);
    }
  });

  container.querySelector('#mem-import-avigna-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      await vault.importBackup(json);
      actions.toast('Encrypted .avigna backup restored! Enter your passphrase to unlock.');
      actions.lockVault();
    } catch {
      actions.toast('Restore failed: Invalid AVIGNA encrypted backup file.');
    }
  });

  container.querySelector('#mem-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const category = container.querySelector('#mem-category').value;
    const contentEl = container.querySelector('#mem-content');
    const content = contentEl.value.trim();
    if (!content) return;
    await actions.saveMemory(category, content);
    contentEl.value = '';
  });

  container.querySelectorAll('.mem-edit-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const m = state.memories.find((item) => item.id === btn.dataset.id);
      if (!m) return;
      const updated = prompt('Edit memory:', m.data.content);
      if (updated && updated.trim()) {
        await actions.updateMemory(m.id, m.data.category, updated.trim());
      }
    });
  });

  container.querySelectorAll('.mem-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await actions.deleteMemory(btn.dataset.id);
    });
  });
}
