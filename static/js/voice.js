/**
 * AVIGNA JARVIS-Style Voice Engine
 * - Never activates the microphone without explicit user permission/click.
 * - Avoids getUserMedia conflicts with mobile SpeechRecognition hardware locks.
 * - Supports English (en-US / en-IN), Telugu (te-IN), and Hindi (hi-IN).
 */

export class JarvisVoiceEngine {
  constructor({ onStateChange, onTranscript, onInterim, onError, onAudioLevel }) {
    this.onStateChange = onStateChange || (() => {});
    this.onTranscript = onTranscript || (() => {});
    this.onInterim = onInterim || (() => {});
    this.onError = onError || (() => {});
    this.onAudioLevel = onAudioLevel || (() => {});

    this.lang = 'en-US';
    this.muted = false;
    this.wakeWordEnabled = false;
    this.rate = 1.0;
    this.pitch = 1.0;
    this.state = 'idle'; // idle | listening | thinking | speaking

    this.recognition = null;
    this.listening = false;
    this.rafId = null;
    this.speakTimer = null;
  }

  isSpeechRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  isInAppBrowser() {
    return /WhatsApp|Instagram|FBAN|FBAV|Line|MicroMessenger|wv\)/i.test(navigator.userAgent || '');
  }

  isTTSSupported() {
    return 'speechSynthesis' in window;
  }

  setState(nextState) {
    this.state = nextState;
    if (nextState === 'listening' || nextState === 'speaking') {
      this.startAnimatedWaveform();
    } else {
      this.stopAnimatedWaveform();
    }
    this.onStateChange(nextState);
  }

  setLanguage(lang) {
    this.lang = lang;
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.stopSpeaking();
  }

  startAnimatedWaveform() {
    if (this.rafId) return;
    let phase = 0;
    const data = new Uint8Array(32);
    const tick = () => {
      if (this.state !== 'listening' && this.state !== 'speaking') {
        this.rafId = null;
        return;
      }
      phase += this.state === 'speaking' ? 0.22 : 0.14;
      for (let i = 0; i < data.length; i++) {
        const wave = Math.sin(phase + i * 0.45) * 0.5 + 0.5;
        const env = Math.sin((i / (data.length - 1)) * Math.PI);
        data[i] = Math.round((25 + wave * 200) * env);
      }
      this.onAudioLevel(data);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopAnimatedWaveform() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.onAudioLevel(null);
  }

  async startListening({ wakeMode = false } = {}) {
    if (!window.isSecureContext) {
      this.onError('Voice microphone requires HTTPS or localhost. Open AVIGNA over https://.');
      return;
    }

    if (this.isInAppBrowser()) {
      this.onError('In-app browsers (like WhatsApp) block the microphone. Tap ⋮ → "Open in Chrome" or Safari.');
      return;
    }

    if (!this.isSpeechRecognitionSupported()) {
      this.onError('Voice mic is supported in Chrome, Edge, or Safari. You can still type a command below and AVIGNA will speak back!');
      return;
    }

    this.stopSpeaking();
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (this.recognition) {
      try { this.recognition.abort(); } catch {}
    }

    const rec = new SpeechRec();
    rec.lang = this.lang;
    rec.interimResults = true;
    rec.continuous = wakeMode;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.listening = true;
      this.setState('listening');
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) {
          finalText += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim) this.onInterim(interim.trim());
      if (finalText.trim()) {
        const cleaned = finalText.trim();
        if (wakeMode) {
          const lower = cleaned.toLowerCase();
          if (lower.includes('avigna')) {
            const cmd = cleaned.replace(/hey\s*avigna[,:]?\s*/i, '').replace(/avigna[,:]?\s*/i, '').trim();
            this.onTranscript(cmd || 'Hello Avigna');
          }
        } else {
          this.onTranscript(cleaned);
        }
      }
    };

    rec.onerror = (event) => {
      this.listening = false;
      this.setState('idle');
      const err = event.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        this.onError('Microphone permission blocked. Allow mic access in browser site settings (lock icon) or open in Chrome/Safari.');
      } else if (err === 'audio-capture') {
        this.onError('No microphone detected or another app is currently using it.');
      } else if (err === 'network') {
        this.onError('Browser speech service needs Google Chrome / Edge online access (or disable Brave Shields / ad-blocker for speech). You can also type below!');
      } else if (err === 'language-not-supported') {
        this.onError(`Selected voice language (${this.lang}) is not supported on this device. Switch to English (US/IN).`);
      } else if (err === 'no-speech') {
        this.onInterim('No speech detected. Tap "Start Listening" and speak clearly.');
      } else if (err !== 'aborted') {
        this.onError(`Voice input unavailable (${err}). Type your command below to talk with AVIGNA.`);
      }
    };

    rec.onend = () => {
      this.listening = false;
      if (this.wakeWordEnabled && wakeMode) {
        setTimeout(() => {
          if (this.wakeWordEnabled) this.startListening({ wakeMode: true });
        }, 450);
      } else if (this.state === 'listening') {
        this.setState('idle');
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch (err) {
      this.listening = false;
      this.setState('idle');
      this.onError(`Could not start microphone: ${err.message}`);
    }
  }

  stopListening() {
    this.wakeWordEnabled = false;
    this.listening = false;
    if (this.recognition) {
      try { this.recognition.stop(); } catch {}
    }
    if (this.state === 'listening') {
      this.setState('idle');
    }
  }

  speak(text) {
    if (this.muted || !this.isTTSSupported()) return;
    const clean = String(text || '')
      .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
      .replace(/[#>*_`]/g, '')
      .trim();
    if (!clean) return;

    if (this.speakTimer) {
      clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }

    const hadSpeech = window.speechSynthesis.speaking || window.speechSynthesis.pending;
    if (hadSpeech) {
      window.speechSynthesis.cancel();
    }

    const runSpeak = () => {
      const utter = new SpeechSynthesisUtterance(clean.slice(0, 1200));
      utter.lang = this.lang;
      utter.rate = this.rate;
      utter.pitch = this.pitch;

      const voices = window.speechSynthesis.getVoices() || [];
      const langPrefix = this.lang.split('-')[0].toLowerCase();
      const match =
        voices.find((v) => v.lang.toLowerCase() === this.lang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
      if (match) utter.voice = match;

      utter.onstart = () => this.setState('speaking');
      utter.onend = () => {
        if (this.state === 'speaking') this.setState('idle');
      };
      utter.onerror = () => {
        if (this.state === 'speaking') this.setState('idle');
      };

      try {
        window.speechSynthesis.resume();
      } catch {}
      window.speechSynthesis.speak(utter);
    };

    if (hadSpeech) {
      this.speakTimer = setTimeout(runSpeak, 60);
    } else {
      runSpeak();
    }
  }

  stopSpeaking() {
    if (this.speakTimer) {
      clearTimeout(this.speakTimer);
      this.speakTimer = null;
    }
    if (this.isTTSSupported() && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      window.speechSynthesis.cancel();
    }
    if (this.state === 'speaking') {
      this.setState('idle');
    }
  }
}
