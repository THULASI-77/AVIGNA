"""
AVIGNA Ultimate - Standalone Desktop Application Launcher
Starts the encrypted local server in a background thread and opens AVIGNA
inside a native desktop window powered by pywebview (no browser tabs or URL bar).
"""

import os
import sys
import threading
import time
import urllib.request

import webview

import server as avigna_server


def wait_for_server(url: str, timeout: float = 10.0) -> bool:
    """Poll /api/health until the background HTTP server is ready."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{url}/api/health", timeout=1.0) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.1)
    return False


def main() -> None:
    host = avigna_server.HOST
    preferred_port = int(os.environ.get("AVIGNA_PORT", "8765"))
    httpd, actual_port = avigna_server.start_server(host, preferred_port)
    base_url = f"http://{host}:{actual_port}"

    server_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    server_thread.start()

    wait_for_server(base_url, timeout=8.0)

    frameless = os.environ.get("AVIGNA_FRAMELESS", "0") == "1"

    window = webview.create_window(
        title="AVIGNA — Intelligence Beyond Imagination",
        url=base_url,
        width=1360,
        height=860,
        min_size=(940, 620),
        resizable=True,
        frameless=frameless,
        background_color="#04060d",
        text_select=True,
    )

    def on_closed() -> None:
        try:
            httpd.shutdown()
            httpd.server_close()
        except Exception:
            pass

    window.events.closed += on_closed

    storage_dir = str(avigna_server.DATA_DIR / "webview_storage")
    os.makedirs(storage_dir, exist_ok=True)
    icon_candidate = avigna_server.BASE_DIR / "avigna.ico"
    icon_path = str(icon_candidate) if icon_candidate.is_file() else None

    try:
        webview.start(
            gui="edgechromium",
            private_mode=False,
            storage_path=storage_dir,
            icon=icon_path,
        )
    except Exception:
        webview.start(private_mode=False, storage_path=storage_dir, icon=icon_path)
    finally:
        on_closed()


if __name__ == "__main__":
    main()
