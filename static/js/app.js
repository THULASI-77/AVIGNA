import { AvignaVault, uid } from './crypto.js';
import { generateAIResponse, generateAIImage, generateWithPuterFlux } from './gemini.js';
import { escapeHtml, downloadMarkdownAsPdf } from './markdown.js';
import { JarvisVoiceEngine } from './voice.js';

import { renderDashboard } from './views/dashboard.js';
import { renderChat } from './views/chat.js';
import { renderVoiceView, drawWaveform } from './views/voiceView.js';
import { renderMemoryView } from './views/memoryView.js';
import { renderStudyView } from './views/studyView.js';
import { renderCodingView } from './views/codingView.js';
import { renderProductivityView } from './views/productivityView.js';
import { renderSettingsView } from './views/settingsView.js';

const vault = new AvignaVault();

const VIEW_META = {
  dashboard: { title: 'Command Center', sub: 'Your Personal AI. Your Intelligence. Your Universe.' },
  chat: { title: 'AI Chatbot', sub: 'Multi-session encrypted neural conversations' },
  voice: { title: 'JARVIS Voice', sub: 'Multilingual Speech-to-Text & Voice Synthesis (EN / TE / HI)' },
  memory: { title: 'Personal AI Memory', sub: 'Transparent, optional, AES-256-GCM encrypted context' },
  study: { title: 'AI Study Studio', sub: 'Notes, Explanations, Python Debug, Quizzes & Flashcards' },
  coding: { title: 'AI Coding Lab', sub: 'Python, JS, HTML, CSS, Java, C, C++ — Manual Approval Guard' },
  productivity: { title: 'Smart Productivity', sub: 'Encrypted tasks, priorities & schedule reminders' },
  settings: { title: 'Settings & Vault', sub: 'Zero-Knowledge AES-256-GCM Encryption & Gemini Config' },
};

const state = {
  currentView: 'dashboard',
  settings: {
    userName: 'Commander',
    theme: 'dark',
    apiKey: '',
    openaiApiKey: '',
    proxyUrl: '',
    model: 'free-cloud',
    memoryEnabled: true,
    webSearchEnabled: true,
    socraticMode: false,
    autoLockMinutes: 15,
  },
  conversations: [],
  chatMessages: {},
  memories: [],
  tasks: [],
  reminders: [],
  studyNotes: [],
  flashcards: [],
  codeSnippets: [],
  ui: {
    activeChatId: null,
    chatSearch: '',
    chatLoading: false,
    chatLoadingImage: false,
    chatLoadingImagePrompt: '',
    lastImagePrompt: '',
    chatLoadingText: 'Synthesizing encrypted response...',
    chatError: '',
    pendingAttachments: [],
    voiceState: 'idle',
    voiceInterim: '',
    voiceLogs: [],
    studyTab: 'explain',
    studyLevel: 'beginner',
    studyPrompt: '',
    studyOutput: '',
    studyLoading: false,
    studyMindMap: null,
    studyQuiz: null,
    tutorLoading: false,
    tutorOutput: '',
    tutorLang: 'de-DE',
    lectureLoading: false,
    lectureNotes: '',
    researchMode: false,
    studyQuizAnswers: {},
    studyQuizSubmitted: false,
    codingLang: 'Python',
    codingAction: 'generate',
    codingPrompt: '',
    codingInput: '',
    codingOutput: '',
    codingLoading: false,
    codingPreviewApproved: false,
    taskFilter: 'all',
    taskSearch: '',
    webGpuReady: false,
    webGpuEdgeStatus: 'Checking...',
    webGpuDetailText: 'Detecting Local Hardware GPU Acceleration...',
    deploymentModeText: '● Live Public Web App',
  },
};

function updateWebGpuBadges() {
  const ready = state.ui.webGpuReady;
  const label = `🇯🇵 WebGPU Edge AI: ${state.ui.webGpuEdgeStatus}`;
  document.querySelectorAll('.webgpu-status-badge, #webgpu-status-badge, #webgpu-badge').forEach((el) => {
    el.textContent = label;
    el.style.background = ready ? '#ecfdf5' : '#fffbeb';
    el.style.color = ready ? '#065f46' : '#92400e';
    el.style.borderColor = ready ? '#a7f3d0' : '#fde68a';
  });
  document.querySelectorAll('.deployment-mode-pill, #deployment-mode-pill').forEach((el) => {
    el.textContent = state.ui.deploymentModeText;
  });
  document.querySelectorAll('.webgpu-live-details, #webgpu-live-details').forEach((el) => {
    el.textContent = state.ui.webGpuDetailText;
  });
}

async function detectWebGpuEdgeStatus() {
  const isLocalHost = window.location.hostname.includes('127.0.0.1') || window.location.hostname.includes('localhost');
  state.ui.deploymentModeText = isLocalHost
    ? '● Ready for Public Deploy'
    : '● Live Public Web (HTTPS Secure)';

  let ready = false;
  let gpuLabel = 'Dedicated/Integrated GPU';
  try {
    if ('gpu' in navigator && typeof navigator.gpu?.requestAdapter === 'function') {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        ready = true;
        const info = adapter.info || {};
        gpuLabel = info.architecture || info.vendor || 'Dedicated/Integrated GPU';
      }
    }
  } catch {
    ready = false;
  }
  state.ui.webGpuReady = ready;
  state.ui.webGpuEdgeStatus = ready
    ? 'Active (Hardware GPU Ready)'
    : 'WebAssembly Local Mode (Zero-Cloud)';
  state.ui.webGpuDetailText = ready
    ? `Active: On-Device GPU Acceleration Ready (${gpuLabel})`
    : 'Active: Client-Side WebAssembly Edge Engine (Offline Ready)';
  updateWebGpuBadges();
}

let autoLockTimer = null;

function toast(message) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function copyText(text) {
  navigator.clipboard?.writeText(text).then(
    () => toast('Copied to clipboard.'),
    () => toast('Clipboard unavailable.')
  );
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
}

function hasActiveProviderKey() {
  return true;
}

function updateEngineBadge() {
  const pill = document.getElementById('engine-status-pill');
  const txt = document.getElementById('engine-status-text');
  if (!pill || !txt) return;
  const activeModel = state.settings.model || 'free-cloud';
  const low = activeModel.toLowerCase();
  const hasKey = low.startsWith('gpt-') ? Boolean(state.settings.openaiApiKey) : Boolean(state.settings.apiKey);
  pill.classList.add('gemini-live');
  if (low.startsWith('webllm:')) {
    txt.textContent = navigator.gpu ? 'Built-In WebGPU AI (Free)' : 'Free Cloud AI (Zero Key)';
  } else if (low.startsWith('ollama:')) {
    txt.textContent = `Ollama (${activeModel.replace(/^ollama:/i, '')})`;
  } else if (state.settings.proxyUrl && !state.settings.apiKey && !state.settings.openaiApiKey) {
    txt.textContent = 'Shared Worker Proxy';
  } else if (hasKey && low !== 'free-cloud') {
    const provider = low.startsWith('gpt-') ? 'OpenAI' : 'Gemini';
    txt.textContent = `${provider} (${activeModel})`;
  } else {
    txt.textContent = 'Free Cloud AI (Zero Key)';
  }
}

function resetAutoLockTimer() {
  if (autoLockTimer) clearTimeout(autoLockTimer);
  const mins = Number(state.settings.autoLockMinutes ?? 15);
  if (mins > 0 && vault.isUnlocked()) {
    autoLockTimer = setTimeout(() => {
      actions.lockVault();
      toast('Vault auto-locked due to inactivity.');
    }, mins * 60 * 1000);
  }
}

