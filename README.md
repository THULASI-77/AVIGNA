# AVIGNA Ultimate
**Your Personal AI. Your Intelligence. Your Universe.**  
*Tagline: Intelligence Beyond Imagination*

## Features
- **Zero-Knowledge AES-256-GCM Encryption**: All chat sessions, messages, personal memories, tasks, reminders, study notes, flashcards, code snippets, and your Gemini API key are encrypted client-side with PBKDF2-SHA256 (210,000 iterations) + AES-256-GCM before being stored in `avigna.db` (SQLite).
- **Command Center Dashboard**: Personalized greeting, animated AI orb, quick AI prompt, voice activation, today's tasks, upcoming reminders, recent conversations, study shortcuts, and vault status.
- **Advanced AI Chatbot**: Gemini API integration (`gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.5-pro`) + Local Neural Fallback mode, multi-session history, search, rename, delete, Markdown + syntax-highlighted code blocks, copy & regenerate.
- **JARVIS-Style Voice Assistant**: Web Speech API STT & TTS, reactive AI orb & audio waveform, microphone permission guard, Stop/Mute, English (`en-US`, `en-IN`), Telugu (`te-IN`), Hindi (`hi-IN`), and optional wake-word mode.
- **Personal AI Memory**: Transparent, inspectable, editable, toggleable encrypted memory context.
- **AI Study Studio**: Beginner / Intermediate / Advanced modes for Concept Explainer, Study Notes & Summarizer, Python Explainer & Debugger, Step-by-Step Math, Interactive Graded Quizzes, Encrypted 3D Flip Flashcards, and Exam Prep.
- **AI Coding Lab**: Supports Python, JavaScript, HTML, CSS, Java, C, and C++ with Generate, Line-by-Line Explain, Error Detection, Improvements, Example Outputs, and manual-approval sandboxed HTML/CSS/JS preview.
- **Smart Productivity Manager**: Encrypted tasks (priority, category, due date, search, filter) and due-time reminders.

## Running AVIGNA
```powershell
python server.py
```
Then open `http://127.0.0.1:8765` in Chrome or Edge.
