"""
AVIGNA Production Build, Minifier & Obfuscator
Bundles all ES modules in static/js/ into a single minified, XOR+Base64 obfuscated
production bundle inside docs/ while minifying HTML and CSS.
© 2026 AVIGNA — Created by Thulasi. All Rights Reserved.
"""

import base64
import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STATIC_DIR = ROOT / "static"
DOCS_DIR = ROOT / "docs"

JS_BUNDLE_ORDER = [
    "js/crypto.js",
    "js/markdown.js",
    "js/gemini.js",
    "js/voice.js",
    "js/views/dashboard.js",
    "js/views/chat.js",
    "js/views/voiceView.js",
    "js/views/memoryView.js",
    "js/views/studyView.js",
    "js/views/codingView.js",
    "js/views/productivityView.js",
    "js/views/settingsView.js",
    "js/app.js",
]

REGEX_PREDECESSORS = set("=([,!|&?:;{}+-*%~^<>")


def strip_imports_and_exports(src: str) -> str:
    """Remove ES module import lines and export modifiers for single-bundle IIFE."""
    src = re.sub(
        r"^\s*import\s+(?:[\s\S]*?\s+from\s+)?['\"][^'\"]+['\"]\s*;?\s*$",
        "",
        src,
        flags=re.MULTILINE,
    )
    src = re.sub(r"^\s*export\s+default\s+", "", src, flags=re.MULTILINE)
    src = re.sub(r"^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)", "", src, flags=re.MULTILINE)
    return src


