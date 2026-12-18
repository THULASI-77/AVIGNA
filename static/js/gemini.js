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
    `You are AVIGNA ("Intelligence Beyond Imagination"), a futuristic, JARVIS-grade personal AI assistant.`,
    `The user's name is ${userName || 'Commander'}. Be clear, insightful, structured, and helpful.`,
    `Current real-world local date and time: ${currentDateStr} (ISO: ${now.toISOString()}). Always treat this as today's exact date and year when answering questions about calendars, dates, schedules, or time.`,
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

async function callGeminiDirect({ apiKey, model, contents, systemInstruction, generationConfig }) {
  const invoke = async (targetModel) => {
    const safeModel = String(targetModel).replace(/[^a-zA-Z0-9.-]/g, '');
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const payload = { contents };
    if (systemInstruction) {
      payload.systemInstruction = { parts: [{ text: String(systemInstruction) }] };
    }
    if (generationConfig) {
      payload.generationConfig = generationConfig;
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const parsed = await res.json().catch(() => ({}));
    return { res, parsed };
  };

  let { res, parsed } = await invoke(model);
  if (
    !res.ok &&
    model !== 'gemini-3.5-flash-lite' &&
    String(parsed?.error?.message || '').toLowerCase().includes('no longer available')
  ) {
    ({ res, parsed } = await invoke('gemini-3.5-flash-lite'));
  }

  if (!res.ok) {
    throw new Error(parsed?.error?.message || `Gemini API error (${res.status})`);
  }

  const parts = parsed?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || '').join('');
}

async function callOpenAIDirect({ apiKey, model, messages, systemInstruction }) {
  const safeModel = String(model).replace(/[^a-zA-Z0-9.-]/g, '');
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
      max_tokens: 2048,
    }),
  });
  const parsed = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parsed?.error?.message || `OpenAI API error (${res.status})`);
  }
  return parsed?.choices?.[0]?.message?.content || '';
}

export async function generateAIResponse({
  apiKey,
  openaiApiKey = '',
  model = 'gemini-3.5-flash-lite',
  messages = [],
  userName = 'Commander',
  memories = [],
  memoryEnabled = true,
  modePrompt = '',
  taskType = 'chat',
  meta = {},
}) {
  const selectedModel = String(model || 'gemini-3.5-flash-lite').trim();
  const isOpenAI = selectedModel.toLowerCase().startsWith('gpt-');
  const cleanGeminiKey = (apiKey || '').trim();
  const cleanOpenAIKey = (openaiApiKey || '').trim();
  const systemInstruction = buildSystemPrompt({ userName, memories, memoryEnabled, modePrompt });

  if (isOpenAI && cleanOpenAIKey) {
    const oaiMessages = [
      { role: 'system', content: systemInstruction },
      ...messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    ];
    try {
      const res = await fetch('./api/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: cleanOpenAIKey,
          model: selectedModel,
          messages: oaiMessages,
          temperature: 0.7,
          max_tokens: 2048,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
        const text = await callOpenAIDirect({
          apiKey: cleanOpenAIKey,
          model: selectedModel,
          messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          systemInstruction,
        });
        return { text: text || '(Empty response from OpenAI)', engine: 'openai' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `OpenAI API error (${res.status})`);
      return { text: data.text || '(Empty response from OpenAI)', engine: 'openai' };
    } catch (err) {
      if (err instanceof TypeError) {
        const text = await callOpenAIDirect({
          apiKey: cleanOpenAIKey,
          model: selectedModel,
          messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
          systemInstruction,
        });
        return { text: text || '(Empty response from OpenAI)', engine: 'openai' };
      }
      throw err;
    }
  }

  if (!isOpenAI && cleanGeminiKey) {
    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: Array.isArray(m.parts) ? m.parts : [{ text: m.content }],
    }));
    const generationConfig = { temperature: 0.7, maxOutputTokens: 2048 };

    try {
      const res = await fetch('./api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: cleanGeminiKey,
          model: selectedModel,
          contents,
          systemInstruction,
          generationConfig,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
        const text = await callGeminiDirect({
          apiKey: cleanGeminiKey,
          model: selectedModel,
          contents,
          systemInstruction,
          generationConfig,
        });
        return { text: text || '(Empty response from Gemini)', engine: 'gemini' };
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Gemini API error (${res.status})`);
      }
      return {
        text: data.text || '(Empty response from Gemini)',
        engine: 'gemini',
      };
    } catch (err) {
      if (err instanceof TypeError) {
        const text = await callGeminiDirect({
          apiKey: cleanGeminiKey,
          model: selectedModel,
          contents,
          systemInstruction,
          generationConfig,
        });
        return { text: text || '(Empty response from Gemini)', engine: 'gemini' };
      }
      throw err;
    }
  }

  // Local Neural Fallback Mode (no API key yet)
  await new Promise((r) => setTimeout(r, 380));
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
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

  return `Hello **${userName}**! I received your prompt:\n> "${p}"\n\nI am currently operating in **Local Neural Fallback Mode** (all your data is still **AES-256-GCM encrypted**).\n\n### How to unlock full Gemini & ChatGPT intelligence:\n1. Open **Settings & Vault** from the sidebar.\n2. Select your model (\`gemini-4-neon\`, \`gemini-4-hydrogen\`, \`gpt-6.3-astra\`, or \`gemini-3.5-flash-lite\`) and paste your **Gemini** or **OpenAI API Key** (encrypted locally with your vault key).\n3. Ask me anything in Chat, JARVIS Voice, Study Studio, or Coding Lab!${memHint}`;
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