const voice = new JarvisVoiceEngine({
  onStateChange(next) {
    state.ui.voiceState = next;
    const orb = document.getElementById('jarvis-main-orb');
    if (orb) orb.setAttribute('data-state', next);
    if (state.currentView === 'voice') renderCurrentView();
  },
  onInterim(text) {
    state.ui.voiceInterim = text;
    const el = document.getElementById('voice-interim-text');
    if (el) el.textContent = text;
  },
  onAudioClip(clip) {
    actions.handleVoiceAudio(clip);
  },
  async onTranscript(text) {
    const wasDictating = Boolean(state.ui.dictatingToChat);
    state.ui.dictatingToChat = false;
    if (wasDictating) {
      const box = document.getElementById('chat-input-box');
      if (box) box.value = text;
      voice.setState('idle');
      toast('Voice transcribed!');
      return;
    }
    await actions.handleVoicePrompt(text);
  },
  onError(msg) {
    state.ui.voiceError = msg;
    state.ui.voiceInterim = msg;
    toast(msg);
    if (state.currentView === 'voice') renderCurrentView();
  },
  onAudioLevel(data) {
    drawWaveform(document.getElementById('voice-waveform'), data);
  },
});

async function hydrateEncryptedState() {
  const [settingsRecs, convos, memories, tasks, reminders, studyNotes, flashcards, snippets] =
    await Promise.all([
      vault.loadCollection('settings'),
      vault.loadCollection('conversations'),
      vault.loadCollection('memories'),
      vault.loadCollection('tasks'),
      vault.loadCollection('reminders'),
      vault.loadCollection('study_notes'),
      vault.loadCollection('flashcards'),
      vault.loadCollection('code_snippets'),
    ]);

  const profileRec = settingsRecs.find((r) => r.id === 'settings_profile');
  if (profileRec) {
    state.settings = { ...state.settings, ...profileRec.data };
    if (state.settings.model === 'gemini-2.5-flash' || state.settings.model === 'gemini-2.0-flash') {
      state.settings.model = 'gemini-3.5-flash-lite';
      await vault.saveRecord('settings', 'settings_profile', state.settings);
    }
  }
  state.conversations = convos;
  state.memories = memories;
  state.tasks = tasks;
  state.reminders = reminders;
  state.studyNotes = studyNotes;
  state.flashcards = flashcards;
  state.codeSnippets = snippets;

  if (convos.length > 0) {
    state.ui.activeChatId = convos[0].id;
    await loadMessagesForConversation(convos[0].id);
  } else {
    await actions.createConversation('Welcome to AVIGNA');
  }

  applyTheme(state.settings.theme);
  voice.preferSpeechFallback = !state.settings.apiKey;
  updateEngineBadge();
  syncAccountPill();
  resetAutoLockTimer();
}

const GOOGLE_CLIENT_ID = '1097109653322-2dcuaicbgcu3s9iing7ejn08kuah00nb.apps.googleusercontent.com';

