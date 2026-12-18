/**
 * AVIGNA Safe Markdown & Syntax Highlighter
 * Zero external CDN dependencies — works reliably offline and online.
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function highlightCode(code, lang = '') {
  let text = escapeHtml(code);
  const placeholders = [];
  const hold = (html) => {
    const idx = placeholders.length;
    placeholders.push(html);
    return `@@TOK_${idx}@@`;
  };

  // Extract comments first
  text = text.replace(/(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|&lt;!--[\s\S]*?--&gt;)/g, (m) =>
    hold(`<span class="tok-com">${m}</span>`)
  );

  // Extract strings
  text = text.replace(/(&quot;(?:\\.|[^&]|&(?!quot;))*?&quot;|&#39;(?:\\.|[^&]|&(?!#39;))*?&#39;|`[^`]*`)/g, (m) =>
    hold(`<span class="tok-str">${m}</span>`)
  );

  // Keywords across Python, JS, Java, C, C++, CSS, HTML
  const kwPattern =
    /\b(def|class|return|import|from|as|if|elif|else|for|while|break|continue|try|except|finally|with|async|await|lambda|yield|pass|raise|in|is|not|and|or|True|False|None|const|let|var|function|export|default|new|this|typeof|instanceof|switch|case|throw|public|private|protected|static|void|int|float|double|char|bool|boolean|String|long|short|struct|typedef|include|define|using|namespace|std|cout|cin|printf|scanf|malloc|free|nullptr|true|false|null|undefined)\b/g;

  text = text.replace(kwPattern, '<span class="tok-kw">$1</span>');
  text = text.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');
  text = text.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)(?=\s*\()/g, '<span class="tok-fn">$1</span>');

  // Restore tokens
  text = text.replace(/@@TOK_(\d+)@@/g, (_, idx) => placeholders[Number(idx)] || '');
  return text;
}

function renderInline(line) {
  let out = escapeHtml(line);
  // Inline code
  out = out.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Safe http/https links
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--cyan)">$1</a>');
  return out;
}

export function renderMarkdown(mdText) {
  const src = String(mdText ?? '').replace(/\r\n/g, '\n');
  const blocks = [];
  const codePlaceholders = [];

  // Extract fenced code blocks
  const withoutCode = src.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const cleanLang = (lang || 'text').toLowerCase();
    const rawB64 = btoa(unescape(encodeURIComponent(code.trimEnd())));
    const highlighted = highlightCode(code.trimEnd(), cleanLang);
    const html = `
      <div class="code-block-wrap">
        <div class="code-block-header">
          <span>${escapeHtml(cleanLang)}</span>
          <button type="button" class="btn btn-sm btn-ghost copy-code-btn" data-code-b64="${rawB64}">Copy Code</button>
        </div>
        <pre><code>${highlighted}</code></pre>
      </div>`;
    const idx = codePlaceholders.length;
    codePlaceholders.push(html);
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  const lines = withoutCode.split('\n');
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      blocks.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      blocks.push('</ol>');
      inOl = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (/^@@CODEBLOCK_(\d+)@@$/.test(trimmed)) {
      closeLists();
      const idx = Number(trimmed.match(/^@@CODEBLOCK_(\d+)@@$/)[1]);
      blocks.push(codePlaceholders[idx]);
      continue;
    }

    if (!trimmed) {
      closeLists();
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const lvl = hMatch[1].length;
      blocks.push(`<h${lvl}>${renderInline(hMatch[2])}</h${lvl}>`);
      continue;
    }

    if (trimmed.startsWith('> ')) {
      closeLists();
      blocks.push(`<blockquote style="border-left:3px solid var(--cyan);padding-left:10px;color:var(--text-secondary);margin:8px 0;">${renderInline(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) { blocks.push('</ol>'); inOl = false; }
      if (!inUl) { blocks.push('<ul>'); inUl = true; }
      blocks.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) { blocks.push('</ul>'); inUl = false; }
      if (!inOl) { blocks.push('<ol>'); inOl = true; }
      blocks.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    blocks.push(`<p>${renderInline(trimmed)}</p>`);
  }
  closeLists();

  return `<div class="md-body">${blocks.join('')}</div>`;
}
