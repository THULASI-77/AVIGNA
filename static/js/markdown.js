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

function sanitizePdfAscii(text) {
  return String(text ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '--')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfLiteral(str) {
  return sanitizePdfAscii(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapPdfText(text, maxChars) {
  const clean = sanitizePdfAscii(text).trimEnd();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (w.length > maxChars) {
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      for (let i = 0; i < w.length; i += maxChars) {
        lines.push(w.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = candidate;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

export function createPdfBlob(title, markdownText) {
  const entries = [];
  const docTitle = sanitizePdfAscii(title || 'AVIGNA Document').trim() || 'AVIGNA Document';
  entries.push({ text: docTitle, font: 'F2', size: 15, gap: 20 });
  entries.push({ text: `Generated by AVIGNA • ${new Date().toLocaleString()}`, font: 'F1', size: 9, gap: 16 });
  entries.push({ rule: true, gap: 12 });

  const rawLines = String(markdownText ?? '').replace(/\r\n/g, '\n').split('\n');
  let inCode = false;
  for (const raw of rawLines) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) {
      inCode = !inCode;
      entries.push({ text: '', font: 'F1', size: 9, gap: 6 });
      continue;
    }
    if (inCode) {
      for (const wl of wrapPdfText(line || ' ', 88)) {
        entries.push({ text: `  ${wl}`, font: 'F3', size: 9, gap: 12 });
      }
      continue;
    }
    if (!line.trim()) {
      entries.push({ text: '', font: 'F1', size: 10, gap: 8 });
      continue;
    }
    const hMatch = line.match(/^\s*(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const cleanH = hMatch[2].replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
      const sz = hMatch[1].length === 1 ? 13 : 11.5;
      for (const wl of wrapPdfText(cleanH, 74)) {
        entries.push({ text: wl, font: 'F2', size: sz, gap: sz + 6 });
      }
      continue;
    }
    const plain = line
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
      .replace(/^\s*[-*]\s+/, '* ')
      .replace(/^\s*>\s+/, '| ');
    for (const wl of wrapPdfText(plain, 84)) {
      entries.push({ text: wl, font: 'F1', size: 10.5, gap: 15 });
    }
  }

  const pages = [];
  let current = [];
  let y = 786;
  const minY = 56;
  for (const item of entries) {
    if (y - (item.gap || 14) < minY) {
      pages.push(current);
      current = [];
      y = 786;
    }
    current.push({ ...item, y });
    y -= item.gap || 14;
  }
  if (current.length > 0 || pages.length === 0) {
    pages.push(current);
  }

  const objects = [];
  const totalPages = pages.length;
  const pageRefs = [];

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
  objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>';

  pages.forEach((items, idx) => {
    const contentId = 6 + idx * 2;
    const pageId = 7 + idx * 2;
    pageRefs.push(`${pageId} 0 R`);

    const ops = [];
    for (const it of items) {
      if (it.rule) {
        ops.push(`0.8 w 48 ${it.y} m 547 ${it.y} l S`);
      } else if (it.text) {
        ops.push(`BT /${it.font} ${it.size} Tf 48 ${it.y} Td (${escapePdfLiteral(it.text)}) Tj ET`);
      }
    }
    ops.push(`BT /F1 8.5 Tf 48 30 Td (AVIGNA Private Workspace) Tj ET`);
    ops.push(`BT /F1 8.5 Tf 490 30 Td (Page ${idx + 1} of ${totalPages}) Tj ET`);
    const stream = ops.join('\n');
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`;
  });

  objects[2] = `<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${totalPages} >>`;

  const chunks = ['%PDF-1.4\n'];
  let byteOffset = chunks[0].length;
  const offsets = [0];

  for (let id = 1; id < objects.length; id++) {
    const body = `${id} 0 obj\n${objects[id]}\nendobj\n`;
    offsets[id] = byteOffset;
    chunks.push(body);
    byteOffset += body.length;
  }

  const xrefPos = byteOffset;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  chunks.push(xref + trailer);

  return new Blob([chunks.join('')], { type: 'application/pdf' });
}

export function downloadMarkdownAsPdf(title, markdownText, filename = '') {
  const safeSlug = String(filename || title || 'avigna-notes')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'avigna-document';
  const blob = createPdfBlob(title, markdownText);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeSlug}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
