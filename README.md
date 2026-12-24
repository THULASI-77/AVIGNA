# AVIGNA AI Study Assistant

**Invented & Founded by Thulasi Ranganath**  
*Zero-Knowledge Post-Quantum Personal AI Study & Coding Companion*

- **Live Web App (Dark-Neon Ultimate):** [https://thulasi-77.github.io/AVIGNA/](https://thulasi-77.github.io/AVIGNA/)
- **Live Web App (Soft Pastel Edition):** [https://thulasi-77.github.io/AVIGNA/pastel/](https://thulasi-77.github.io/AVIGNA/pastel/)
- **Privacy Policy:** [https://thulasi-77.github.io/AVIGNA/privacy.html](https://thulasi-77.github.io/AVIGNA/privacy.html)
- **GitHub Repository:** [https://github.com/THULASI-77/AVIGNA](https://github.com/THULASI-77/AVIGNA)

---

## About the Inventor & Founder
**AVIGNA AI Study Assistant** was invented, designed, and built by **Thulasi Ranganath** (`@THULASI-77`) as a privacy-first, student-focused personal AI workspace that runs directly in the browser (PWA), on desktop (`AVIGNA.exe`), and on mobile without requiring mandatory cloud accounts or paid API keys.

## Key Features & Global Security Architecture
- **Hybrid Post-Quantum & Zero-Knowledge Encryption:**
  - **ML-KEM-768 (NIST FIPS 203 / Kyber)** + **AES-256-GCM** local encryption (PBKDF2-SHA256 key derivation).
  - **ML-DSA-65 (NIST FIPS 204 / Dilithium)** & **SLH-DSA (NIST FIPS 205 / SPHINCS+)** quantum digital signatures and signed encrypted `.json` vault backups.
  - **100% Client-Side Local Storage (0-Cloud):** Chats, personal memories, study notes, flashcards, code snippets, tasks, and optional API keys remain encrypted locally on your device.
- **Zero-Key & Multi-Engine AI Routing:**
  - Works out of the box using **Built-in Free Cloud AI** (no API key needed), **WebGPU Edge AI** (`navigator.gpu` hardware acceleration / WebLLM / WebAssembly fallback), **Local Ollama**, or optional user-supplied **Google Gemini** (`gemini-4-neon`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`, etc.), **OpenAI** (`gpt-6.3-astra`), or a custom **Cloudflare Worker proxy** (`cloudflare-worker/worker.js`).
- **AI Study Studio:** Concept Explainer, Notes Summarizer, Client-Side OCR Scanner (`Tesseract.js`), Step-by-Step Math Solver, Interactive Graded Quizzes, Encrypted 3D Flip Flashcards, Pomodoro Timer, and PDF / Markdown export.
- **JARVIS / Voice AI:** MediaRecorder + Gemini / Deepgram / Whisper audio transcription, Browser Web Speech fallback, live AudioContext waveform visualizer, speed controls (`0.8x`–`1.2x`), and English / Telugu / Hindi voice support.
- **AI Coding Lab:** Generate, explain line-by-line, debug, optimize, and test HTML/CSS/JS live inside a sandboxed preview frame.
- **Offline PWA & Desktop Ready:** Installable Progressive Web App (`manifest.json` + Service Worker + `.well-known/assetlinks.json` TWA template) and Windows desktop application (`desktop_app.py`).

## Running Locally
```powershell
python server.py
```
Then open `http://127.0.0.1:8765` in Chrome or Edge.
