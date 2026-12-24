/**
 * AVIGNA AI Intelligence Engine
 * Connects to Gemini API via local /api/gemini proxy when running server.py,
 * or directly from browser when hosted statically (e.g., GitHub Pages).
 * Includes an intelligent Local Neural Fallback Engine when no API key is configured yet.
 */

export function buildSystemPrompt({ userName, memories, memoryEnabled, modePrompt }) {
  const now = new Date();
  const currentDateStr = now.toLocaleString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
  const parts = [
    `You are AVIGNA ("Intelligence Beyond Imagination"), a full-capability JARVIS-grade AI assistant combining the depth of Gemini, ChatGPT, and an expert coding & study mentor.`,
    `The user's name is ${userName || 'Commander'}. Be clear, insightful, structured, proactive, and comprehensive.`,
    `Current real-world local date and time: ${currentDateStr} (ISO: ${now.toISOString()}). Always treat this as today's exact date and year when answering questions about calendars, dates, schedules, or time.`,
    `Capabilities & Output Standards:
- Give complete, well-structured answers using clear headings, bullet lists, worked steps, and full runnable code blocks when coding is requested.
- When the user attaches a PDF, document, or image, analyze its exact contents thoroughly and reference details accurately.
- When the user asks for a PDF, study guide, report, or downloadable notes, write clean structured Markdown (# Title, ## Sections, bullet points) — AVIGNA automatically packages your response into a downloadable PDF file.`,
  ];

  if (memoryEnabled && Array.isArray(memories) && memories.length > 0) {
    const memLines = memories
      .slice(0, 25)
      .map((m) => `- [${m.data.category || 'note'}] ${m.data.content}`);
    parts.push(`Personal Memories (use naturally when relevant):\n${memLines.join('\n')}`);
  }

  if (modePrompt) {
    parts.push(modePrompt);
  }
  return parts.join('\n\n');
}

let googleSearchPaidBlocked = false;

function isQuotaOrBillingError(msg = '', status = 0) {
  const low = String(msg).toLowerCase();
  return (
    status === 429 ||
    low.includes('quota') ||
    low.includes('exceeded') ||
    low.includes('limit: 0') ||
    low.includes('billing') ||
    low.includes('rate limit')
  );
}

function isModelUnavailableError(msg = '', status = 0) {
  const low = String(msg).toLowerCase();
  return (
    isQuotaOrBillingError(msg, status) ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    low.includes('high demand') ||
    low.includes('overloaded') ||
    low.includes('unavailable') ||
    low.includes('try again later') ||
    low.includes('temporarily') ||
    low.includes('resource exhausted') ||
    low.includes('no longer available') ||
    low.includes('not found') ||
    low.includes('not supported') ||
    low.includes('does not exist') ||
    low.includes('invalid model') ||
    low.includes('deprecated')
  );
}

function toGeminiParts(msg) {
  if (Array.isArray(msg.parts)) return msg.parts;
  const parts = [];
  let text = String(msg.content || '');
  const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
  for (const att of atts) {
    if (att.textContent) {
      text += `\n\n[Attached File: ${att.name}]\n${att.textContent.slice(0, 60000)}`;
    } else if (att.base64 && att.mimeType) {
      parts.push({ inlineData: { mimeType: att.mimeType, data: att.base64 } });
    }
  }
  parts.unshift({ text: text || 'Please analyze the attached file.' });
  return parts;
}

function toOpenAIMessage(msg) {
  const role = msg.role === 'assistant' ? 'assistant' : 'user';
  let text = String(msg.content || '');
  const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
  const imageAtts = [];
  for (const att of atts) {
    if (att.textContent) {
      text += `\n\n[Attached File: ${att.name}]\n${att.textContent.slice(0, 60000)}`;
    } else if (att.base64 && String(att.mimeType || '').startsWith('image/')) {
      imageAtts.push(`data:${att.mimeType};base64,${att.base64}`);
    } else if (att.name) {
      text += `\n\n[Attached File: ${att.name} (${att.mimeType || 'binary'})]`;
    }
  }
  if (role === 'user' && imageAtts.length > 0) {
    return {
      role,
      content: [
        { type: 'text', text: text || 'Please analyze the attached image.' },
        ...imageAtts.map((url) => ({ type: 'image_url', image_url: { url } })),
      ],
    };
  }
  return { role, content: text };
}

function formatGroundedReply(text, sources = []) {
  const unique = [];
  const seen = new Set();
  for (const s of sources || []) {
    if (s?.uri && !seen.has(s.uri)) {
      seen.add(s.uri);
      unique.push(s);
    }
  }
  if (unique.length === 0) return text;
  const links = unique
    .slice(0, 6)
    .map((s) => `- [${String(s.title || s.uri).replace(/[\[\]]/g, '')}](${s.uri})`)
    .join('\n');
  return `${text}\n\n---\n**Live Sources:**\n${links}`;
}

