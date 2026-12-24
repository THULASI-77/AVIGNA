"""
AVIGNA Ultimate - Backend Server & Encrypted Vault Storage
Zero-dependency Python 3.11 HTTP server with SQLite persistence and Gemini API proxy.
All sensitive user content is encrypted client-side with AES-256-GCM before reaching the server.
"""

import argparse
import http.server
import ipaddress
import json
import os
import socket
import sqlite3
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from pathlib import Path
from socketserver import ThreadingMixIn

if getattr(sys, "frozen", False):
    BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    DATA_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "AVIGNA"
else:
    BASE_DIR = Path(__file__).resolve().parent
    DATA_DIR = BASE_DIR

STATIC_DIR = BASE_DIR / "static"
DB_PATH = DATA_DIR / "avigna.db"
HOST = os.environ.get("AVIGNA_HOST", "127.0.0.1")
PORT = int(os.environ.get("AVIGNA_PORT", "8765"))


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = get_db()
    with conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS vault_meta (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                salt TEXT NOT NULL,
                verifier_iv TEXT NOT NULL,
                verifier_ct TEXT NOT NULL,
                kdf_iterations INTEGER NOT NULL DEFAULT 210000,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS encrypted_records (
                id TEXT PRIMARY KEY,
                collection TEXT NOT NULL,
                parent_id TEXT,
                iv TEXT NOT NULL,
                ct TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_records_collection
                ON encrypted_records(collection, updated_at DESC);

            CREATE INDEX IF NOT EXISTS idx_records_parent
                ON encrypted_records(parent_id, created_at ASC);
            """
        )
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(vault_meta)").fetchall()]
        if "pqc_meta" not in cols:
            conn.execute("ALTER TABLE vault_meta ADD COLUMN pqc_meta TEXT")
    conn.close()


class AvignaHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        # Clean concise server logs without leaking payloads
        pass

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        if length > 10 * 1024 * 1024:
            raise ValueError("Payload exceeds 10MB limit")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _serve_static(self, rel_path: str) -> None:
        if rel_path in ("", "/"):
            target = STATIC_DIR / "index.html"
        else:
            safe_rel = rel_path.lstrip("/").split("?")[0]
            target = (STATIC_DIR / safe_rel).resolve()
            if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
                target = STATIC_DIR / "index.html"

        ext = target.suffix.lower()
        mime_map = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".ico": "image/x-icon",
        }
        content = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime_map.get(ext, "application/octet-stream"))
        self.send_header("Content-Length", str(len(content)))
        if ext in (".html", ".js", ".css", ".json"):
            self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            conn = get_db()
            count = conn.execute("SELECT COUNT(*) AS c FROM encrypted_records").fetchone()["c"]
            row = conn.execute("SELECT pqc_meta FROM vault_meta WHERE id = 1").fetchone()
            vault_exists = row is not None
            enc_label = (
                "Hybrid ML-KEM-768 + AES-256-GCM"
                if (row and row["pqc_meta"])
                else "AES-256-GCM"
            )
            conn.close()
            self._send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "app": "AVIGNA",
                    "database": "sqlite",
                    "encryption": enc_label,
                    "vaultInitialized": vault_exists,
                    "encryptedRecordCount": count,
                    "serverTime": utc_now(),
                },
            )
            return

        if path == "/api/vault":
            conn = get_db()
            row = conn.execute("SELECT * FROM vault_meta WHERE id = 1").fetchone()
            counts = {}
            for r in conn.execute(
                "SELECT collection, COUNT(*) AS c FROM encrypted_records GROUP BY collection"
            ).fetchall():
                counts[r["collection"]] = r["c"]
            conn.close()
            if not row:
                self._send_json(HTTPStatus.OK, {"initialized": False, "counts": counts})
            else:
                self._send_json(
                    HTTPStatus.OK,
                    {
                        "initialized": True,
                        "meta": dict(row),
                        "counts": counts,
                    },
                )
            return

        if path == "/api/records":
            collection = qs.get("collection", [None])[0]
            parent_id = qs.get("parentId", [None])[0]
            conn = get_db()
            if collection and parent_id:
                rows = conn.execute(
                    "SELECT * FROM encrypted_records WHERE collection = ? AND parent_id = ? ORDER BY created_at ASC",
                    (collection, parent_id),
                ).fetchall()
            elif collection:
                rows = conn.execute(
                    "SELECT * FROM encrypted_records WHERE collection = ? ORDER BY updated_at DESC",
                    (collection,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM encrypted_records ORDER BY updated_at DESC"
                ).fetchall()
            conn.close()
            self._send_json(HTTPStatus.OK, {"records": [dict(r) for r in rows]})
            return

        if path == "/api/export":
            conn = get_db()
            vault = conn.execute("SELECT * FROM vault_meta WHERE id = 1").fetchone()
            records = conn.execute("SELECT * FROM encrypted_records ORDER BY created_at ASC").fetchall()
            conn.close()
            self._send_json(
                HTTPStatus.OK,
                {
                    "app": "AVIGNA_ENCRYPTED_BACKUP",
                    "version": 1,
                    "exportedAt": utc_now(),
                    "vault": dict(vault) if vault else None,
                    "records": [dict(r) for r in records],
                },
            )
            return

        if path == "/api/websearch":
            q = (qs.get("q", [""])[0] or "").strip()
            if not q:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing query"})
                return
            items = self._fetch_live_news(q)
            self._send_json(HTTPStatus.OK, {"query": q, "results": items})
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            data = self._read_json()
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"Invalid JSON: {exc}"})
            return

        if path == "/api/vault/init":
            salt = data.get("salt")
            verifier_iv = data.get("verifierIv")
            verifier_ct = data.get("verifierCt")
            iterations = int(data.get("iterations", 310000))
            pqc_meta = data.get("pqcMeta")
            pqc_json = json.dumps(pqc_meta) if isinstance(pqc_meta, dict) else (str(pqc_meta) if pqc_meta else None)
            if not (salt and verifier_iv and verifier_ct):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing vault cryptographic fields"})
                return
            now = utc_now()
            conn = get_db()
            with conn:
                conn.execute(
                    """
                    INSERT INTO vault_meta (id, salt, verifier_iv, verifier_ct, kdf_iterations, pqc_meta, created_at, updated_at)
                    VALUES (1, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        salt=excluded.salt,
                        verifier_iv=excluded.verifier_iv,
                        verifier_ct=excluded.verifier_ct,
                        kdf_iterations=excluded.kdf_iterations,
                        pqc_meta=excluded.pqc_meta,
                        updated_at=excluded.updated_at
                    """,
                    (salt, verifier_iv, verifier_ct, iterations, pqc_json, now, now),
                )
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/vault/rotate":
            # Atomically updates vault verifier and all re-encrypted records when changing passphrase or upgrading to PQC
            meta = data.get("meta") or {}
            records = data.get("records") or []
            salt = meta.get("salt")
            verifier_iv = meta.get("verifierIv")
            verifier_ct = meta.get("verifierCt")
            iterations = int(meta.get("iterations", 310000))
            pqc_meta = meta.get("pqcMeta")
            pqc_json = json.dumps(pqc_meta) if isinstance(pqc_meta, dict) else (str(pqc_meta) if pqc_meta else None)
            if not (salt and verifier_iv and verifier_ct):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing rotated vault metadata"})
                return
            now = utc_now()
            conn = get_db()
            with conn:
                conn.execute(
                    """
                    UPDATE vault_meta
                    SET salt = ?, verifier_iv = ?, verifier_ct = ?, kdf_iterations = ?, pqc_meta = ?, updated_at = ?
                    WHERE id = 1
                    """,
                    (salt, verifier_iv, verifier_ct, iterations, pqc_json, now),
                )
                for rec in records:
                    conn.execute(
                        """
                        UPDATE encrypted_records
                        SET iv = ?, ct = ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (rec["iv"], rec["ct"], now, rec["id"]),
                    )
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True, "rotated": len(records)})
            return

        if path == "/api/vault/reset":
            conn = get_db()
            with conn:
                conn.execute("DELETE FROM encrypted_records")
                conn.execute("DELETE FROM vault_meta")
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/records":
            rec_id = data.get("id")
            collection = data.get("collection")
            parent_id = data.get("parentId")
            iv = data.get("iv")
            ct = data.get("ct")
            if not (rec_id and collection and iv and ct):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing encrypted record fields"})
                return
            now = utc_now()
            created_at = data.get("createdAt") or now
            conn = get_db()
            with conn:
                conn.execute(
                    """
                    INSERT INTO encrypted_records (id, collection, parent_id, iv, ct, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        collection=excluded.collection,
                        parent_id=excluded.parent_id,
                        iv=excluded.iv,
                        ct=excluded.ct,
                        updated_at=excluded.updated_at
                    """,
                    (rec_id, collection, parent_id, iv, ct, created_at, now),
                )
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True, "id": rec_id, "updatedAt": now})
            return

        if path == "/api/import":
            vault = data.get("vault")
            records = data.get("records") or []
            if not vault:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Backup file missing vault metadata"})
                return
            conn = get_db()
            with conn:
                conn.execute("DELETE FROM encrypted_records")
                conn.execute("DELETE FROM vault_meta")
                conn.execute(
                    """
                    INSERT INTO vault_meta (id, salt, verifier_iv, verifier_ct, kdf_iterations, pqc_meta, created_at, updated_at)
                    VALUES (1, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        vault["salt"],
                        vault["verifier_iv"],
                        vault["verifier_ct"],
                        int(vault.get("kdf_iterations", 210000)),
                        json.dumps(vault["pqc_meta"]) if isinstance(vault.get("pqc_meta"), dict) else vault.get("pqc_meta"),
                        vault.get("created_at", utc_now()),
                        utc_now(),
                    ),
                )
                for rec in records:
                    conn.execute(
                        """
                        INSERT INTO encrypted_records (id, collection, parent_id, iv, ct, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            rec["id"],
                            rec["collection"],
                            rec.get("parent_id"),
                            rec["iv"],
                            rec["ct"],
                            rec.get("created_at", utc_now()),
                            rec.get("updated_at", utc_now()),
                        ),
                    )
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True, "imported": len(records)})
            return

        if path == "/api/gemini":
            self._handle_gemini_proxy(data)
            return

        if path == "/api/openai":
            self._handle_openai_proxy(data)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown API endpoint"})

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path.startswith("/api/records/"):
            rec_id = urllib.parse.unquote(path[len("/api/records/") :])
            if not rec_id:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing record id"})
                return
            conn = get_db()
            with conn:
                conn.execute("DELETE FROM encrypted_records WHERE id = ? OR parent_id = ?", (rec_id, rec_id))
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True, "deleted": rec_id})
            return

        if path == "/api/records":
            collection = qs.get("collection", [None])[0]
            if not collection:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "collection query parameter required"})
                return
            conn = get_db()
            with conn:
                conn.execute("DELETE FROM encrypted_records WHERE collection = ?", (collection,))
            conn.close()
            self._send_json(HTTPStatus.OK, {"ok": True, "cleared": collection})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown API endpoint"})

    def _handle_gemini_proxy(self, data: dict) -> None:
        api_key = (data.get("apiKey") or "").strip()
        model = (data.get("model") or "gemini-3.5-flash-lite").strip()
        contents = data.get("contents")
        system_instruction = data.get("systemInstruction")
        generation_config = data.get("generationConfig")
        tools = data.get("tools")

        if not api_key:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Gemini API key is required"})
            return
        if not contents:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing contents"})
            return

        def build_payload(use_tools: bool) -> dict:
            p: dict = {"contents": contents}
            if system_instruction:
                p["systemInstruction"] = {"parts": [{"text": str(system_instruction)}]}
            if generation_config:
                p["generationConfig"] = generation_config
            if use_tools and tools:
                p["tools"] = tools
            return p

        def is_model_or_quota_err(code: int, msg: str) -> bool:
            low = msg.lower()
            return code == 429 or any(
                k in low
                for k in (
                    "no longer available",
                    "not found",
                    "not supported",
                    "does not exist",
                    "invalid model",
                    "deprecated",
                    "quota",
                    "billing",
                    "exceeded",
                    "limit: 0",
                )
            )

        def call_model(target_model: str, use_tools: bool = True, live_news: list | None = None) -> tuple[int, dict]:
            safe_model = "".join(ch for ch in target_model if ch.isalnum() or ch in ("-", "."))
            endpoint = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{safe_model}:generateContent?key={urllib.parse.quote(api_key)}"
            )
            payload_obj = build_payload(use_tools)
            if live_news:
                news_lines = "\n".join(
                    f"- {it['title']} ({it.get('pubDate', '')}) — {it['link']}"
                    for it in live_news
                )
                extra = f"\n\n[Live Web News Headlines for this query ({utc_now()}):\n{news_lines}\nUse these live headlines when answering current-events questions.]"
                si_parts = payload_obj.setdefault("systemInstruction", {"parts": [{"text": ""}]})["parts"]
                si_parts[0]["text"] = str(si_parts[0].get("text", "")) + extra
            req = urllib.request.Request(
                endpoint,
                data=json.dumps(payload_obj).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    raw = resp.read().decode("utf-8")
                    parsed = json.loads(raw)
                    text = ""
                    sources = list(live_news or [])
                    candidates = parsed.get("candidates") or []
                    if candidates:
                        parts = candidates[0].get("content", {}).get("parts") or []
                        text = "".join(p.get("text", "") for p in parts)
                        gm = candidates[0].get("groundingMetadata") or {}
                        for chunk in gm.get("groundingChunks") or []:
                            web = chunk.get("web") or {}
                            if web.get("uri"):
                                sources.append(
                                    {"title": web.get("title") or web["uri"], "uri": web["uri"]}
                                )
                    return HTTPStatus.OK, {
                        "text": text,
                        "sources": sources,
                        "raw": parsed,
                        "modelUsed": safe_model,
                    }
            except urllib.error.HTTPError as err:
                err_body = err.read().decode("utf-8", errors="replace")
                try:
                    err_json = json.loads(err_body)
                    msg = err_json.get("error", {}).get("message", err_body)
                except Exception:
                    msg = err_body
                return err.code, {"error": msg}

        def extract_last_user_text() -> str:
            for m in reversed(contents):
                if m.get("role") == "user":
                    return " ".join(p.get("text", "") for p in (m.get("parts") or []) if p.get("text")).strip()
            return ""

        try:
            candidates = []
            for m in [model, "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash"]:
                if m and m not in candidates:
                    candidates.append(m)
            code, res_body = HTTPStatus.BAD_REQUEST, {"error": "No Gemini models available"}
            cached_news = None
            for m in candidates:
                code, res_body = call_model(m, use_tools=bool(tools))
                if code != HTTPStatus.OK and tools:
                    err_low = str(res_body.get("error", "")).lower()
                    if code == 429 or any(w in err_low for w in ("tool", "search", "grounding", "quota", "billing", "exceeded")):
                        if cached_news is None:
                            q = extract_last_user_text()
                            cached_news = self._fetch_live_news(q) if q else []
                        code, res_body = call_model(m, use_tools=False, live_news=cached_news)
                if code == HTTPStatus.OK:
                    break
                if not is_model_or_quota_err(code, str(res_body.get("error", ""))):
                    break
            self._send_json(code, res_body)
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_GATEWAY, {"error": f"Gemini connection error: {exc}"})

    def _fetch_live_news(self, query: str) -> list:
        try:
            clean_q = " ".join(query.split())[:140]
            if not clean_q:
                return []
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(clean_q)}&hl=en-IN&gl=IN&ceid=IN:en"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                xml_bytes = resp.read()
            root = ET.fromstring(xml_bytes)
            out = []
            for item in root.findall(".//item")[:5]:
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                pub = (item.findtext("pubDate") or "").strip()
                if title and link:
                    out.append({"title": title, "uri": link, "link": link, "pubDate": pub})
            return out
        except Exception:
            return []

    def _handle_openai_proxy(self, data: dict) -> None:
        api_key = (data.get("apiKey") or "").strip()
        model = (data.get("model") or "gpt-6.3-astra").strip()
        messages = data.get("messages")
        if not api_key:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "OpenAI API key is required"})
            return
        if not messages:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing messages"})
            return

        def call_oai(target_model: str) -> tuple[int, dict]:
            safe_model = "".join(ch for ch in target_model if ch.isalnum() or ch in ("-", "."))
            payload = {
                "model": safe_model,
                "messages": messages,
                "temperature": float(data.get("temperature", 0.7)),
                "max_tokens": int(data.get("max_tokens", 4096)),
            }
            req = urllib.request.Request(
                "https://api.openai.com/v1/chat/completions",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    parsed = json.loads(resp.read().decode("utf-8"))
                    choices = parsed.get("choices") or []
                    text = choices[0].get("message", {}).get("content", "") if choices else ""
                    return HTTPStatus.OK, {"text": text, "raw": parsed, "modelUsed": safe_model}
            except urllib.error.HTTPError as err:
                err_body = err.read().decode("utf-8", errors="replace")
                try:
                    msg = json.loads(err_body).get("error", {}).get("message", err_body)
                except Exception:
                    msg = err_body
                return err.code, {"error": msg}

        try:
            candidates = []
            for m in [model, "gpt-4o-mini", "gpt-4o"]:
                if m and m not in candidates:
                    candidates.append(m)
            code, res_body = HTTPStatus.BAD_REQUEST, {"error": "OpenAI request failed"}
            for m in candidates:
                code, res_body = call_oai(m)
                if code == HTTPStatus.OK:
                    break
                err_low = str(res_body.get("error", "")).lower()
                if not any(k in err_low for k in ("does not exist", "not found", "invalid model", "not supported")):
                    break
            self._send_json(code, res_body)
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_GATEWAY, {"error": f"OpenAI connection error: {exc}"})