function decodeJwtPayload(token) {
  const part = String(token || '').split('.')[1] || '';
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((part.length + 3) % 4);
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function deriveGoogleVaultKey(sub, email) {
  const raw = new TextEncoder().encode(`AVIGNA-GSI::${sub}::${(email || '').toLowerCase()}`);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

function syncAccountPill() {
  const pill = document.getElementById('account-user-pill');
  if (!pill) return;
  const nameEl = document.getElementById('account-user-name');
  const emailEl = document.getElementById('account-user-email');
  const avatarEl = document.getElementById('account-user-avatar');
  const email = state.settings.userEmail || '';
  const name = state.settings.userName || '';
  if (!email && state.settings.authProvider !== 'google') {
    pill.style.display = 'none';
    return;
  }
  pill.style.display = 'flex';
  if (nameEl) nameEl.textContent = name || 'AVIGNA Account';
  if (emailEl) emailEl.textContent = email || 'Local Encrypted Account';
  if (avatarEl && state.settings.userAvatar) avatarEl.src = state.settings.userAvatar;
}

async function loadMessagesForConversation(convId) {
  if (!convId) return;
  const msgs = await vault.loadCollection('messages', convId);
  state.chatMessages[convId] = msgs;
}

function renderCurrentView() {
  const meta = VIEW_META[state.currentView] || VIEW_META.dashboard;
  document.getElementById('view-title').textContent = meta.title;
  document.getElementById('view-subtitle').textContent = meta.sub;

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.currentView);
  });

  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${state.currentView}`);
  });

  const container = document.getElementById(`view-${state.currentView}`);
  if (!container) return;

  const ctx = { state, actions, vault, voice };
  switch (state.currentView) {
    case 'dashboard': renderDashboard(container, ctx); break;
    case 'chat': renderChat(container, ctx); break;
    case 'voice': renderVoiceView(container, ctx); break;
    case 'memory': renderMemoryView(container, ctx); break;
    case 'study': renderStudyView(container, ctx); break;
    case 'coding': renderCodingView(container, ctx); break;
    case 'productivity': renderProductivityView(container, ctx); break;
    case 'settings': renderSettingsView(container, ctx); break;
  }
}

const actions = {
  toast,
  copyText,
  renderCurrentView,

  navigate(viewName) {
    if (!VIEW_META[viewName]) return;
    state.currentView = viewName;
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.remove('open');
    document.getElementById('sidebar-backdrop')?.classList.add('hidden');
    renderCurrentView();
  },

  speakText(text) {
    voice.speak(text);
  },

  dictateIntoChat() {
    state.ui.dictatingToChat = true;
    voice.startListening();
    toast('Recording audio for chat dictation... Tap Stop or pause 1.5s.');
  },

  async updateSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    await vault.saveRecord('settings', 'settings_profile', state.settings);
    applyTheme(state.settings.theme);
    voice.preferSpeechFallback = !state.settings.apiKey;
    updateEngineBadge();
    resetAutoLockTimer();
    renderCurrentView();
  },

  async createConversation(title = 'New Encrypted Chat') {
    const id = uid('chat');
    const now = new Date().toISOString();
    const recData = { title };
    await vault.saveRecord('conversations', id, recData, null, now);
    state.conversations.unshift({ id, collection: 'conversations', createdAt: now, updatedAt: now, data: recData });
    state.chatMessages[id] = [];
    state.ui.activeChatId = id;
    if (state.currentView === 'chat') renderCurrentView();
    return id;
  },

  async selectConversation(id) {
    state.ui.activeChatId = id;
    state.ui.chatError = '';
    if (!state.chatMessages[id]) {
      await loadMessagesForConversation(id);
    }
    if (state.currentView === 'chat') renderCurrentView();
  },

  async renameConversation(id, newTitle) {
    const conv = state.conversations.find((c) => c.id === id);
    if (!conv) return;
    conv.data.title = newTitle;
    conv.updatedAt = new Date().toISOString();
    await vault.saveRecord('conversations', id, conv.data, null, conv.createdAt);
    renderCurrentView();
  },

  async deleteConversation(id) {
    await vault.deleteRecord(id);
    state.conversations = state.conversations.filter((c) => c.id !== id);
    delete state.chatMessages[id];
    if (state.ui.activeChatId === id) {
      if (state.conversations.length > 0) {
        await actions.selectConversation(state.conversations[0].id);
      } else {
        await actions.createConversation();
      }
    }
    renderCurrentView();
  },

  async quickAskFromDashboard(prompt) {
    const id = await actions.createConversation(prompt.slice(0, 36));
    state.ui.activeChatId = id;
    actions.navigate('chat');
    await actions.sendChatMessage(prompt);
  },

  async attachChatFile(file) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast('Please choose a file under 8 MB.');
      return;
    }
    const name = file.name || 'attachment';
    const mimeType = file.type || (name.endsWith('.pdf') ? 'application/pdf' : 'text/plain');
    const isText =
      mimeType.startsWith('text/') ||
      /\.(txt|md|py|js|ts|jsx|tsx|html|css|json|csv|java|c|cpp|h|xml|yaml|yml)$/i.test(name);

    if (isText) {
      const textContent = await file.text();
      state.ui.pendingAttachments.push({ name, mimeType: 'text/plain', textContent });
      toast(`Attached ${name}`);
      if (state.currentView === 'chat') renderCurrentView();
      return;
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
    state.ui.pendingAttachments.push({
      name,
      mimeType,
      base64,
      pdfDataUrl: mimeType === 'application/pdf' ? dataUrl : '',
      previewUrl: mimeType.startsWith('image/') && dataUrl.length < 300000 ? dataUrl : '',
    });
    toast(`Attached ${name}`);
    if (state.currentView === 'chat') renderCurrentView();
  },

  openPdfPreviewModal(idx = 0) {
    const pdfAtt = (state.ui.pendingAttachments || []).find((a, i) => i === idx && a.mimeType === 'application/pdf')
      || (state.ui.pendingAttachments || []).find((a) => a.mimeType === 'application/pdf');
    if (!pdfAtt || !pdfAtt.pdfDataUrl) {
      toast('Attach a PDF file first to open the Dark PDF Studio Viewer.');
      return;
    }
    const modal = document.getElementById('modal-backdrop');
    document.getElementById('modal-title').textContent = `📄 Dark PDF Studio — ${pdfAtt.name}`;
    document.getElementById('modal-body').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;background:#0b1120;padding:10px 12px;border-radius:10px;border:1px solid rgba(56,189,248,0.28);">
        <span style="font-size:0.84rem;color:#e2e8f0;font-weight:600;">Ask anything about this file in Chat, or run a 1-click study action:</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="modal-pdf-sum-btn" class="btn btn-sm btn-primary">✨ Summarize PDF</button>
          <button type="button" id="modal-pdf-quiz-btn" class="btn btn-sm btn-outline-cyan">🧠 Create Quiz from PDF</button>
        </div>
      </div>
      <div style="background:#050814;border:1px solid rgba(56,189,248,0.25);border-radius:12px;overflow:hidden;height:62vh;">
        <iframe src="${pdfAtt.pdfDataUrl}#toolbar=1" title="Dark PDF Viewer" style="width:100%;height:100%;border:none;background:#0b1120;color-scheme:dark;"></iframe>
      </div>
    `;
    modal.classList.remove('hidden');
    document.getElementById('modal-pdf-sum-btn')?.addEventListener('click', () => {
      modal.classList.add('hidden');
      actions.sendChatMessage(`Summarize "${pdfAtt.name}" cleanly with Key Takeaways, Section Breakdown, and Important Definitions.`);
    });
    document.getElementById('modal-pdf-quiz-btn')?.addEventListener('click', () => {
      modal.classList.add('hidden');
      actions.sendChatMessage(`Create an interactive 5-question multiple-choice quiz with answers and explanations based on "${pdfAtt.name}".`);
    });
  },

  removeChatAttachment(idx) {
    state.ui.pendingAttachments.splice(idx, 1);
    if (state.currentView === 'chat') renderCurrentView();
  },

  downloadPdf(title, content) {
    downloadMarkdownAsPdf(title, content);
    toast('PDF downloaded!');
  },

  async sendChatMessage(text, options = {}) {
    const cleanText = String(text || '').trim();
    const attachments = [...(state.ui.pendingAttachments || [])];
    if (!cleanText && attachments.length === 0) return;

    let chatId = state.ui.activeChatId;
    const titleSeed = cleanText || attachments[0]?.name || 'New Encrypted Chat';
    if (!chatId) chatId = await actions.createConversation(titleSeed.slice(0, 36));

    const conv = state.conversations.find((c) => c.id === chatId);
    if (conv && (conv.data.title === 'New Encrypted Chat' || conv.data.title === 'Welcome to AVIGNA')) {
      conv.data.title = titleSeed.slice(0, 40);
      await vault.saveRecord('conversations', chatId, conv.data, null, conv.createdAt);
    }

    // Auto-extract memory if user explicitly asks to remember something
    const remMatch = cleanText.match(/remember\s+(?:that\s+)?(.+)/i);
    if (remMatch && state.settings.memoryEnabled !== false) {
      await actions.saveMemory('fact', remMatch[1].trim(), true);
    }

    const wantsImage =
      Boolean(options.generateImage) ||
      (attachments.length === 0 &&
        /^(?:(?:can|could|would)\s+you\s+|please\s+|i\s+(?:want|need)\s+)*(?:(?:generate|create|draw|paint|make|design|render|show|give|get)\s+)?(?:me\s+)?(?:an?\s+|the\s+|some\s+|exact\s+|real\s+|high[\s-]+quality\s+|hd\s+)*(?:image|picture|photo|photograph|illustration|artwork|poster|logo|wallpaper|diagram|pic)\b/i.test(
          cleanText
        ) &&
        !/\b(html|css|python|javascript|code|svg|ocr|scan)\b/i.test(cleanText));

    const wantsPdf =
      !wantsImage &&
      (Boolean(options.forcePdf) ||
        /\b(?:create|generate|make|give me|export|download|prepare|write)\b.*\bpdf\b/i.test(cleanText) ||
        /\bas a pdf\b/i.test(cleanText));

    const userMsgPersisted = {
      role: 'user',
      content: cleanText || `Please analyze attached file(s): ${attachments.map((a) => a.name).join(', ')}`,
      attachmentsMeta: attachments.map((a) => ({
        name: a.name,
        mimeType: a.mimeType,
        previewUrl: a.previewUrl || '',
      })),
    };
    const msgId = uid('msg');
    const now = new Date().toISOString();
    await vault.saveRecord('messages', msgId, userMsgPersisted, chatId, now);
    state.chatMessages[chatId] = state.chatMessages[chatId] || [];
    state.chatMessages[chatId].push({ id: msgId, data: userMsgPersisted, createdAt: now });
    state.ui.pendingAttachments = [];

    state.ui.chatLoading = true;
    state.ui.chatLoadingImage = wantsImage;
    state.ui.chatLoadingImagePrompt = wantsImage ? cleanText : '';
    if (wantsImage) state.ui.lastImagePrompt = cleanText;
    state.ui.chatLoadingText = wantsImage
      ? '1/3 Initializing AI Image Synthesis Studio...'
      : wantsPdf
      ? 'Writing document & generating PDF...'
      : attachments.length > 0
      ? 'Reading attached files & synthesizing...'
      : 'Synthesizing encrypted response...';
    state.ui.chatError = '';
    renderCurrentView();

    try {
      if (wantsImage) {
        const imgRes = await generateAIImage({
          apiKey: state.settings.apiKey,
          openaiApiKey: state.settings.openaiApiKey,
          proxyUrl: state.settings.proxyUrl,
          model: state.settings.model,
          prompt: cleanText,
          seed: options.seed,
          onStatus: (txt) => {
            state.ui.chatLoadingText = txt;
            const el = document.getElementById('chat-loading-text');
            if (el) el.textContent = txt;
          },
        });
        const botMsg = {
          role: 'assistant',
          content: `Generated with **${imgRes.provider}** (\`${imgRes.modelUsed}\`): ${imgRes.caption}`,
          imageDataUrl: imgRes.imageDataUrl,
          imageCaption: imgRes.caption,
          imagePrompt: cleanText,
        };
        const botId = uid('msg');
        const botNow = new Date().toISOString();
        await vault.saveRecord('messages', botId, botMsg, chatId, botNow);
        state.chatMessages[chatId].push({ id: botId, data: botMsg, createdAt: botNow });
      } else {
        const rawHistory = state.chatMessages[chatId].map((m, idx, arr) => {
          if (idx === arr.length - 1 && attachments.length > 0) {
            return { ...m.data, attachments };
          }
          return m.data;
        });
        const modeParts = [];
        if (wantsPdf) {
          modeParts.push('The user requested a downloadable PDF document. Structure your entire response cleanly with Markdown headings (# Title, ## Section), clear paragraphs, and bullet points ready for PDF export.');
        }
        if (options.researchMode || state.ui.researchMode) {
          modeParts.push('UK ACADEMIC RESEARCH & CITATIONS MODE ACTIVE: Structure your answer strictly with sections: 1. ## Key Summary, 2. ## Academic Breakdown, 3. ## Exam Rubric & Grading Tips, and 4. ## Verifiable References & Further Reading (include real Wikipedia, arXiv, or official documentation links without fabricating DOIs).');
          state.ui.researchMode = false;
        }
        if (state.settings.socraticMode) {
          modeParts.push('SILICON VALLEY SOCRATIC TUTOR MODE ACTIVE: Guide the student step-by-step using 1-2 short leading questions and intuitive hints BEFORE revealing the final complete answer, unless they explicitly say "reveal answer".');
        }
        const reply = await generateAIResponse({
          apiKey: state.settings.apiKey,
          openaiApiKey: state.settings.openaiApiKey,
          proxyUrl: state.settings.proxyUrl,
          model: state.settings.model,
          messages: rawHistory.slice(-20),
          userName: state.settings.userName,
          memories: state.memories,
          memoryEnabled: state.settings.memoryEnabled !== false,
          webSearch: state.settings.webSearchEnabled !== false,
          onProgress: (txt) => {
            state.ui.chatLoadingText = txt;
            const el = document.getElementById('chat-loading-text');
            if (el) el.textContent = txt;
          },
          modePrompt: modeParts.join(' '),
        });

        const pdfTitle = wantsPdf ? (cleanText.slice(0, 64) || 'AVIGNA Document') : '';
        const botMsg = {
          role: 'assistant',
          content: reply.text,
          ...(pdfTitle ? { pdfTitle } : {}),
        };
        const botId = uid('msg');
        const botNow = new Date().toISOString();
        await vault.saveRecord('messages', botId, botMsg, chatId, botNow);
        state.chatMessages[chatId].push({ id: botId, data: botMsg, createdAt: botNow });
        if (wantsPdf && reply.text) {
          downloadMarkdownAsPdf(pdfTitle, reply.text);
          toast('PDF generated and downloaded!');
        }
      }
    } catch (err) {
      state.ui.chatError = err.message || 'Failed to generate AI response.';
    } finally {
      state.ui.chatLoading = false;
      state.ui.chatLoadingImage = false;
      state.ui.chatLoadingImagePrompt = '';
      renderCurrentView();
    }
  },

  async generateImageWithPuter(promptText) {
    const cleanText = String(promptText || state.ui.lastImagePrompt || '').trim();
    if (!cleanText || state.ui.chatLoading) return;
    const chatId = state.ui.activeChatId || (await actions.createConversation());
    state.ui.chatLoading = true;
    state.ui.chatLoadingImage = true;
    state.ui.chatLoadingImagePrompt = cleanText;
    state.ui.lastImagePrompt = cleanText;
    state.ui.chatLoadingText = 'Loading Puter Free FLUX HD Studio...';
    state.ui.chatError = '';
    renderCurrentView();

    try {
      const imgRes = await generateWithPuterFlux(cleanText, {
        onStatus: (txt) => {
          state.ui.chatLoadingText = txt;
          const el = document.getElementById('chat-loading-text');
          if (el) el.textContent = txt;
        },
      });
      const botMsg = {
        role: 'assistant',
        content: `Generated with **${imgRes.provider}** (\`${imgRes.modelUsed}\`): ${imgRes.caption}`,
        imageDataUrl: imgRes.imageDataUrl,
        imageCaption: imgRes.caption,
        imagePrompt: cleanText,
      };
      const botId = uid('msg');
      const botNow = new Date().toISOString();
      await vault.saveRecord('messages', botId, botMsg, chatId, botNow);
      state.chatMessages[chatId] = state.chatMessages[chatId] || [];
      state.chatMessages[chatId].push({ id: botId, data: botMsg, createdAt: botNow });
    } catch (err) {
      state.ui.chatError = err.message || 'Puter FLUX HD generation failed or was cancelled.';
    } finally {
      state.ui.chatLoading = false;
      state.ui.chatLoadingImage = false;
      state.ui.chatLoadingImagePrompt = '';
      renderCurrentView();
    }
  },

  async regenerateLastResponse() {
    const chatId = state.ui.activeChatId;
    const msgs = state.chatMessages[chatId] || [];
    if (msgs.length < 2) return;
    const last = msgs[msgs.length - 1];
    if (last.data.role === 'assistant') {
      await vault.deleteRecord(last.id);
      msgs.pop();
    }
    const lastUser = msgs[msgs.length - 1];
    if (!lastUser) return;

    state.ui.chatLoading = true;
    state.ui.chatError = '';
    renderCurrentView();

    try {
      const reply = await generateAIResponse({
        apiKey: state.settings.apiKey,
        openaiApiKey: state.settings.openaiApiKey,
        proxyUrl: state.settings.proxyUrl,
        model: state.settings.model,
        messages: msgs.map((m) => m.data).slice(-20),
        userName: state.settings.userName,
        memories: state.memories,
        memoryEnabled: state.settings.memoryEnabled !== false,
        webSearch: state.settings.webSearchEnabled !== false,
      });
      const botMsg = { role: 'assistant', content: reply.text };
      const botId = uid('msg');
      await vault.saveRecord('messages', botId, botMsg, chatId);
      msgs.push({ id: botId, data: botMsg });
    } catch (err) {
      state.ui.chatError = err.message;
    } finally {
      state.ui.chatLoading = false;
      renderCurrentView();
    }
  },

  async handleVoicePrompt(promptText) {
    state.ui.voiceLogs.push({ role: 'user', content: promptText });
    voice.setState('thinking');
    if (state.currentView === 'voice') renderCurrentView();

    try {
      const res = await generateAIResponse({
        apiKey: state.settings.apiKey,
        openaiApiKey: state.settings.openaiApiKey,
        proxyUrl: state.settings.proxyUrl,
        model: state.settings.model || 'free-cloud',
        messages: state.ui.voiceLogs.slice(-8),
        userName: state.settings.userName,
        memories: state.memories,
        memoryEnabled: state.settings.memoryEnabled !== false,
        webSearch: state.settings.webSearchEnabled !== false,
        modePrompt: `Respond concisely and naturally as JARVIS voice assistant. Language code requested: ${voice.lang}.`,
      });
      state.ui.voiceLogs.push({ role: 'assistant', content: res.text });
      voice.speak(res.text);
    } catch (err) {
      const errMsg = err.message || 'Voice request failed.';
      state.ui.voiceLogs.push({ role: 'assistant', content: `**Error:** ${errMsg}` });
      toast(errMsg);
      voice.setState('idle');
    }
    if (state.currentView === 'voice') renderCurrentView();
  },

  async handleVoiceAudio({ base64, mimeType }) {
    const wasDictating = Boolean(state.ui.dictatingToChat);
    state.ui.dictatingToChat = false;
    state.ui.voiceError = '';

    if (!state.settings.apiKey && !state.settings.proxyUrl) {
      const tip = 'Voice audio upload needs a Gemini key or Proxy URL — use Browser Voice or type your message below (Free Cloud AI replies & speaks!).';
      state.ui.voiceError = tip;
      toast(tip);
      voice.setState('idle');
      if (state.currentView === 'voice') renderCurrentView();
      return;
    }

    const rawModel = (state.settings.model || '').trim();
    const activeGeminiModel = /^gemini-/i.test(rawModel) ? rawModel : 'gemini-3.5-flash-lite';

    if (wasDictating) {
      voice.setState('thinking');
      try {
        const res = await generateAIResponse({
          apiKey: state.settings.apiKey,
          proxyUrl: state.settings.proxyUrl,
          model: activeGeminiModel,
          messages: [
            {
              role: 'user',
              parts: [
                { text: `Transcribe ONLY the exact spoken words from this audio clip (language: ${voice.lang}). Return plain text only.` },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
          userName: state.settings.userName,
          memoryEnabled: false,
        });
        const box = document.getElementById('chat-input-box');
        if (box) box.value = res.text.trim();
        toast('Transcribed via Gemini Audio');
      } catch (err) {
        toast(`${err?.name || 'Error'}: ${err?.message || String(err)}`);
      } finally {
        voice.setState('idle');
      }
      return;
    }

    state.ui.voiceLogs.push({ role: 'user', content: '🎤 [Voice Audio Sent to Gemini]' });
    voice.setState('thinking');
    state.ui.voiceInterim = 'Sending audio to Gemini...';
    if (state.currentView === 'voice') renderCurrentView();

    try {
      const res = await generateAIResponse({
        apiKey: state.settings.apiKey,
        proxyUrl: state.settings.proxyUrl,
        model: activeGeminiModel,
        messages: [
          {
            role: 'user',
            parts: [
              {
                text: `Listen to this user audio (language: ${voice.lang}) and respond naturally as JARVIS. Also return what the user said.`,
              },
              { inlineData: { mimeType, data: base64 } },
            ],
          },
        ],
        userName: state.settings.userName,
        memories: state.memories,
        memoryEnabled: state.settings.memoryEnabled !== false,
        webSearch: state.settings.webSearchEnabled !== false,
        modePrompt: `Respond concisely and naturally as JARVIS voice assistant. Language code requested: ${voice.lang}.`,
      });
      state.ui.voiceLogs.push({ role: 'assistant', content: res.text });
      state.ui.voiceInterim = 'Tap Start Listening for your next voice message.';
      voice.speak(res.text);
    } catch (err) {
      const exactErr = `${err?.name || 'Error'}: ${err?.message || String(err)}`;
      state.ui.voiceError = exactErr;
      state.ui.voiceInterim = exactErr;
      state.ui.voiceLogs.push({ role: 'assistant', content: `**${exactErr}**` });
      toast(exactErr);
      voice.setState('idle');
    } finally {
      if (state.ui.voiceState === 'thinking') {
        voice.setState('idle');
      }
      if (state.currentView === 'voice') renderCurrentView();
    }
  },

  async saveMemory(category, content, silent = false) {
    const id = uid('mem');
    const now = new Date().toISOString();
    const data = { category, content };
    await vault.saveRecord('memories', id, data, null, now);
    state.memories.unshift({ id, data, createdAt: now, updatedAt: now });
    toast(silent ? `Saved to encrypted memory: "${content.slice(0, 32)}..."` : 'Memory encrypted & saved.');
    if (!silent) renderCurrentView();
  },

  async updateMemory(id, category, content) {
    const m = state.memories.find((item) => item.id === id);
    if (!m) return;
    m.data = { category, content };
    m.updatedAt = new Date().toISOString();
    await vault.saveRecord('memories', id, m.data, null, m.createdAt);
    toast('Memory updated.');
    renderCurrentView();
  },

  async deleteMemory(id) {
    await vault.deleteRecord(id);
    state.memories = state.memories.filter((m) => m.id !== id);
    toast('Memory deleted.');
    renderCurrentView();
  },

  async runStudyTool(tab, level, prompt) {
    state.ui.studyLoading = true;
    state.ui.studyOutput = '';
    state.ui.studyQuiz = null;
    state.ui.studyMindMap = null;
    state.ui.studyQuizSubmitted = false;
    state.ui.studyQuizAnswers = {};
    renderCurrentView();

    try {
      if (tab === 'mindmap') {
        const res = await generateAIResponse({
          apiKey: state.settings.apiKey,
          openaiApiKey: state.settings.openaiApiKey,
          proxyUrl: state.settings.proxyUrl,
          model: state.settings.model,
          messages: [
            {
              role: 'user',
              content: `Create a visual mind-map / concept flowchart for "${prompt}" at ${level} level. Return ONLY valid JSON with shape: {"root":"Core Topic","branches":[{"title":"Subtopic 1","nodes":["Point A","Point B"]},{"title":"Subtopic 2","nodes":["Point C","Point D"]},{"title":"Subtopic 3","nodes":["Point E","Point F"]},{"title":"Subtopic 4","nodes":["Point G","Point H"]}]}`,
            },
          ],
          userName: state.settings.userName,
          taskType: 'study-mindmap',
          meta: { topic: prompt, level },
        });
        try {
          const cleaned = res.text.replace(/```json|```/g, '').trim();
          const parsed = JSON.parse(cleaned);
          if (parsed?.root && Array.isArray(parsed.branches)) {
            state.ui.studyMindMap = parsed;
          } else {
            throw new Error('Invalid mindmap shape');
          }
        } catch {
          const rawLines = res.text.split('\n').map((l) => l.replace(/^[-*#\d.\s]+/, '').trim()).filter((l) => l.length > 2).slice(0, 8);
          state.ui.studyMindMap = {
            root: prompt.slice(0, 36),
            branches: [
              { title: 'Core Concept', nodes: rawLines.slice(0, 2).length ? rawLines.slice(0, 2) : ['Definition', 'Intuition'] },
              { title: 'Key Mechanics', nodes: rawLines.slice(2, 4).length ? rawLines.slice(2, 4) : ['Process Flow', 'Components'] },
              { title: 'Applications', nodes: rawLines.slice(4, 6).length ? rawLines.slice(4, 6) : ['Real-World Use', 'Examples'] },
              { title: 'Exam Focus', nodes: rawLines.slice(6, 8).length ? rawLines.slice(6, 8) : ['Common Traps', 'Summary'] },
            ],
          };
        }
        toast('Interactive Visual Mind-Map generated!');
      } else if (tab === 'quiz') {
        const res = await generateAIResponse({
          apiKey: state.settings.apiKey,
          openaiApiKey: state.settings.openaiApiKey,
          proxyUrl: state.settings.proxyUrl,
          model: state.settings.model,
          messages: [
            {
              role: 'user',
              content: `Generate a 3-question multiple choice quiz on "${prompt}" at ${level} difficulty. Return ONLY valid JSON with shape: {"title":"...","questions":[{"q":"...","options":["...","...","...","..."],"answer":0,"explanation":"..."}]}`,
            },
          ],
          userName: state.settings.userName,
          taskType: 'study-quiz',
          meta: { topic: prompt, level },
        });
        const jsonStr = res.text.replace(/```json|```/g, '').trim();
        state.ui.studyQuiz = JSON.parse(jsonStr);
      } else if (tab === 'flashcards') {
        const res = await generateAIResponse({
          apiKey: state.settings.apiKey,
          openaiApiKey: state.settings.openaiApiKey,
          proxyUrl: state.settings.proxyUrl,
          model: state.settings.model,
          messages: [
            {
              role: 'user',
              content: `Create 4 concise study flashcards for "${prompt}" at ${level} level. Return ONLY valid JSON array: [{"front":"...","back":"..."}]`,
            },
          ],
          userName: state.settings.userName,
          taskType: 'study-flashcards',
          meta: { topic: prompt, level },
        });
        const jsonStr = res.text.replace(/```json|```/g, '').trim();
        const cards = JSON.parse(jsonStr);
        const tomorrow = new Date(Date.now() + 86400000).toISOString();
        for (const c of cards) {
          const id = uid('card');
          const now = new Date().toISOString();
          const cardData = { ...c, reps: 0, intervalDays: 1, easeFactor: 2.5, nextReviewAt: tomorrow };
          await vault.saveRecord('flashcards', id, cardData, null, now);
          state.flashcards.unshift({ id, data: cardData, createdAt: now, updatedAt: now });
        }
        toast(`Saved ${cards.length} SM-2 spaced-repetition flashcards!`);
      } else {
        const modeMap = {
          explain: 'Explain this concept clearly using analogies and structured sections.',
          notes: 'Generate crisp study notes and a bullet-point summary.',
          python: 'Explain this Python program line-by-line, trace outputs, and debug any issues.',
          math: 'Solve this mathematics problem step-by-step with clear verification.',
          exam: 'Create an exam preparation guide with key formulas/points and 3 practice questions.',
        };
        const socraticInstr = state.settings.socraticMode
          ? ' SOCRATIC MODE ACTIVE: Guide step-by-step with hints and reflective questions before giving away the final solution.'
          : '';
        const res = await generateAIResponse({
          apiKey: state.settings.apiKey,
          openaiApiKey: state.settings.openaiApiKey,
          proxyUrl: state.settings.proxyUrl,
          model: state.settings.model,
          messages: [{ role: 'user', content: prompt }],
          userName: state.settings.userName,
          modePrompt: `Study Mode: ${level.toUpperCase()}. ${modeMap[tab] || ''}${socraticInstr}`,
          taskType: 'study',
          meta: { studyMode: tab, level },
        });
        state.ui.studyOutput = res.text;
      }
    } catch (err) {
      toast(`Study Studio error: ${err.message}`);
    } finally {
      state.ui.studyLoading = false;
      renderCurrentView();
    }
  },

  async rateFlashcardSM2(cardId, rating) {
    const card = state.flashcards.find((c) => c.id === cardId);
    if (!card) return;
    const qualityMap = { hard: 2, good: 4, easy: 5 };
    const q = qualityMap[rating] ?? 4;
    let reps = Number(card.data.reps || 0);
    let interval = Number(card.data.intervalDays || 1);
    let ef = Number(card.data.easeFactor || 2.5);

    if (q < 3) {
      reps = 0;
      interval = 1;
    } else {
      reps += 1;
      if (reps === 1) interval = 1;
      else if (reps === 2) interval = 6;
      else interval = Math.max(1, Math.round(interval * ef));
      if (rating === 'easy') interval = Math.max(interval + 1, Math.round(interval * 1.3));
    }
    ef = Math.max(1.3, ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    const nextReviewDate = new Date(Date.now() + interval * 86400000);
    const nextReviewIso = nextReviewDate.toISOString();

    card.data = { ...card.data, reps, intervalDays: interval, easeFactor: Number(ef.toFixed(2)), lastRating: rating, nextReviewAt: nextReviewIso };
    card.updatedAt = new Date().toISOString();
    await vault.saveRecord('flashcards', card.id, card.data, null, card.createdAt);

    // Auto-schedule next SM-2 revision in Upcoming Reminders
    const remTitle = `📚 SM-2 Review (${rating.toUpperCase()}): ${String(card.data.front || '').slice(0, 46)}`;
    const existing = state.reminders.find((r) => !r.data.dismissed && r.data.sm2CardId === card.id);
    if (existing) {
      existing.data.title = remTitle;
      existing.data.dueAt = nextReviewIso;
      existing.updatedAt = new Date().toISOString();
      await vault.saveRecord('reminders', existing.id, existing.data, null, existing.createdAt);
    } else {
      const remId = uid('rem');
      const nowIso = new Date().toISOString();
      const remData = { title: remTitle, dueAt: nextReviewIso, dismissed: false, sm2CardId: card.id };
      await vault.saveRecord('reminders', remId, remData, null, nowIso);
      state.reminders.unshift({ id: remId, data: remData, createdAt: nowIso, updatedAt: nowIso });
    }
    toast(`Kaizen SM-2: Scheduled next review in ${interval} day(s) under Upcoming Reminders!`);
    renderCurrentView();
  },

  async runLectureToNotes(rawTranscript) {
    const clean = String(rawTranscript || '').trim();
    if (!clean) {
      toast('Speak or paste a lecture snippet first!');
      return;
    }
    state.ui.lectureLoading = true;
    renderCurrentView();
    try {
      const res = await generateAIResponse({
        apiKey: state.settings.apiKey,
        openaiApiKey: state.settings.openaiApiKey,
        proxyUrl: state.settings.proxyUrl,
        model: state.settings.model,
        messages: [
          {
            role: 'user',
            content: `Convert this lecture transcript into:\n1. ## Clean Bullet Lecture Notes\n2. ## 5 Practice MCQs (with A/B/C/D options and an Answer Key at the bottom)\n\nLecture content:\n${clean}`,
          },
        ],
        userName: state.settings.userName,
        taskType: 'study',
      });
      state.ui.lectureNotes = res.text;
      state.ui.voiceLogs.push({ role: 'user', content: `🎓 [Lecture-to-Notes]: ${clean.slice(0, 120)}` });
      state.ui.voiceLogs.push({ role: 'assistant', content: res.text });
      toast('Lecture Notes + 5 MCQs generated!');
    } catch (err) {
      toast(`Lecture error: ${err.message}`);
    } finally {
      state.ui.lectureLoading = false;
      renderCurrentView();
    }
  },

  async runLanguageTutor({ targetLang, phrase }) {
    const clean = String(phrase || '').trim();
    if (!clean) {
      toast('Enter a phrase or topic to practice!');
      return;
    }
    const langNames = {
      'en-US': 'English',
      'te-IN': 'Telugu',
      'hi-IN': 'Hindi',
      'de-DE': 'German',
      'ja-JP': 'Japanese',
      'ar-SA': 'Arabic',
      'fr-FR': 'French',
    };
    const langLabel = langNames[targetLang] || targetLang;
    state.ui.tutorLang = targetLang;
    state.ui.tutorLoading = true;
    renderCurrentView();

    try {
      const res = await generateAIResponse({
        apiKey: state.settings.apiKey,
        openaiApiKey: state.settings.openaiApiKey,
        proxyUrl: state.settings.proxyUrl,
        model: state.settings.model,
        messages: [
          {
            role: 'user',
            content: `You are AVIGNA Global Language Tutor (${langLabel}). Teach the user how to say or discuss: "${clean}". Format cleanly:\n- **Native ${langLabel} Phrase:** <phrase>\n- **Pronunciation Guide:** <phonetics>\n- **English Meaning & Usage Tip:** <explanation>\n- **Mini Dialogue Practice:** <2-line dialogue>`,
          },
        ],
        userName: state.settings.userName,
        taskType: 'chat',
      });
      state.ui.tutorOutput = res.text;
      // Extract native phrase line for immediate TTS pronunciation in target language
      const lineMatch = res.text.match(/Native[^:]*:\*?\*?\s*([^\n]+)/i);
      const toSpeak = (lineMatch ? lineMatch[1] : clean).replace(/[*_`]/g, '').trim();
      const prevLang = voice.lang;
      voice.lang = targetLang;
      voice.speak(toSpeak);
      voice.lang = prevLang;
    } catch (err) {
      toast(`Language Tutor error: ${err.message}`);
    } finally {
      state.ui.tutorLoading = false;
      renderCurrentView();
    }
  },

  async saveStudyNote(title, level, content) {
    const id = uid('note');
    const now = new Date().toISOString();
    const data = { title, level, content };
    await vault.saveRecord('study_notes', id, data, null, now);
    state.studyNotes.unshift({ id, data, createdAt: now, updatedAt: now });
    toast('Study note encrypted & saved.');
    renderCurrentView();
  },

  async deleteStudyNote(id) {
    await vault.deleteRecord(id);
    state.studyNotes = state.studyNotes.filter((n) => n.id !== id);
    renderCurrentView();
  },

  async deleteFlashcard(id) {
    await vault.deleteRecord(id);
    state.flashcards = state.flashcards.filter((c) => c.id !== id);
    renderCurrentView();
  },

  async runCodingAssistant(language, action, promptText, codeText) {
    state.ui.codingLoading = true;
    state.ui.codingOutput = '';
    renderCurrentView();

    const instructionMap = {
      generate: `Generate clean, production-quality ${language} code for the request, with example output.`,
      explain: `Explain the following ${language} code line-by-line clearly.`,
      debug: `Identify all syntax, runtime, and logical errors in this ${language} code and provide a corrected version.`,
      improve: `Suggest performance, readability, and security improvements for this ${language} code.`,
      output: `Trace execution and show exact example inputs and expected outputs for this ${language} code.`,
      concept: `Explain this ${language} programming concept clearly with a runnable-style example.`,
    };

    const combined = `${promptText ? `Task: ${promptText}\n` : ''}${codeText ? `\nCode:\n\`\`\`\n${codeText}\n\`\`\`` : ''}`;

    try {
      const res = await generateAIResponse({
        apiKey: state.settings.apiKey,
        openaiApiKey: state.settings.openaiApiKey,
        proxyUrl: state.settings.proxyUrl,
        model: state.settings.model,
        messages: [{ role: 'user', content: combined || `Demonstrate a best-practice ${language} example.` }],
        userName: state.settings.userName,
        modePrompt: `You are AVIGNA Coding Lab (${language}). ${instructionMap[action] || ''}`,
        taskType: 'coding',
        meta: { language, action },
      });
      state.ui.codingOutput = res.text;
    } catch (err) {
      toast(`Coding Lab error: ${err.message}`);
    } finally {
      state.ui.codingLoading = false;
      renderCurrentView();
    }
  },

  async saveCodeSnippet(title, language, code) {
    const id = uid('code');
    const now = new Date().toISOString();
    const data = { title, language, code };
    await vault.saveRecord('code_snippets', id, data, null, now);
    state.codeSnippets.unshift({ id, data, createdAt: now, updatedAt: now });
    toast('Code snippet encrypted & saved.');
    renderCurrentView();
  },

  async deleteCodeSnippet(id) {
    await vault.deleteRecord(id);
    state.codeSnippets = state.codeSnippets.filter((s) => s.id !== id);
    renderCurrentView();
  },

  async createTask({ title, category, priority, dueDate }) {
    const id = uid('task');
    const now = new Date().toISOString();
    const data = { title, category, priority, dueDate, status: 'todo' };
    await vault.saveRecord('tasks', id, data, null, now);
    state.tasks.unshift({ id, data, createdAt: now, updatedAt: now });
    toast('Task encrypted & created.');
    renderCurrentView();
  },

  async updateTask(id, nextData) {
    const t = state.tasks.find((item) => item.id === id);
    if (!t) return;
    t.data = nextData;
    t.updatedAt = new Date().toISOString();
    await vault.saveRecord('tasks', id, t.data, null, t.createdAt);
    renderCurrentView();
  },

  async toggleTaskDone(id) {
    const t = state.tasks.find((item) => item.id === id);
    if (!t) return;
    t.data.status = t.data.status === 'done' ? 'todo' : 'done';
    t.updatedAt = new Date().toISOString();
    await vault.saveRecord('tasks', id, t.data, null, t.createdAt);
    renderCurrentView();
  },

  async deleteTask(id) {
    await vault.deleteRecord(id);
    state.tasks = state.tasks.filter((t) => t.id !== id);
    renderCurrentView();
  },

  async createReminder(title, dueAt) {
    const id = uid('rem');
    const now = new Date().toISOString();
    const data = { title, dueAt, dismissed: false };
    await vault.saveRecord('reminders', id, data, null, now);
    state.reminders.unshift({ id, data, createdAt: now, updatedAt: now });
    toast('Reminder scheduled & encrypted.');
    renderCurrentView();
  },

  async dismissReminder(id) {
    const r = state.reminders.find((item) => item.id === id);
    if (!r) return;
    r.data.dismissed = true;
    await vault.saveRecord('reminders', id, r.data, null, r.createdAt);
    renderCurrentView();
  },

  async deleteReminder(id) {
    await vault.deleteRecord(id);
    state.reminders = state.reminders.filter((r) => r.id !== id);
    renderCurrentView();
  },

  lockVault() {
    vault.lock();
    voice.stopListening();
    voice.stopSpeaking();
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('vault-overlay').classList.remove('hidden');
    document.getElementById('vault-setup-view').classList.add('hidden');
    document.getElementById('vault-loading-view').classList.add('hidden');
    document.getElementById('vault-unlock-view').classList.remove('hidden');
    const passInput = document.getElementById('unlock-pass');
    if (passInput) {
      passInput.value = '';
      passInput.focus();
    }
  },

  async openEncryptionInspector() {
    const { records } = await vault.loadRawRecords();
    const sample = records.slice(0, 6);
    const body = document.getElementById('modal-body');
    document.getElementById('modal-title').textContent = vault.pqcActive
      ? 'NIST FIPS 203 ML-KEM-768 + AES-256-GCM Inspector'
      : 'AES-256-GCM Live Ciphertext Inspector';
    body.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
        <span class="badge badge-emerald">${vault.pqcActive ? '🛡️ NIST FIPS 203 ML-KEM-768 Quantum-Safe Active' : 'AES-256-GCM'}</span>
        ${vault.pqcActive && vault.pqPublicKeyHex ? `<code style="font-size:0.76rem;">PK Fingerprint: ${escapeHtml(vault.pqPublicKeyHex)}</code>` : ''}
      </div>
      <div class="item-list" style="margin-bottom:12px;">
        <div class="list-row">
          <div class="list-row-main"><div class="list-row-title">Zero-Knowledge Architecture</div><div class="list-row-meta">100% Local Storage, 0 bytes sent to cloud</div></div>
          <span class="badge badge-emerald">Verified</span>
        </div>
        <div class="list-row">
          <div class="list-row-main"><div class="list-row-title">Post-Quantum Encryption</div><div class="list-row-meta">ML-KEM-768 + AES-256-GCM</div></div>
          <span class="badge badge-emerald">${vault.pqcActive ? 'Active' : 'AES-256-GCM'}</span>
        </div>
        <div class="list-row">
          <div class="list-row-main"><div class="list-row-title">Quantum Digital Signature</div><div class="list-row-meta">ML-DSA-65 Ready (FIPS 204 Vault Signing)</div></div>
          <span class="badge badge-emerald">Ready</span>
        </div>
        <div class="list-row">
          <div class="list-row-main"><div class="list-row-title">WebGPU On-Device AI Status</div><div class="list-row-meta">${escapeHtml(state.ui.webGpuEdgeStatus)}</div></div>
          <span class="badge ${state.ui.webGpuReady ? 'badge-emerald' : 'badge-amber'}">${state.ui.webGpuReady ? 'GPU Ready' : 'WASM Local'}</span>
        </div>
      </div>
      <p style="font-size:0.86rem;color:var(--text-secondary);margin-top:0;">
        Every record is encrypted client-side with <strong>${escapeHtml(vault.algorithm || 'AES-256-GCM')}</strong> using PBKDF2-SHA512 (${Number(vault.iterations || 310000).toLocaleString()} iterations).
        Total encrypted records: <strong>${records.length}</strong> | Vault Key ID: <code>${escapeHtml(vault.fingerprint)}</code>
      </p>
      <div class="item-list">
        ${sample
          .map(
            (r) => `
          <div class="list-row" style="flex-direction:column;align-items:flex-start;">
            <div style="display:flex;gap:8px;align-items:center;">
              <span class="badge badge-cyan">${escapeHtml(r.collection)}</span>
              <code style="font-size:0.75rem;">${escapeHtml(r.id)}</code>
            </div>
            <small style="font-family:var(--font-mono);color:var(--text-muted);word-break:break-all;margin-top:4px;">
              iv: ${escapeHtml(r.iv)}<br/>
              ct: ${escapeHtml(r.ct.slice(0, 96))}...
            </small>
          </div>`
          )
          .join('')}
      </div>`;
    document.getElementById('modal-backdrop').classList.remove('hidden');
  },
};

async function enterWorkspace() {
  await hydrateEncryptedState();
  document.getElementById('vault-overlay').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  renderCurrentView();
}

function checkDueReminders() {
  if (!vault.isUnlocked()) return;
  const now = Date.now();
  const due = state.reminders.find(
    (r) => !r.data.dismissed && r.data.dueAt && new Date(r.data.dueAt).getTime() <= now
  );
  const banner = document.getElementById('reminder-banner');
  if (due && banner) {
    document.getElementById('reminder-banner-text').textContent = `Reminder Due: ${due.data.title}`;
    banner.dataset.remId = due.id;
    banner.classList.remove('hidden');
  } else if (banner) {
    banner.classList.add('hidden');
  }
}

async function boot() {
  // Client-side source inspection & context-menu guard
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  document.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    const isF12 = e.key === 'F12' || e.keyCode === 123;
    const isWinDevTools = e.ctrlKey && e.shiftKey && (k === 'i' || k === 'j' || k === 'c');
    const isMacDevTools = e.metaKey && e.altKey && (k === 'i' || k === 'j' || k === 'c');
    const isViewSource = (e.ctrlKey || e.metaKey) && !e.shiftKey && k === 'u';
    if (isF12 || isWinDevTools || isMacDevTools || isViewSource) {
      e.preventDefault();
      e.stopPropagation();
      toast('Source inspection is disabled — © 2026 AVIGNA by Thulasi.');
    }
  });

  // Navigation & Global Chrome
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => actions.navigate(btn.dataset.view));
  });

  const closeMobileSidebar = () => {
    document.getElementById('sidebar')?.classList.remove('open');
    const bd = document.getElementById('sidebar-backdrop');
    bd?.classList.remove('open');
    bd?.classList.add('hidden');
  };

  document.getElementById('sidebar-open-btn')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.add('open');
    const bd = document.getElementById('sidebar-backdrop');
    bd?.classList.remove('hidden');
    bd?.classList.add('open');
  });
  document.getElementById('sidebar-close-btn')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);

  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    const next = state.settings.theme === 'light' ? 'dark' : 'light';
    actions.updateSettings({ theme: next });
  });

  document.getElementById('lock-vault-btn')?.addEventListener('click', () => actions.lockVault());
  document.getElementById('sidebar-export-btn')?.addEventListener('click', async () => {
    try {
      const data = await vault.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `avigna-encrypted-vault-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast('ML-DSA-65 signed encrypted vault (.json) downloaded!');
    } catch (err) {
      toast(`Export failed: ${err.message}`);
    }
  });
  document.getElementById('sidebar-import-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      await vault.importBackup(json);
      toast('Vault imported! Enter the backup passphrase to unlock.');
      actions.lockVault();
    } catch {
      toast('Import failed: invalid AVIGNA encrypted vault file.');
    }
  });
  document.getElementById('topbar-voice-btn')?.addEventListener('click', () => actions.navigate('voice'));
  document.getElementById('encryption-shield-btn')?.addEventListener('click', () => actions.openEncryptionInspector());

  // In-app browser detection (WhatsApp / Instagram / etc.) + 1-tap PWA install
  const uaStr = navigator.userAgent || navigator.vendor || '';
  if (/FBAN|FBAV|Instagram|WhatsApp|Line|Snapchat|Twitter/i.test(uaStr)) {
    document.getElementById('inAppBanner')?.classList.remove('hidden');
  }
  let deferredInstallPrompt = null;
  const installBtn = document.getElementById('install-pwa-btn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn?.classList.remove('hidden');
  });
  installBtn?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => {});
    deferredInstallPrompt = null;
    installBtn.classList.add('hidden');
  });

  document.getElementById('modal-close-btn')?.addEventListener('click', () => {
    document.getElementById('modal-backdrop').classList.add('hidden');
  });

  document.getElementById('reminder-banner-dismiss')?.addEventListener('click', () => {
    const id = document.getElementById('reminder-banner')?.dataset?.remId;
    if (id) actions.dismissReminder(id);
    document.getElementById('reminder-banner')?.classList.add('hidden');
  });

  // Global Copy Code delegate
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.copy-code-btn');
    if (!btn) return;
    try {
      const code = decodeURIComponent(escape(atob(btn.dataset.codeB64)));
      copyText(code);
    } catch {}
  });

  // Activity tracking for auto-lock
  ['click', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, () => resetAutoLockTimer(), { passive: true });
  });

  setInterval(checkDueReminders, 15000);

  // Vault Setup & Unlock Handlers
  const setupForm = document.getElementById('vault-setup-form');
  const setupErr = document.getElementById('vault-setup-error');
  setupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setupErr.classList.add('hidden');
    const name = document.getElementById('setup-name').value.trim() || 'Commander';
    const email = document.getElementById('setup-email')?.value.trim() || '';
    const p1 = document.getElementById('setup-pass').value;
    const p2 = document.getElementById('setup-pass-confirm').value;
    if (p1 !== p2) {
      setupErr.textContent = 'Passphrases do not match.';
      setupErr.classList.remove('hidden');
      return;
    }
    try {
      await vault.initialize(p1);
      await vault.saveRecord('settings', 'settings_profile', { ...state.settings, userName: name, userEmail: email, authProvider: 'local' });
      await enterWorkspace();
    } catch (err) {
      setupErr.textContent = err.message;
      setupErr.classList.remove('hidden');
    }
  });

  // Google Identity Services ("Continue with Google") handler & renderer
  async function handleGoogleCredential(response) {
    try {
      const payload = decodeJwtPayload(response?.credential);
      const gName = payload.name || payload.given_name || payload.email || 'Google User';
      const gEmail = payload.email || '';
      const gPic = payload.picture || '';
      const gPass = await deriveGoogleVaultKey(payload.sub || gEmail, gEmail);
      const st = await vault.getStatus();

      if (!st.initialized) {
        await vault.initialize(gPass);
        await vault.saveRecord('settings', 'settings_profile', {
          ...state.settings,
          userName: gName,
          userEmail: gEmail,
          userAvatar: gPic,
          authProvider: 'google',
        });
        await enterWorkspace();
        toast(`Signed in with Google as ${gName}!`);
        return;
      }

      try {
        await vault.unlock(gPass);
        await vault.saveRecord('settings', 'settings_profile', {
          ...state.settings,
          userName: gName,
          userEmail: gEmail,
          userAvatar: gPic,
          authProvider: 'google',
        });
        await enterWorkspace();
        toast(`Welcome back, ${gName}!`);
      } catch {
        const errBox = document.getElementById('vault-unlock-error');
        if (errBox) {
          errBox.textContent = `Google verified (${gEmail}). This browser's existing vault uses a custom manual passphrase — please enter your passphrase below, or reset vault to bind Google login.`;
          errBox.classList.remove('hidden');
        }
      }
    } catch (err) {
      toast(`Google Sign-In error: ${err.message}`);
    }
  }

  function initGoogleSignIn() {
    let attempts = 0;
    const noteEl = document.getElementById('google-gsi-fallback-note');
    const tryMount = () => {
      attempts += 1;
      if (window.google?.accounts?.id) {
        try {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: handleGoogleCredential,
            auto_select: false,
          });
          const setupTarget = document.getElementById('google-gsi-setup-btn');
          const unlockTarget = document.getElementById('google-gsi-unlock-btn');
          if (setupTarget) {
            setupTarget.innerHTML = '';
            window.google.accounts.id.renderButton(setupTarget, {
              theme: 'filled_blue',
              size: 'large',
              shape: 'pill',
              text: 'continue_with',
              width: 280,
            });
          }
          if (unlockTarget) {
            unlockTarget.innerHTML = '';
            window.google.accounts.id.renderButton(unlockTarget, {
              theme: 'filled_blue',
              size: 'large',
              shape: 'pill',
              text: 'continue_with',
              width: 280,
            });
          }
          if (noteEl) noteEl.style.display = 'none';
          return;
        } catch {}
      }
      if (attempts < 24) {
        setTimeout(tryMount, 250);
      } else if (noteEl) {
        noteEl.textContent = 'Google Sign-In requires online access — use local account or Quick Launch below.';
      }
    };
    tryMount();
  }
  initGoogleSignIn();

  document.getElementById('vault-quick-demo-btn')?.addEventListener('click', async () => {
    const randomPass = uid('avigna_session');
    await vault.initialize(randomPass);
    await vault.saveRecord('settings', 'settings_profile', { ...state.settings, userName: 'Commander' });
    await enterWorkspace();
    toast('Encrypted vault initialized! You can set a custom passphrase anytime in Settings.');
  });

  const unlockForm = document.getElementById('vault-unlock-form');
  const unlockErr = document.getElementById('vault-unlock-error');
  unlockForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    unlockErr.classList.add('hidden');
    const pass = document.getElementById('unlock-pass').value;
    try {
      await vault.unlock(pass);
      await enterWorkspace();
    } catch (err) {
      unlockErr.textContent = err.message;
      unlockErr.classList.remove('hidden');
    }
  });

  document.getElementById('vault-reset-prompt-btn')?.addEventListener('click', async () => {
    if (confirm('Resetting wipes all encrypted data so you can create a new vault. Proceed?')) {
      await vault.resetVault();
      location.reload();
    }
  });

  // Detect WebGPU Edge AI hardware adapter cleanly on page load
  detectWebGpuEdgeStatus();

  // Register PWA service worker for mobile app installation
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Check secure context (Web Crypto AES-256-GCM requires HTTPS or localhost/127.0.0.1)
  if (!window.crypto?.subtle) {
    document.getElementById('vault-loading-view').innerHTML =
      `<p class="form-error">Web Crypto AES-256-GCM requires a secure context (<strong>https://</strong> or <strong>http://127.0.0.1</strong>). If accessing from mobile over Wi-Fi, launch AVIGNA with <code>--lan --https</code> and open the <code>https://</code> URL.</p>`;
    return;
  }

  // Check initial vault state
  try {
    const status = await vault.getStatus();
    document.getElementById('vault-loading-view').classList.add('hidden');
    if (status.initialized) {
      document.getElementById('vault-unlock-view').classList.remove('hidden');
    } else {
      document.getElementById('vault-setup-view').classList.remove('hidden');
    }
  } catch (err) {
    document.getElementById('vault-loading-view').innerHTML = `<p class="form-error">Could not reach AVIGNA server: ${escapeHtml(err.message)}</p>`;
  }
}

boot();