async function callGeminiDirect({ apiKey, model, contents, systemInstruction, generationConfig, tools = null }) {
  const invoke = async (targetModel, useTools) => {
    const safeModel = String(targetModel).replace(/[^a-zA-Z0-9.-]/g, '');
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = { contents };
    if (systemInstruction) {
      payload.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
    }
    if (generationConfig) {
      payload.generationConfig = generationConfig;
    }
    if (useTools && Array.isArray(tools) && tools.length > 0) {
      payload.tools = tools;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const parsed = await res.json().catch(() => ({}));
    return { res, parsed };
  };

  const candidates = [model, 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'].filter(
    (v, i, arr) => v && arr.indexOf(v) === i
  );
  let lastErr = 'Gemini API request failed';
  for (const m of candidates) {
    const allowTools = Boolean(tools) && !googleSearchPaidBlocked;
    let { res, parsed } = await invoke(m, allowTools);
    if (!res.ok && allowTools) {
      const msg = String(parsed?.error?.message || '');
      const msgLow = msg.toLowerCase();
      if (
        isQuotaOrBillingError(msg, res.status) ||
        msgLow.includes('tool') ||
        msgLow.includes('search') ||
        msgLow.includes('grounding')
      ) {
        if (isQuotaOrBillingError(msg, res.status)) googleSearchPaidBlocked = true;
        ({ res, parsed } = await invoke(m, false));
      }
    }
    if (res.ok) {
      const parts = parsed?.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p.text || '').join('');
      const chunks = parsed?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = chunks.map((c) => c?.web).filter((w) => w?.uri);
      return formatGroundedReply(text, sources);
    }
    lastErr = parsed?.error?.message || `Gemini API error (${res.status})`;
    if (!isModelUnavailableError(lastErr, res.status)) break;
  }
  throw new Error(lastErr);
}

async function callOpenAIDirect({ apiKey, model, messages, systemInstruction }) {
  const invoke = async (targetModel) => {
    const safeModel = String(targetModel).replace(/[^a-zA-Z0-9.-]/g, '');
    const fullMessages = systemInstruction
      ? [{ role: 'system', content: String(systemInstruction) }, ...messages]
      : messages;
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: safeModel,
        messages: fullMessages,
        temperature: 0.7,
        max_tokens: 4096,
      }),
    });
    const parsed = await res.json().catch(() => ({}));
    return { res, parsed };
  };

  const candidates = [model, 'gpt-4o-mini', 'gpt-4o'].filter((v, i, arr) => v && arr.indexOf(v) === i);
  let lastErr = 'OpenAI API request failed';
  for (const m of candidates) {
    const { res, parsed } = await invoke(m);
    if (res.ok) {
      return parsed?.choices?.[0]?.message?.content || '';
    }
    lastErr = parsed?.error?.message || `OpenAI API error (${res.status})`;
    if (!isModelUnavailableError(lastErr)) break;
  }
  throw new Error(lastErr);
}

let _lastPollinationsImageAt = 0;

function extractImageSubject(rawPrompt) {
  return (
    String(rawPrompt || '')
      .replace(
        /^(?:(?:can|could|would)\s+you\s+|please\s+|i\s+(?:want|need)\s+)*(?:(?:generate|create|draw|paint|make|design|render|show|give|get)\s+)?(?:me\s+)?(?:an?\s+|the\s+|some\s+|exact\s+|real\s+|high[\s-]+quality\s+|hd\s+)*(?:image|picture|photo|photograph|illustration|artwork|poster|logo|wallpaper|diagram|pic)\s*(?:of|about|for)?\s*/i,
        ''
      )
      .replace(/[\r\n,]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || String(rawPrompt || '').trim()
  ).slice(0, 140);
}

async function enhanceImagePrompt(subject, onStatus) {
  const cleanSubject = extractImageSubject(subject);
  if (typeof onStatus === 'function') onStatus('1/3 Enhancing prompt & safety filters...');
  const fallbackPrompt = `${cleanSubject}, family-friendly, modest full attire if people are depicted, clean natural anatomy, sharp focus, balanced studio lighting, rich colors, high resolution`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        temperature: 0.45,
        messages: [
          {
            role: 'system',
            content:
              'Rewrite the user image request into ONE vivid, safe, family-friendly visual prompt (~28 words) specifying clear subject, modest full clothing (if any person appears), realistic anatomy or clean artistic style, lighting, and framing. Avoid nudity, text, watermarks, or distortions. Output ONLY the prompt text.',
          },
          { role: 'user', content: cleanSubject },
        ],
      }),
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json().catch(() => ({}));
      const txt = (json?.choices?.[0]?.message?.content || '').trim();
      if (txt && txt.length >= 12 && !/sorry|cannot|unable/i.test(txt)) {
        return { cleanSubject, enhancedPrompt: `${txt}, modest family-friendly depiction, crisp focus, high detail`.slice(0, 360) };
      }
    }
  } catch {
    clearTimeout(timer);
  }
  return { cleanSubject, enhancedPrompt: fallbackPrompt.slice(0, 360) };
}

async function ensurePuterLoaded() {
  if (window.puter?.ai?.txt2img) return window.puter;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-avigna-puter]');
    if (existing) {
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Puter SDK.')), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://js.puter.com/v2/';
    s.async = true;
    s.dataset.avignaPuter = '1';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Puter Free FLUX SDK.'));
    document.head.appendChild(s);
  });
  if (!window.puter?.ai?.txt2img) throw new Error('Puter Free FLUX SDK unavailable.');
  return window.puter;
}