class ThreadedHTTPServer(ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def server_bind(self) -> None:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def get_lan_ip() -> str:
    """Detect the local Wi-Fi/LAN IPv4 address without sending network traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        sock.close()


def ensure_self_signed_cert(cert_dir: Path, lan_ip: str) -> tuple[Path, Path]:
    """Generate a self-signed TLS certificate for LAN HTTPS mobile access."""
    cert_path = cert_dir / "avigna_cert.pem"
    key_path = cert_dir / "avigna_key.pem"
    if cert_path.is_file() and key_path.is_file():
        return cert_path, key_path

    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "AVIGNA Local Vault")])
    san_list: list[x509.GeneralName] = [
        x509.DNSName("localhost"),
        x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
    ]
    try:
        ip_obj = ipaddress.ip_address(lan_ip)
        if lan_ip != "127.0.0.1":
            san_list.append(x509.IPAddress(ip_obj))
    except ValueError:
        pass

    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=5))
        .not_valid_after(now + timedelta(days=825))
        .add_extension(x509.SubjectAlternativeName(san_list), critical=False)
        .sign(key, hashes.SHA256())
    )

    cert_dir.mkdir(parents=True, exist_ok=True)
    key_path.write_bytes(
        key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.TraditionalOpenSSL,
            encryption_algorithm=serialization.NoEncryption(),
        )
    )
    cert_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    return cert_path, key_path


def start_server(
    host: str = HOST,
    port: int = PORT,
    use_https: bool = False,
) -> tuple[ThreadedHTTPServer, int]:
    """Initialize SQLite vault and start the HTTP(S) server, falling back to an ephemeral port if busy."""
    STATIC_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    try:
        server = ThreadedHTTPServer((host, port), AvignaHandler)
    except OSError:
        server = ThreadedHTTPServer((host, 0), AvignaHandler)

    if use_https:
        lan_ip = get_lan_ip()
        cert_path, key_path = ensure_self_signed_cert(DATA_DIR, lan_ip)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(certfile=str(cert_path), keyfile=str(key_path))
        server.socket = ctx.wrap_socket(server.socket, server_side=True)

    actual_port = server.server_address[1]
    return server, actual_port


def main() -> None:
    parser = argparse.ArgumentParser(description="AVIGNA Ultimate Server")
    parser.add_argument("--lan", action="store_true", help="Bind to 0.0.0.0 for mobile/Wi-Fi access")
    parser.add_argument("--https", action="store_true", help="Serve over HTTPS (required for Web Crypto on mobile LAN)")
    parser.add_argument("--port", type=int, default=PORT, help="Port to listen on (default: 8765)")
    args, _ = parser.parse_known_args()

    lan_mode = args.lan or os.environ.get("AVIGNA_LAN", "0") == "1"
    https_mode = args.https or os.environ.get("AVIGNA_HTTPS", "0") == "1"
    bind_host = "0.0.0.0" if lan_mode else HOST

    server, actual_port = start_server(bind_host, args.port, use_https=https_mode)
    scheme = "https" if https_mode else "http"
    print(f"AVIGNA Command Center running at {scheme}://127.0.0.1:{actual_port}", flush=True)
    if lan_mode:
        lan_ip = get_lan_ip()
        print(f"Mobile / Wi-Fi URL: {scheme}://{lan_ip}:{actual_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