def minify_js_safe(src: str) -> str:
    """Strip JS comments and collapse redundant whitespace while preserving strings, templates, and regexes."""
    out: list[str] = []
    n = len(src)
    i = 0
    last_sig = ""

    def prev_non_ws() -> str:
        return last_sig

    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""

        # Line comment
        if ch == "/" and nxt == "/":
            i += 2
            while i < n and src[i] != "\n":
                i += 1
            continue

        # Block comment
        if ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                i += 1
            i += 2
            continue

        # Single or double quoted string
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = src[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    out.append(src[i + 1])
                    i += 2
                    continue
                i += 1
                if c == quote:
                    break
            last_sig = quote
            continue

        # Template literal (including ${...} expressions)
        if ch == "`":
            out.append(ch)
            i += 1
            brace_depth = 0
            while i < n:
                c = src[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    out.append(src[i + 1])
                    i += 2
                    continue
                if c == "$" and i + 1 < n and src[i + 1] == "{":
                    out.append("{")
                    i += 2
                    brace_depth += 1
                    continue
                if brace_depth > 0:
                    if c == "{":
                        brace_depth += 1
                    elif c == "}":
                        brace_depth -= 1
                elif c == "`":
                    i += 1
                    break
                i += 1
            last_sig = "`"
            continue

        # Regex literal heuristic
        if ch == "/" and prev_non_ws() in ("", *REGEX_PREDECESSORS):
            out.append(ch)
            i += 1
            in_class = False
            while i < n:
                c = src[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    out.append(src[i + 1])
                    i += 2
                    continue
                if c == "[":
                    in_class = True
                elif c == "]":
                    in_class = False
                elif c == "/" and not in_class:
                    i += 1
                    while i < n and src[i].isalpha():
                        out.append(src[i])
                        i += 1
                    break
                i += 1
            last_sig = "/"
            continue

        # Whitespace collapsing
        if ch in " \t\r\n":
            has_nl = False
            while i < n and src[i] in " \t\r\n":
                if src[i] == "\n":
                    has_nl = True
                i += 1
            if has_nl:
                if not out or out[-1] != "\n":
                    out.append("\n")
            else:
                if out and out[-1] not in ("\n", " "):
                    out.append(" ")
            continue

        out.append(ch)
        last_sig = ch
        i += 1

    # Remove empty lines
    lines = [ln.strip() for ln in "".join(out).splitlines() if ln.strip()]
    return "\n".join(lines)


def minify_css(src: str) -> str:
    src = re.sub(r"/\*[\s\S]*?\*/", "", src)
    src = re.sub(r"\s+", " ", src)
    src = re.sub(r"\s*([{}:;,>+~])\s*", r"\1", src)
    return src.replace(";}", "}").strip()


def minify_html(src: str) -> str:
    src = re.sub(r"<!--[\s\S]*?-->", "", src)
    src = re.sub(r">\s+<", "><", src)
    return src.strip()


def obfuscate_js_bundle(minified_js: str) -> str:
    """Wrap minified bundle in an XOR-scrambled + Base64 runtime module loader."""
    key_bytes = os.urandom(24)
    raw = minified_js.encode("utf-8")
    scrambled = bytes(b ^ key_bytes[idx % len(key_bytes)] for idx, b in enumerate(raw))
    b64_payload = base64.b64encode(scrambled).decode("ascii")
    b64_key = base64.b64encode(key_bytes).decode("ascii")

    # Compact unreadable production loader
    return (
        "/*! © 2026 AVIGNA AI Study Assistant — Thulasi Ranganath Pottigari (@THULASI-77). All Rights Reserved. */\n"
        "(async()=>{"
        f"const _k=Uint8Array.from(atob('{b64_key}'),c=>c.charCodeAt(0)),"
        f"_p=Uint8Array.from(atob('{b64_payload}'),c=>c.charCodeAt(0));"
        "for(let i=0;i<_p.length;i++)_p[i]^=_k[i%_k.length];"
        "const _s=new TextDecoder().decode(_p),"
        "_u=URL.createObjectURL(new Blob([_s],{type:'text/javascript'}));"
        "try{await import(_u)}finally{URL.revokeObjectURL(_u)}"
        "})();"
    )


def build_docs() -> None:
    if DOCS_DIR.exists():
        shutil.rmtree(DOCS_DIR)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")

    # Copy assets, manifest, privacy, SEO, and Play Store TWA files
    shutil.copytree(STATIC_DIR / "assets", DOCS_DIR / "assets")
    shutil.copy2(STATIC_DIR / "manifest.json", DOCS_DIR / "manifest.json")
    for extra in ("privacy.html", "robots.txt", "sitemap.xml"):
        if (STATIC_DIR / extra).is_file():
            shutil.copy2(STATIC_DIR / extra, DOCS_DIR / extra)
    if (STATIC_DIR / ".well-known").is_dir():
        shutil.copytree(STATIC_DIR / ".well-known", DOCS_DIR / ".well-known")

    # Minify HTML & CSS with cache-busting query string for production
    raw_html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
    raw_html = raw_html.replace("./css/styles.css", "./css/styles.css?v=35").replace("./js/app.js", "./js/app.js?v=35")
    html_min = minify_html(raw_html)
    (DOCS_DIR / "index.html").write_text(html_min, encoding="utf-8")

    css_dir = DOCS_DIR / "css"
    css_dir.mkdir(parents=True, exist_ok=True)
    css_min = minify_css((STATIC_DIR / "css" / "styles.css").read_text(encoding="utf-8"))
    (css_dir / "styles.css").write_text(css_min, encoding="utf-8")

    # Bundle, minify & obfuscate JS modules into single docs/js/app.js
    chunks = []
    for rel in JS_BUNDLE_ORDER:
        raw = (STATIC_DIR / rel).read_text(encoding="utf-8")
        chunks.append(strip_imports_and_exports(raw))
    combined = "(function(){\n'use strict';\n" + "\n".join(chunks) + "\n})();"
    minified = minify_js_safe(combined)
    obfuscated = obfuscate_js_bundle(minified)

    js_dir = DOCS_DIR / "js"
    js_dir.mkdir(parents=True, exist_ok=True)
    (js_dir / "app.js").write_text(obfuscated, encoding="utf-8")
    if (STATIC_DIR / "js" / "vendor").is_dir():
        shutil.copytree(STATIC_DIR / "js" / "vendor", js_dir / "vendor")

    # Production Service Worker referencing only bundled assets
    sw_prod = (
        "const CACHE_NAME='avigna-prod-v35';"
        "const SHELL_ASSETS=['./','./index.html','./privacy.html','./css/styles.css?v=35','./manifest.json',"
        "'./assets/avigna-logo.jpg','./assets/icon-192.png','./assets/icon-512.png','./js/app.js?v=35','./js/vendor/ml-kem.js','./js/vendor/ml-dsa.js','./js/vendor/slh-dsa.js'];"
        "self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(SHELL_ASSETS)).catch(()=>{}));self.skipWaiting()});"
        "self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE_NAME).map(x=>caches.delete(x)))));self.clients.claim()});"
        "self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.pathname.includes('/api/')||e.request.method!=='GET')return;e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))});"
    )
    (DOCS_DIR / "sw.js").write_text(sw_prod, encoding="utf-8")

    print(
        f"Production build complete -> docs/js/app.js ({len(obfuscated)} bytes obfuscated), "
        f"docs/css/styles.css ({len(css_min)} bytes), docs/index.html ({len(html_min)} bytes)"
    )


if __name__ == "__main__":
    build_docs()