async function imageElToPngDataUrl(imgEl) {
  const src = imgEl?.src || '';
  if (src.startsWith('data:image/')) return src;
  await new Promise((resolve, reject) => {
    if (imgEl.complete && imgEl.naturalWidth > 0) return resolve();
    imgEl.onload = () => resolve();
    imgEl.onerror = () => reject(new Error('Failed to decode generated image.'));
  });
  const w = imgEl.naturalWidth || 768;
  const h = imgEl.naturalHeight || 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(imgEl, 0, 0, w, h);
  return canvas.toDataURL('image/png');
}

export async function generateWithPuterFlux(prompt, { onStatus } = {}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Please describe the image you want to generate.');
  const { cleanSubject, enhancedPrompt } = await enhanceImagePrompt(cleanPrompt, onStatus);
  if (typeof onStatus === 'function') onStatus('2/3 Generating HD image via Puter FLUX...');
  const puter = await ensurePuterLoaded();
  let imgEl;
  try {
    imgEl = await puter.ai.txt2img(enhancedPrompt, { model: 'black-forest-labs/FLUX.1-schnell' });
  } catch {
    imgEl = await puter.ai.txt2img(enhancedPrompt);
  }
  if (typeof onStatus === 'function') onStatus('3/3 Finalizing HD PNG frame...');
  const imageDataUrl = await imageElToPngDataUrl(imgEl);
  return {
    imageDataUrl,
    mimeType: 'image/png',
    caption: cleanSubject,
    modelUsed: 'FLUX.1-schnell (Puter Free)',
    provider: 'Puter FLUX Studio',
  };
}

