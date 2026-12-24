import { escapeHtml } from '../markdown.js';

export function renderSettingsView(container, ctx) {
  const { state, actions, vault } = ctx;
  const s = state.settings;

  container.innerHTML = `
    <div class="grid-2" style="margin-bottom:16px;">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Profile & Appearance</h3>
        </div>
        <form id="settings-profile-form" style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <label class="field-label" for="set-username">Display Name</label>
            <input id="set-username" type="text" class="glass-input" value="${escapeHtml(s.userName || 'Commander')}" required />
          </div>
          <div>
            <label class="field-label" for="set-theme">Theme Mode</label>
            <select id="set-theme" class="glass-select">
              <option value="dark" ${(s.theme || 'dark') === 'dark' ? 'selected' : ''}>Midnight Obsidian (Dark)</option>
              <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Quantum Frost (Light)</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="set-autolock">Auto-Lock Vault (Minutes, 0 = Never)</label>
            <input id="set-autolock" type="number" min="0" max="120" class="glass-input" value="${Number(s.autoLockMinutes ?? 15)}" />
          </div>
          <button type="submit" class="btn btn-primary">Save Encrypted Profile</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Multi-Model AI Intelligence</h3>
          <span class="badge ${(s.apiKey || s.openaiApiKey) ? 'badge-emerald' : 'badge-amber'}">${(s.apiKey || s.openaiApiKey) ? 'API Key Encrypted' : 'Demo Mode'}</span>
        </div>
        <form id="settings-ai-form" style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <label class="field-label" for="aiModelSelect">Active AI Model</label>
            <select id="aiModelSelect" class="glass-select">
              <option value="gemini-4-neon" ${s.model === 'gemini-4-neon' ? 'selected' : ''}>gemini-4-neon (Google Gemini 4 Neon)</option>
              <option value="gemini-4-hydrogen" ${s.model === 'gemini-4-hydrogen' ? 'selected' : ''}>gemini-4-hydrogen (Google Gemini 4 Hydrogen)</option>
              <option value="gpt-6.3-astra" ${s.model === 'gpt-6.3-astra' ? 'selected' : ''}>gpt-6.3-astra (OpenAI ChatGPT GPT-6.3 Astra)</option>
              <option value="gemini-3.5-flash-lite" ${(s.model || 'gemini-3.5-flash-lite') === 'gemini-3.5-flash-lite' ? 'selected' : ''}>gemini-3.5-flash-lite (Google AI Studio Free Tier)</option>
              <option value="gemini-3.5-flash" ${s.model === 'gemini-3.5-flash' ? 'selected' : ''}>gemini-3.5-flash (Balanced)</option>
              <option value="gemini-3.5-pro" ${s.model === 'gemini-3.5-pro' ? 'selected' : ''}>gemini-3.5-pro (Deep Reasoning)</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="set-model-custom">Or Custom Model ID (Optional override)</label>
            <input id="set-model-custom" type="text" class="glass-input" placeholder="e.g. gemini-4-neon or gpt-6.3-astra" value="${['gemini-4-neon','gemini-4-hydrogen','gpt-6.3-astra','gemini-3.5-flash-lite','gemini-3.5-flash','gemini-3.5-pro'].includes(s.model) ? '' : escapeHtml(s.model || '')}" />
          </div>
          <div>
            <label class="field-label" for="set-apikey">Google Gemini API Key (Stored AES-256-GCM Encrypted)</label>
            <input id="set-apikey" type="password" class="glass-input" placeholder="AIza..." value="${escapeHtml(s.apiKey || '')}" />
          </div>
          <div>
            <label class="field-label" for="openaiApiKey">OpenAI API Key (Stored AES-256-GCM Encrypted)</label>
            <input id="openaiApiKey" type="password" class="glass-input" placeholder="sk-..." value="${escapeHtml(s.openaiApiKey || '')}" />
          </div>
          <button type="submit" class="btn btn-primary">Save Encrypted AI Config</button>
        </form>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Post-Quantum Security &amp; Key Rotation</h3>
          <span class="badge badge-cyan">${vault.storageMode === 'indexeddb' ? 'Browser IndexedDB' : 'SQLite Vault'} • ${escapeHtml(vault.fingerprint || 'ACTIVE')}</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid rgba(16,185,129,0.35);background:rgba(16,185,129,0.1);margin-bottom:12px;">
          <span id="pqc-status-badge" class="badge badge-emerald" style="font-weight:700;">
            ${vault.pqcActive ? '🛡️ NIST FIPS 203 ML-KEM-768 Quantum-Safe Active' : 'AES-256-GCM Standard Mode'}
          </span>
          <small style="font-family:var(--font-mono);color:var(--text-secondary);">
            ${vault.pqcActive && vault.pqPublicKeyHex ? `PK Fingerprint: ${escapeHtml(vault.pqPublicKeyHex)}` : 'PBKDF2 + AES-256-GCM'}
          </small>
        </div>
        <form id="settings-rotate-form" style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px;">
          <label class="field-label" for="set-new-pass">Change Master Passphrase (Re-encrypts with ML-KEM-768 + AES-256-GCM)</label>
          <input id="set-new-pass" type="password" class="glass-input" placeholder="New master passphrase (min 6 chars)" minlength="6" required />
          <button type="submit" class="btn btn-outline-cyan">Rotate Quantum + AES Keys</button>
        </form>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="settings-inspect-btn" class="btn btn-secondary">Inspect Raw Ciphertext</button>
          <button id="settings-lock-btn" class="btn btn-ghost">Lock Vault Now</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Encrypted Backup & Recovery</h3>
        </div>
        <p style="font-size:0.86rem;color:var(--text-secondary);margin:0 0 14px;">
          Export your entire database as a portable encrypted JSON backup, or restore from an existing backup.
        </p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <button id="settings-export-btn" class="btn btn-primary">Download Encrypted Backup</button>
          <label class="btn btn-outline-cyan" style="cursor:pointer;">
            Import Encrypted Backup
            <input id="settings-import-file" type="file" accept=".json" class="hidden" />
          </label>
        </div>
        <button id="settings-reset-btn" class="btn btn-danger">Reset & Wipe Entire Vault</button>
      </div>
    </div>
  `;

  container.querySelector('#settings-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await actions.updateSettings({
      userName: container.querySelector('#set-username').value.trim() || 'Commander',
      theme: container.querySelector('#set-theme').value,
      autoLockMinutes: Math.max(0, Number(container.querySelector('#set-autolock').value || 0)),
    });
    actions.toast('Encrypted profile saved.');
  });

  container.querySelector('#settings-ai-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const customModel = container.querySelector('#set-model-custom')?.value.trim();
    const selectedModel = container.querySelector('#aiModelSelect').value;
    await actions.updateSettings({
      apiKey: container.querySelector('#set-apikey').value.trim(),
      openaiApiKey: container.querySelector('#openaiApiKey').value.trim(),
      model: customModel || selectedModel,
    });
    actions.toast('AI models & keys encrypted and saved.');
  });

  container.querySelector('#settings-rotate-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const passEl = container.querySelector('#set-new-pass');
    const nextPass = passEl.value;
    if (nextPass.length < 6) return;
    const count = await vault.rotatePassphrase(nextPass);
    passEl.value = '';
    actions.toast(`Rotated encryption key across ${count} records!`);
    renderSettingsView(container, ctx);
  });

  container.querySelector('#settings-inspect-btn')?.addEventListener('click', () => actions.openEncryptionInspector());
  container.querySelector('#settings-lock-btn')?.addEventListener('click', () => actions.lockVault());

  container.querySelector('#settings-export-btn')?.addEventListener('click', async () => {
    const data = await vault.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `avigna-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    actions.toast('Encrypted backup downloaded.');
  });

  container.querySelector('#settings-import-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await vault.importBackup(json);
      actions.toast('Backup imported! Please unlock with the backup passphrase.');
      actions.lockVault();
    } catch {
      actions.toast('Import failed: invalid backup format.');
    }
  });

  container.querySelector('#settings-reset-btn')?.addEventListener('click', async () => {
    if (confirm('This permanently deletes all encrypted chats, memories, tasks, study decks, and settings. Continue?')) {
      await vault.resetVault();
      location.reload();
    }
  });
}
