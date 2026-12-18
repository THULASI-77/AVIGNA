/**
 * AVIGNA JARVIS-Style Voice Engine
 * - Never activates the microphone without explicit user permission/click.
 * - Supports English (en-US), Telugu (te-IN), and Hindi (hi-IN).
 * - Includes optional wake-word detection ("Hey Avigna" / "Avigna") when explicitly enabled.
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
    this.mediaStream = null;
    this.audioCtx = null;
    this.rafId = null;
  }

  isSpeechRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  isTTSSupported() {
    return 'speechSynthesis' in window;
  }

  setState(nextState) {
    this.state = nextState;
    this.onStateChange(nextState);
  }

  setLanguage(lang) {
    this.lang = lang;
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.stopSpeaking();
  }

  async startWaveform() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContextCls();
      const source = this.audioCtx.createMediaStreamSource(this.mediaStream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!this.listening) return;
        analyser.getByteFrequencyData(data);
        this.onAudioLevel(data);
        this.rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Waveform is optional enhancement; SpeechRecognition handles permission error if denied
    }
  }

  stopWaveform() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  async startListening({ wakeMode = false } = {}) {
    if (!this.isSpeechRecognitionSupported()) {
      this.onError('Speech recognition is not supported in this browser. Try Chrome or Edge, or type your command below.');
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
      this.startWaveform();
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
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.onError('Microphone permission denied. AVIGNA never accesses your microphone without permission.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        this.onError(`Voice recognition error: ${event.error}`);
      }
    };

    rec.onend = () => {
      this.listening = false;
      this.stopWaveform();
      if (this.wakeWordEnabled && wakeMode) {
        // Only continue if user explicitly kept wake-word mode active
        setTimeout(() => {
          if (this.wakeWordEnabled) this.startListening({ wakeMode: true });
        }, 400);
      } else if (this.state === 'listening') {
        this.setState('idle');
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch (err) {
      this.onError(`Could not start microphone: ${err.message}`);
    }
  }

  stopListening() {
    this.wakeWordEnabled = false;
    this.listening = false;
    this.stopWaveform();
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

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean.slice(0, 1200));
    utter.lang = this.lang;
    utter.rate = this.rate;
    utter.pitch = this.pitch;

    const voices = window.speechSynthesis.getVoices();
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

    window.speechSynthesis.speak(utter);
  }

  stopSpeaking() {
    if (this.isTTSSupported()) {
      window.speechSynthesis.cancel();
    }
    if (this.state === 'speaking') {
      this.setState('idle');
    }
  }
}