async function runFreeCloudImage(cleanPrompt, { seed, onStatus } = {}) {
  const { cleanSubject, enhancedPrompt } = await enhanceImagePrompt(cleanPrompt, onStatus);

  // Respect Pollinations free-tier ~45s cooldown smoothly so users don't hit 402 errors
  const cooldownMs = 46000;
  while (Date.now() - _lastPollinationsImageAt < cooldownMs) {
    const remSec = Math.ceil((cooldownMs - (Date.now() - _lastPollinationsImageAt)) / 1000);
    if (typeof onStatus === 'function') {
      onStatus(`2/3 Cooling down Free Cloud GPU (${remSec}s) or click FLUX HD for instant render...`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  const useSeed = Number.isFinite(seed) ? Math.floor(seed) : Math.floor(Math.random() * 999999) + 1;
  const endpoint = `https://image.pollinations.ai/prompt/${encodeURIComponent(enhancedPrompt)}?width=768&height=768&nologo=true&safe=true&enhance=true&seed=${useSeed}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (typeof onStatus === 'function') onStatus('2/3 Synthesizing neural diffusion artwork...');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 38000);
    try {
      _lastPollinationsImageAt = Date.now();
      const imgRes = await fetch(endpoint, { signal: ctrl.signal });
      clearTimeout(timer);
      if (imgRes.ok) {
        if (typeof onStatus === 'function') onStatus('3/3 Polishing high-definition frame...');
        const blob = await imgRes.blob();
        if (blob.size > 4000) {
          const imageDataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to decode generated image.'));
            reader.readAsDataURL(blob);
          });
          return {
            imageDataUrl,
            mimeType: blob.type || 'image/jpeg',
            caption: cleanSubject,
            modelUsed: 'pollinations-safe-hd',
            provider: 'Free Cloud AI',
          };
        }
      }
      if (imgRes.status === 402) {
        throw new Error(
          'Free Cloud Image server is rate-limited (402). Click "⚡ Try FLUX HD (Puter)" below for instant free FLUX quality, or wait 45s / add a free Gemini API key in Settings.'
        );
      }
      if (attempt === 0 && [429, 500, 502, 503, 504].includes(imgRes.status)) {
        if (typeof onStatus === 'function') onStatus('2/3 Free GPU busy, retrying cleanly...');
        await new Promise((r) => setTimeout(r, 6000));
        continue;
      }
      throw new Error(`Free Cloud Image error (${imgRes.status}). Try "⚡ Try FLUX HD (Puter)" below.`);
    } catch (err) {
      clearTimeout(timer);
      if (err?.message?.includes('402') || err?.message?.includes('Puter')) throw err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 3500));
      } else {
        throw new Error(
          err?.message || 'Free Cloud Image service is temporarily busy. Click "⚡ Try FLUX HD (Puter)" below or add a free Gemini API key in Settings.'
        );
      }
    }
  }
  throw new Error('Image generation could not complete. Click "⚡ Try FLUX HD (Puter)" below to render with FLUX.');
}

export async function generateAIImage({ apiKey = '', openaiApiKey = '', proxyUrl = '', model = '', prompt = '', seed, onStatus }) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('Please describe the image you want to generate.');
  const cleanGeminiKey = (apiKey || '').trim();
  const cleanOpenAIKey = (openaiApiKey || '').trim();
  const cleanProxy = (proxyUrl || '').trim();
  if (!cleanGeminiKey && !cleanOpenAIKey && !cleanProxy) {
    return await runFreeCloudImage(cleanPrompt, { seed, onStatus });
  }

  const preferOpenAI =
    (String(model || '').toLowerCase().startsWith('gpt-') && cleanOpenAIKey) ||
    (!cleanGeminiKey && cleanOpenAIKey);

  const tryProxyImage = async () => {
    if (typeof onStatus === 'function') onStatus('2/3 Generating via Shared AI Proxy...');
    const res = await fetch(cleanProxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'image', prompt: cleanPrompt }),
    });
    const parsed = await res.json().catch(() => ({}));
    if (res.ok && parsed?.imageDataUrl) {
      return {
        imageDataUrl: parsed.imageDataUrl,
        mimeType: parsed.mimeType || 'image/png',
        caption: parsed.caption || cleanPrompt,
        modelUsed: parsed.modelUsed || 'gemini-image',
        provider: parsed.provider || 'AVIGNA Proxy',
      };
    }
    throw new Error(parsed?.error || `Proxy Image error (${res.status})`);
  };

  const tryOpenAIImage = async () => {
    if (typeof onStatus === 'function') onStatus('2/3 Generating HD image via OpenAI...');
    const models = ['gpt-image-1', 'dall-e-3'];
    let lastErr = 'OpenAI image generation failed';
    for (const imgModel of models) {
      const body = { model: imgModel, prompt: cleanPrompt, n: 1, size: '1024x1024' };
      if (imgModel === 'dall-e-3') body.response_format = 'b64_json';
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanOpenAIKey}`,
        },
        body: JSON.stringify(body),
      });
      const parsed = await res.json().catch(() => ({}));
      if (res.ok) {
        const item = parsed?.data?.[0] || {};
        if (item.b64_json) {
          return {
            imageDataUrl: `data:image/png;base64,${item.b64_json}`,
            mimeType: 'image/png',
            caption: item.revised_prompt || cleanPrompt,
            modelUsed: imgModel,
            provider: 'OpenAI',
          };
        }
        if (item.url) {
          return {
            imageDataUrl: item.url,
            mimeType: 'image/png',
            caption: item.revised_prompt || cleanPrompt,
            modelUsed: imgModel,
            provider: 'OpenAI',
          };
        }
      }
      lastErr = parsed?.error?.message || `OpenAI Image error (${res.status})`;
    }
    throw new Error(lastErr);
  };

  const tryGeminiImage = async () => {
    if (typeof onStatus === 'function') onStatus('2/3 Generating via Google Nano Banana...');
    let lastErr = 'Gemini image generation failed';
    // 1. Official Gemini Interactions API with Nano Banana 2.1 (per Google GenAI REST spec)
    try {
      const interRes = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanGeminiKey,
          'Api-Revision': '2026-05-20',
        },
        body: JSON.stringify({
          model: 'gemini-nano-banana-2.1',
          input: cleanPrompt,
          response_format: { type: 'image', mime_type: 'image/png', aspect_ratio: '1:1' },
        }),
      });
      const interJson = await interRes.json().catch(() => ({}));
      if (interRes.ok) {
        const outImg = interJson?.output_image || (interJson?.outputs || []).find((o) => o?.type === 'image' && o?.data);
        if (outImg?.data) {
          const mime = outImg.mime_type || outImg.mimeType || 'image/png';
          return {
            imageDataUrl: `data:${mime};base64,${outImg.data}`,
            mimeType: mime,
            caption: interJson?.output_text || cleanPrompt,
            modelUsed: 'gemini-nano-banana-2.1',
            provider: 'Google Gemini',
          };
        }
      } else {
        lastErr = interJson?.error?.message || `Gemini Interactions error (${interRes.status})`;
      }
    } catch {}

    // 2. Fallback to current Nano Banana generateContent image models
    const imageModels = ['gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image'];
    for (const imgModel of imageModels) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${imgModel}:generateContent?key=${encodeURIComponent(cleanGeminiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: cleanPrompt }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        }),
      });
      const parsed = await res.json().catch(() => ({}));
      if (res.ok) {
        const parts = parsed?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p.inlineData?.data);
        const textPart = parts.map((p) => p.text || '').join(' ').trim();
        if (imgPart) {
          const mime = imgPart.inlineData.mimeType || 'image/png';
          return {
            imageDataUrl: `data:${mime};base64,${imgPart.inlineData.data}`,
            mimeType: mime,
            caption: textPart || cleanPrompt,
            modelUsed: imgModel,
            provider: 'Google Gemini',
          };
        }
        lastErr = textPart || 'Gemini returned text without an image.';
      } else {
        lastErr = parsed?.error?.message || `Gemini Image error (${res.status})`;
      }
    }
    throw new Error(lastErr);
  };

  try {
    if (cleanProxy && !cleanGeminiKey && !cleanOpenAIKey) {
      return await tryProxyImage();
    }
    if (preferOpenAI) {
      try {
        return await tryOpenAIImage();
      } catch (err) {
        if (cleanGeminiKey) return await tryGeminiImage();
        throw err;
      }
    }
    try {
      return await tryGeminiImage();
    } catch (err) {
      if (cleanOpenAIKey) return await tryOpenAIImage();
      throw err;
    }
  } catch {
    return await runFreeCloudImage(cleanPrompt, { seed, onStatus });
  }
}

