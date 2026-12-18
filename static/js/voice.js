/**
 * AVIGNA JARVIS-Style Voice Engine
 * - Never activates the microphone without explicit user permission/click.
 * - Uses Web Speech API (SpeechRecognition) when available.
 * - Automatically falls back to Universal MediaRecorder audio capture if
 *   SpeechRecognition fails with 'network'/'service-not-allowed' or is unsupported.
 * - Supports English (en-US / en-IN), Telugu (te-IN), and Hindi (hi-IN).
 */

export class JarvisVoiceEngine {
  constructor({ onStateChange, onTranscript, onAudioClip, onInterim, onError, onAudioLevel }) {
    this.onStateChange = onStateChange || (() => {});
    this.onTranscript = onTranscript || (() => {});
    this.onAudioClip = onAudioClip || (() => {});
    this.onInterim = onInterim || (() => {});
    this.onError = onError || (() => {});
    this.onAudioLevel = onAudioLevel || (() => {});

    this.lang = 'en-US';
    this.muted = false;
    this.wakeWordEnabled = false;
    this.rate = 1.0;
    this.pitch = 1.0;
    this.state = 'idle'; // idle | listening | recording | thinking | speaking

    this.recognition = null;
    this.listening = false;
    this.mediaRecorder = null;
    this.mediaStream = null;
    this.audioChunks = [];
    this.rafId = null;
    this.speakTimer = null;
  }

  isSpeechRecognitionSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  isMediaRecorderSupported() {
    return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  }

  isInAppBrowser() {
    return /WhatsApp|Instagram|FBAN|FBAV|Line|MicroMessenger|wv\)/i.test(navigator.userAgent || '');
  }

  isTTSSupported() {
    return 'speechSynthesis' in window;
  }

  setState(nextState) {
    this.state = nextState;
    if (nextState === 'listening' || nextState === 'recording' || nextState === 'speaking') {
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
      if (this.state !== 'listening' && this.state !== 'recording' && this.state !== 'speaking') {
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

  async startAudioRecording() {
    if (!this.isMediaRecorderSupported()) {
      this.onError('Microphone recording is not supported in this browser. Type your command below to talk with AVIGNA!');
      return;
    }
    try {
      this.stopSpeaking();
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeType
        ? new MediaRecorder(this.mediaStream, { mimeType })
        : new MediaRecorder(this.mediaStream);
      this.audioChunks = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.audioChunks.push(e.data);
      };
      recorder.onstop = async () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(this.audioChunks, { type: finalMime });
        this.cleanupMediaStream();
        if (blob.size < 400) {
          this.setState('idle');
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          if (base64) {
            this.onAudioClip({ base64, mimeType: finalMime.split(';')[0] });
          } else {
            this.setState('idle');
          }
        };
        reader.readAsDataURL(blob);
      };
      this.mediaRecorder = recorder;
      recorder.start();
      this.setState('recording');
      this.onInterim('Recording voice clip... Speak now, then tap "Stop" to send.');
    } catch (err) {
      this.cleanupMediaStream();
      this.setState('idle');
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        this.onError('Microphone permission denied. Allow mic access in your browser site settings or type below.');
      } else if (err.name === 'NotFoundError') {
        this.onError('No microphone found on this device. Type your command below to talk with AVIGNA!');
      } else {
        this.onError(`Could not access microphone (${err.message}). Type your command below.`);
      }
    }
  }

  stopAudioRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try { this.mediaRecorder.stop(); } catch {}
    } else {
      this.cleanupMediaStream();
    }
  }

  cleanupMediaStream() {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    this.mediaRecorder = null;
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

    // If Web Speech API is not supported, automatically use Universal MediaRecorder fallback
    if (!this.isSpeechRecognitionSupported()) {
      await this.startAudioRecording();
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

    let gotResult = false;
    let fallbackTriggered = false;

    rec.onstart = () => {
      this.listening = true;
      this.setState('listening');
    };

    rec.onresult = (event) => {
      gotResult = true;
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
      const err = event.error;
      if (err === 'network' || err === 'service-not-allowed') {
        // Automatic fallback to universal MediaRecorder when browser Speech service is blocked (Edge/Brave/WebView)
        if (!gotResult && !fallbackTriggered && this.isMediaRecorderSupported()) {
          fallbackTriggered = true;
          this.wakeWordEnabled = false;
          this.startAudioRecording();
          return;
        }
        this.setState('idle');
        this.onError('Browser speech service blocked. Use the text box below or allow Microphone for audio clip mode.');
        return;
      }

      this.setState('idle');
      if (err === 'not-allowed') {
        this.onError('Microphone permission blocked. Click the lock/mic icon in the address bar to allow Microphone.');
      } else if (err === 'audio-capture') {
        this.onError('No microphone detected or another app is using it.');
      } else if (err === 'language-not-supported') {
        this.onError(`Language (${this.lang}) not installed for speech input. Switching to Universal Audio or try English.`);
      } else if (err === 'no-speech') {
        this.onInterim('No speech detected. Tap "Start Listening" and speak clearly.');
      } else if (err !== 'aborted') {
        this.onError(`Voice input unavailable (${err}). Type your command below to talk with AVIGNA.`);
      }
    };

    rec.onend = () => {
      this.listening = false;
      if (fallbackTriggered) return;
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
      await this.startAudioRecording();
    }
  }

  stopListening() {
    this.wakeWordEnabled = false;
    this.listening = false;
    if (this.recognition) {
      try { this.recognition.stop(); } catch {}
    }
    if (this.state === 'recording') {
      this.stopAudioRecording();
      return;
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