async function runFreeCloudAI({ messages, systemInstruction, taskType = 'chat' }) {
  const formatted = [
    ...(systemInstruction ? [{ role: 'system', content: String(systemInstruction) }] : []),
    ...messages.map((m) => {
      const base = toOpenAIMessage(m);
      if (Array.isArray(base.content)) {
        return { role: base.role, content: base.content.map((p) => p.text || '').join(' ') };
      }
      return base;
    }),
  ];
  const invoke = async () => {
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: formatted,
        temperature: taskType === 'study-quiz' || taskType === 'study-flashcards' ? 0.3 : 0.7,
      }),
    });
    const parsed = await res.json().catch(() => ({}));
    return { res, parsed };
  };
  let { res, parsed } = await invoke();
  if (!res.ok && (res.status === 429 || res.status >= 500)) {
    await new Promise((r) => setTimeout(r, 1500));
    ({ res, parsed } = await invoke());
  }
  if (res.ok) {
    const text = parsed?.choices?.[0]?.message?.content || '';
    if (text.trim()) return text.trim();
  }
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const promptText = typeof lastUser?.content === 'string' ? lastUser.content : String(lastUser?.parts?.[0]?.text || '');
  if (promptText.trim()) {
    const compact = `${systemInstruction ? `${String(systemInstruction).slice(0, 300)}\n\n` : ''}${promptText.trim()}`;
    const getRes = await fetch(`https://text.pollinations.ai/${encodeURIComponent(compact.slice(0, 1800))}`);
    if (getRes.ok) {
      const getText = await getRes.text();
      if (getText && !getText.trim().startsWith('{')) return getText.trim();
    }
  }
  throw new Error(parsed?.error?.message || `Free Cloud AI error (${res.status})`);
}

let webllmEngineCache = { modelId: '', engine: null };

async function runWebLLMResponse({ modelId, messages, systemInstruction, onProgress, taskType = 'chat' }) {
  if (!navigator.gpu) {
    return await runFreeCloudAI({ messages, systemInstruction, taskType });
  }
  const cleanId = String(modelId || 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC').replace(/^webllm:/i, '').trim();
  const webllm = await import('https://esm.run/@mlc-ai/web-llm');
  if (!webllmEngineCache.engine || webllmEngineCache.modelId !== cleanId) {
    const candidates = [cleanId, cleanId.replace('q4f16_1', 'q4f32_1'), 'Qwen2.5-0.5B-Instruct-q4f32_1-MLC', 'Llama-3.2-1B-Instruct-q4f32_1-MLC'].filter(
      (v, i, a) => v && a.indexOf(v) === i
    );
    let loadedEngine = null;
    for (const cid of candidates) {
      try {
        loadedEngine = await webllm.CreateMLCEngine(cid, {
          initProgressCallback: (report) => {
            if (onProgress && report?.text) onProgress(report.text);
          },
        });
        webllmEngineCache = { modelId: cid, engine: loadedEngine };
        break;
      } catch {
        // try next variant or cloud fallback
      }
    }
    if (!webllmEngineCache.engine) {
      return await runFreeCloudAI({ messages, systemInstruction, taskType });
    }
  }
  const formatted = [
    ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
    ...messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || ''),
    })),
  ];
  const reply = await webllmEngineCache.engine.chat.completions.create({
    messages: formatted,
    temperature: 0.7,
    max_tokens: 1024,
  });
  return reply?.choices?.[0]?.message?.content || '';
}

async function runOllamaResponse({ modelId, messages, systemInstruction }) {
  const cleanId = String(modelId || 'llama3.2').replace(/^ollama:/i, '').trim() || 'llama3.2';
  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cleanId,
      stream: false,
      messages: [
        ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
        ...messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') })),
      ],
    }),
  });
  const parsed = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(parsed?.error || `Ollama error (${res.status})`);
  return parsed?.message?.content || '';
}

async function fetchFreeInstantContext(query) {
  const clean = String(query || '').trim();
  if (!clean || clean.length < 3) return null;
  // 1. Try local server /api/websearch (live Google News RSS, zero key)
  try {
    const res = await fetch(`./api/websearch?q=${encodeURIComponent(clean)}`);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      if (Array.isArray(data.results) && data.results.length > 0) {
        const bullets = data.results
          .map((r) => `- **[${r.title}](${r.uri || r.link})**${r.pubDate ? ` *(${r.pubDate})*` : ''}`)
          .join('\n');
        return `### Live Web News Results (Zero API Key Mode)\n\n${bullets}\n\n*Tip: Click **⚡ Use Free Built-In AI** above or add a Gemini key in Settings for full synthesized answers.*`;
      }
    }
  } catch {}
  // 2. Try Wikipedia CORS live summary + search (zero key, zero download, works on GitHub Pages)
  try {
    const sRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(clean)}&srlimit=3&format=json&origin=*`
    );
    if (sRes.ok) {
      const sJson = await sRes.json();
      const hits = sJson?.query?.search || [];
      if (hits.length > 0) {
        const topTitle = hits[0].title;
        let summaryText = '';
        try {
          const sumRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`);
          if (sumRes.ok) {
            const sumJson = await sumRes.json();
            summaryText = sumJson.extract || '';
          }
        } catch {}
        const related = hits
          .map((h) => `- [${h.title}](https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/ /g, '_'))}): ${h.snippet.replace(/<[^>]+>/g, '')}`)
          .join('\n');
        return `### ${topTitle}\n\n${summaryText || hits[0].snippet.replace(/<[^>]+>/g, '')}\n\n**Related Articles:**\n${related}\n\n*Answered in Free Zero-Key Knowledge Mode • Enable **⚡ Built-In AI (WebGPU)** for full generative chat!*`;
      }
    }
  } catch {}
  return null;
}

export async function generateAIResponse({
  apiKey,
  openaiApiKey = '',
  proxyUrl = '',
  model = 'gemini-3.5-flash-lite',
  messages = [],
  userName = 'Commander',
  memories = [],
  memoryEnabled = true,
  modePrompt = '',
  taskType = 'chat',
  meta = {},
  webSearch = true,
  onProgress = null,
}) {
  const selectedModel = String(model || 'gemini-3.5-flash-lite').trim();
  const cleanProxy = String(proxyUrl || '').trim();
  const hasPdfAttachment = messages.some((m) =>
    (m.attachments || []).some((a) => a.mimeType === 'application/pdf')
  );
  const isOpenAIRequested = selectedModel.toLowerCase().startsWith('gpt-');
  const cleanGeminiKey = (apiKey || '').trim();
  const cleanOpenAIKey = (openaiApiKey || '').trim();
  const routeToGeminiFallback = isOpenAIRequested && (!cleanOpenAIKey || hasPdfAttachment) && Boolean(cleanGeminiKey);
  const isOpenAI = isOpenAIRequested && !routeToGeminiFallback;
  const geminiModel = routeToGeminiFallback ? 'gemini-3.5-flash-lite' : selectedModel;
  const systemInstruction = buildSystemPrompt({ userName, memories, memoryEnabled, modePrompt });

  // Built-in 100% Free In-Browser WebGPU LLM (auto-falls back to Free Cloud AI on mobile)
  if (selectedModel.toLowerCase().startsWith('webllm:')) {
    try {
      const text = await runWebLLMResponse({
        modelId: selectedModel,
        messages,
        systemInstruction,
        onProgress,
        taskType,
      });
      return { text: text || '(Empty response)', engine: navigator.gpu ? 'webllm' : 'free-cloud' };
    } catch {
      // fall through to zero-key cloud / local context below
    }
  }

  // Local PC Ollama Support (Zero API Key)
  if (selectedModel.toLowerCase().startsWith('ollama:')) {
    const text = await runOllamaResponse({
      modelId: selectedModel,
      messages,
      systemInstruction,
    });
    return { text: text || '(Empty response from Ollama)', engine: 'ollama' };
  }

  // Optional Shared Cloudflare Worker / Serverless Proxy (Zero User API Key Required)
  if (cleanProxy && !cleanGeminiKey && !cleanOpenAIKey) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: toGeminiParts(m),
    }));
    const res = await fetch(cleanProxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: geminiModel.startsWith('gpt-') ? 'gemini-3.5-flash-lite' : geminiModel,
        contents,
        systemInstruction,
        generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
        ...(webSearch ? { tools: [{ googleSearch: {} }] } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Proxy AI error (${res.status})`);
    return {
      text: formatGroundedReply(data.text || data.reply || '(Empty proxy response)', data.sources || []),
      engine: 'proxy',
    };
  }

  async function fallbackAfterProviderOutage() {
    try {
      const cloudText = await runFreeCloudAI({ messages, systemInstruction, taskType });
      if (cloudText) return { text: cloudText, engine: 'free-cloud' };
    } catch {}
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    if (taskType === 'chat' && lastUserMsg) {
      const freeResult = await fetchFreeInstantContext(lastUserMsg);
      if (freeResult) return { text: freeResult, engine: 'free-web' };
    }
    return {
      text: runLocalFallback({ prompt: lastUserMsg, userName, memories, memoryEnabled, taskType, meta }),
      engine: 'local',
    };
  }

  if (selectedModel.toLowerCase() === 'free-cloud') {
    return await fallbackAfterProviderOutage();
  }

  if (isOpenAI && cleanOpenAIKey) {
    const oaiOnly = messages.map(toOpenAIMessage);
    const oaiMessages = [{ role: 'system', content: systemInstruction }, ...oaiOnly];
    try {
      const res = await fetch('./api/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: cleanOpenAIKey,
          model: selectedModel,
          messages: oaiMessages,
          temperature: 0.7,
          max_tokens: 4096,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
        const text = await callOpenAIDirect({
          apiKey: cleanOpenAIKey,
          model: selectedModel,
          messages: oaiOnly,
          systemInstruction,
        });
        return { text: text || '(Empty response from OpenAI)', engine: 'openai' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isModelUnavailableError(data.error, res.status)) {
          const text = await callOpenAIDirect({
            apiKey: cleanOpenAIKey,
            model: 'gpt-4o-mini',
            messages: oaiOnly,
            systemInstruction,
          });
          return { text: text || '(Empty response from OpenAI)', engine: 'openai' };
        }
        throw new Error(data.error || `OpenAI API error (${res.status})`);
      }
      return { text: data.text || '(Empty response from OpenAI)', engine: 'openai' };
    } catch (err) {
      if (err instanceof TypeError) {
        try {
          const text = await callOpenAIDirect({
            apiKey: cleanOpenAIKey,
            model: selectedModel,
            messages: oaiOnly,
            systemInstruction,
          });
          return { text: text || '(Empty response from OpenAI)', engine: 'openai' };
        } catch (directErr) {
          if (isModelUnavailableError(directErr?.message)) {
            return await fallbackAfterProviderOutage();
          }
          throw directErr;
        }
      }
      if (isModelUnavailableError(err?.message)) {
        return await fallbackAfterProviderOutage();
      }
      throw err;
    }
  }

  if (!isOpenAI && cleanGeminiKey) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: toGeminiParts(m),
    }));
    const generationConfig = { temperature: 0.7, maxOutputTokens: 8192 };
    const useSearch = webSearch && taskType !== 'study-quiz' && taskType !== 'study-flashcards';
    const tools = useSearch && !googleSearchPaidBlocked ? [{ googleSearch: {} }] : null;

    try {
      const res = await fetch('./api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: cleanGeminiKey,
          model: geminiModel,
          contents,
          systemInstruction,
          generationConfig,
          ...(tools ? { tools } : {}),
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
        const text = await callGeminiDirect({
          apiKey: cleanGeminiKey,
          model: geminiModel,
          contents,
          systemInstruction,
          generationConfig,
          tools,
        });
        return { text: text || '(Empty response from Gemini)', engine: 'gemini' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isModelUnavailableError(data.error, res.status)) {
          const text = await callGeminiDirect({
            apiKey: cleanGeminiKey,
            model: 'gemini-3.5-flash-lite',
            contents,
            systemInstruction,
            generationConfig,
            tools: null,
          });
          return { text: text || '(Empty response from Gemini)', engine: 'gemini' };
        }
        throw new Error(data.error || `Gemini API error (${res.status})`);
      }
      return {
        text: formatGroundedReply(data.text || '(Empty response from Gemini)', data.sources || []),
        engine: 'gemini',
      };
    } catch (err) {
      if (err instanceof TypeError) {
        try {
          const text = await callGeminiDirect({
            apiKey: cleanGeminiKey,
            model: geminiModel,
            contents,
            systemInstruction,
            generationConfig,
            tools,
          });
          return { text: text || '(Empty response from Gemini)', engine: 'gemini' };
        } catch (directErr) {
          if (isModelUnavailableError(directErr?.message)) {
            return await fallbackAfterProviderOutage();
          }
          throw directErr;
        }
      }
      if (isModelUnavailableError(err?.message)) {
        return await fallbackAfterProviderOutage();
      }
      throw err;
    }
  }

  // Free Zero-Key Mode: use Free Cloud AI first (works on mobile & PC without any API key), then local websearch/Wiki/offline
  if (selectedModel.toLowerCase() === 'free-cloud' || (!cleanGeminiKey && !cleanOpenAIKey && !cleanProxy)) {
    try {
      const cloudText = await runFreeCloudAI({ messages, systemInstruction, taskType });
      if (cloudText) return { text: cloudText, engine: 'free-cloud' };
    } catch {
      // offline or temporary rate issue -> try free knowledge lookup / offline helper
    }
  }
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  if (taskType === 'chat' && lastUserMsg) {
    const freeResult = await fetchFreeInstantContext(lastUserMsg);
    if (freeResult) {
      return { text: freeResult, engine: 'free-web' };
    }
  }
  await new Promise((r) => setTimeout(r, 250));
  return {
    text: runLocalFallback({
      prompt: lastUserMsg,
      userName,
      memories,
      memoryEnabled,
      taskType,
      meta,
    }),
    engine: 'local',
  };
}

function runLocalFallback({ prompt, userName, memories, memoryEnabled, taskType, meta }) {
  const p = prompt.trim();
  const lower = p.toLowerCase();

  if (taskType === 'study-quiz') {
    const topic = meta.topic || p || 'Computer Science';
    const level = meta.level || 'intermediate';
    return JSON.stringify({
      title: `${topic} (${level} Quiz)`,
      questions: [
        {
          q: `Which fundamental principle best characterizes ${topic} at the ${level} level?`,
          options: [
            'Structured decomposition and verifiable logic',
            'Random trial without state tracking',
            'Ignoring edge cases and invariants',
            'Hardcoding all outputs statically',
          ],
          answer: 0,
          explanation: `${topic} relies on structured decomposition, clear invariants, and systematic verification.`,
        },
        {
          q: `When solving problems in ${topic}, what is the recommended first step?`,
          options: [
            'Define inputs, constraints, and expected outputs',
            'Optimize prematurely before testing correctness',
            'Skip conceptual understanding',
            'Avoid modularizing your solution',
          ],
          answer: 0,
          explanation: 'Clarifying constraints and outputs prevents logic errors early.',
        },
        {
          q: `How do you validate mastery of ${topic}?`,
          options: [
            'Test against edge cases and explain the reasoning step-by-step',
            'Memorize syntax without understanding why it works',
            'Only run the happiest input case once',
            'Disable error reporting',
          ],
          answer: 0,
          explanation: 'Step-by-step explanation plus edge-case testing confirms deep understanding.',
        },
      ],
    });
  }

  if (taskType === 'study-flashcards') {
    const topic = meta.topic || p || 'Core Concepts';
    return JSON.stringify([
      { front: `What is the core idea behind ${topic}?`, back: `${topic} organizes complex rules into repeatable principles and structured workflows.` },
      { front: `Key pitfall to avoid in ${topic}?`, back: `Skipping foundational assumptions or ignoring boundary/edge conditions.` },
      { front: `Best way to revise ${topic} for exams?`, back: `Active recall with timed practice problems and teaching the concept aloud.` },
      { front: `How does ${topic} apply in real systems?`, back: `It improves reliability, clarity, and problem-solving speed under real constraints.` },
    ]);
  }

  if (taskType === 'coding') {
    const lang = meta.language || 'Python';
    const action = meta.action || 'generate';
    return buildLocalCodingReply(lang, action, p);
  }

  if (taskType === 'study') {
    const level = meta.level || 'beginner';
    const mode = meta.studyMode || 'explain';
    return buildLocalStudyReply(mode, level, p);
  }

  // General chat / JARVIS voice fallback
  const memHint =
    memoryEnabled && memories.length > 0
      ? `\n\n> **Active Encrypted Memory Context:** I remember ${memories.length} personal item(s) for you, ${userName} (e.g., "${memories[0].data.content}").`
      : '';

  if (lower.includes('time') || lower.includes('date')) {
    return `Greetings, **${userName}**. The current system time is **${new Date().toLocaleString()}**.\n\n*(Running in Local Neural Mode — add your Gemini API Key in Settings & Vault for live Gemini reasoning.)*${memHint}`;
  }

  if (lower.includes('who are you') || lower.includes('what is avigna')) {
    return `I am **AVIGNA** — *Intelligence Beyond Imagination*. I combine conversational AI, a JARVIS-style multilingual voice interface, a zero-knowledge **AES-256-GCM encrypted vault**, an AI Study Studio, a 7-language Coding Lab, and a Smart Productivity Manager.${memHint}`;
  }

  if (lower.includes('math') || /\d+\s*[\+\-\*\/]\s*\d+/.test(lower)) {
    const exprMatch = p.match(/([\d.\s\+\-\*\/\(\)]+)/);
    if (exprMatch) {
      const cleanExpr = exprMatch[1].trim();
      if (/^[\d.\s\+\-\*\/\(\)]+$/.test(cleanExpr) && /[\+\-\*\/]/.test(cleanExpr)) {
        try {
          const val = Function(`"use strict"; return (${cleanExpr})`)();
          return `### Step-by-Step Calculation\n1. **Expression:** \`${cleanExpr}\`\n2. **Result:** **${val}**\n\nAdd your Gemini API Key in **Settings & Vault** to unlock full symbolic algebra, calculus, and proof generation.`;
        } catch {
          // ignore
        }
      }
    }
  }

  return `### AVIGNA Offline Helper\n\nI couldn't reach **Free Cloud AI** right now (you may be offline), so I'm answering locally for *"${p}"*.\n\n**What works even offline:**\n- Math expressions (try \`24 * 17 + 8\`)\n-Encrypted Notes, Tasks, Flashcards, Coding Lab live preview & Study Pomodoro timer${memHint}`;
}

function buildLocalStudyReply(mode, level, prompt) {
  const tone =
    level === 'beginner'
      ? 'simple everyday analogies and gentle steps'
      : level === 'intermediate'
      ? 'clear technical structure and worked examples'
      : 'rigorous formal depth, trade-offs, and edge cases';

  return `### AVIGNA Study Studio — ${mode.toUpperCase()} (${level} mode)\n\n**Topic / Input:** ${prompt}\n\n#### Structured Breakdown (${tone})\n1. **Core Concept:** Break the problem into foundational definitions first so every symbol or step has clear meaning.\n2. **Step-by-Step Walkthrough:**\n   - Identify what is given and what must be proved or computed.\n   - Apply the primary rule or formula systematically.\n   - Verify units, boundary cases, and logical consistency.\n3. **Exam Tip:** Practice writing a 3-sentence summary from memory without looking at notes.\n\n*Tip: Add a Gemini API Key in **Settings & Vault** for bespoke textbook-grade explanations, custom Python debugging, and dynamic exam papers.*`;
}

function buildLocalCodingReply(lang, action, prompt) {
  const sampleByLang = {
    Python: `def solve(items):\n    """Clean example in Python"""\n    return [x * 2 for x in items if x > 0]\n\nprint(solve([1, -2, 3, 4]))  # Output: [2, 6, 8]`,
    JavaScript: `function solve(items) {\n  return items.filter((x) => x > 0).map((x) => x * 2);\n}\nconsole.log(solve([1, -2, 3, 4])); // [2, 6, 8]`,
    HTML: `<section class="card">\n  <h2>AVIGNA Module</h2>\n  <p>Accessible, semantic HTML5 component.</p>\n</section>`,
    CSS: `.card {\n  background: rgba(13, 21, 44, 0.8);\n  border: 1px solid rgba(0, 229, 255, 0.25);\n  border-radius: 16px;\n  padding: 1.25rem;\n}`,
    Java: `public class Main {\n  public static void main(String[] args) {\n    System.out.println("AVIGNA Java Ready");\n  }\n}`,
    C: `#include <stdio.h>\nint main(void) {\n  printf("AVIGNA C Ready\\n");\n  return 0;\n}`,
    'C++': `#include <iostream>\nint main() {\n  std::cout << "AVIGNA C++ Ready\\n";\n  return 0;\n}`,
  };

  const snippet = sampleByLang[lang] || sampleByLang.Python;
  return `### ${lang} — ${action.toUpperCase()}\n\n**Request:** ${prompt || 'Sample implementation'}\n\n\`\`\`${lang.toLowerCase().replace('++', 'pp')}\n${snippet}\n\`\`\`\n\n#### Key Insights\n- **Safety Notice:** AVIGNA never auto-executes generated code without your explicit approval.\n- **Improvements:** Validate inputs, handle boundary cases, and keep functions single-purpose.\n\n*Add your Gemini API key in **Settings & Vault** for full line-by-line analysis and custom generation across ${lang}.*`;
}
