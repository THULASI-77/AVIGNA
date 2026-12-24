/**
 * AVIGNA JARVIS Voice Engine — 100% Native MediaRecorder + AudioContext VAD
 * Completely bypasses browser SpeechRecognition / webkitSpeechRecognition.
 * Captures audio in audio/webm (or audio/mp4) and passes base64 directly to Gemini Audio.
 */

export class JarvisVoiceEngine {
  constructor({ onStateChange, onAudioClip, onTranscript, onInterim, onError, onAudioLevel }) {
    this.onStateChange = onStateChange || (() => {});
    this.onAudioClip = onAudioClip || (() => {});
    this.onTranscript = onTranscript || (() => {});
    this.onInterim = onInterim || (() => {});
    this.onError = onError || (() => {});
    this.onAudioLevel = onAudioLevel || (() => {});

    this.lang = 'en-IN';
    this.muted = false;
    this.rate = 1.0;
    this.pitch = 1.0;
    this.preferSpeechFallback = true;
    this.recognition = null;
    this.state = 'idle'; // idle | recording | thinking | speaking

    this.mediaRecorder = null;
    this.mediaStream = null;
    this.audioCtx = null;
    this.analyser = null;
    this.vadTimer = null;
    this.audioChunks = [];
    this.speakTimer = null;
    this.lastSpeechAt = 0;
    this.heardSpeech = false;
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
    this.onStateChange(nextState);
  }

  setLanguage(lang) {
    this.lang = lang;
  }

  setRate(rate) {
    this.rate = Math.min(2.0, Math.max(0.5, Number(rate) || 1.0));
  }

  setPitch(pitch) {
    this.pitch = Math.min(2.0, Math.max(0.5, Number(pitch) || 1.0));
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.stopSpeaking();
  }

  async startListening() {
    if (this.state === 'recording') {
      this.stopListening();
      return;
    }

    if (this.preferSpeechFallback) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        this.startBrowserSpeechFallback(SR);
        return;
      }
      this.onError('Browser voice capture is unavailable here — type in the backup box below to chat with Free Cloud AI!');
      return;
    }

    if (!window.isSecureContext) {
      this.onError('SecurityError: Microphone access requires HTTPS or localhost.');
      return;
    }
    if (!this.isMediaRecorderSupported()) {
      this.onError('NotSupportedError: MediaRecorder or getUserMedia is unavailable in this browser.');
      return;
    }

    this.cleanupAudio();
    this.stopSpeaking();

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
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

      recorder.onstop = () => {
        const finalMime = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(this.audioChunks, { type: finalMime });
        this.cleanupAudio();

        if (!blob || blob.size < 400) {
          this.setState('idle');
          this.onInterim('No audio captured. Tap Start Listening and speak clearly.');
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
          if (base64) {
            this.onAudioClip({ blob, base64, mimeType: finalMime });
          } else {
            this.setState('idle');
          }
        };
        reader.readAsDataURL(blob);
      };

      const AudioCtxCls = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtxCls();
      const source = this.audioCtx.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.75;
      source.connect(this.analyser);

      const freqData = new Uint8Array(this.analyser.frequencyBinCount);
      const timeData = new Uint8Array(this.analyser.fftSize);
      const startedAt = performance.now();
      this.lastSpeechAt = startedAt;
      this.heardSpeech = false;

      const SILENCE_MS = 1500;
      const MAX_WAIT_WITHOUT_SPEECH_MS = 8500;
      const VOLUME_THRESHOLD = 5.0;

      const monitor = () => {
        if (this.state !== 'recording' || !this.analyser) return;
        this.analyser.getByteFrequencyData(freqData);
        this.analyser.getByteTimeDomainData(timeData);
        this.onAudioLevel(freqData);

        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const diff = timeData[i] - 128;
          sumSq += diff * diff;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        const now = performance.now();

        if (rms >= VOLUME_THRESHOLD) {
          this.heardSpeech = true;
          this.lastSpeechAt = now;
        }

        if (this.heardSpeech && now - this.lastSpeechAt >= SILENCE_MS) {
          this.stopListening();
          return;
        }
        if (!this.heardSpeech && now - startedAt >= MAX_WAIT_WITHOUT_SPEECH_MS) {
          this.stopListening();
          return;
        }

        this.vadTimer = requestAnimationFrame(monitor);
      };

      this.mediaRecorder = recorder;
      recorder.start(200);
      this.setState('recording');
      this.onInterim('Recording audio... Speak now (auto-sends 1.5s after silence, or tap Stop).');
      this.vadTimer = requestAnimationFrame(monitor);
    } catch (err) {
      this.cleanupAudio();
      this.setState('idle');
      const errName = err?.name || 'MicrophoneError';
      const errMsg = err?.message || String(err);
      this.onError(`${errName}: ${errMsg}`);
    }
  }

  startBrowserSpeechFallback(SR) {
    this.stopSpeaking();
    try {
      const rec = new SR();
      this.recognition = rec;
      rec.lang = this.lang || 'en-IN';
      rec.continuous = false;
      rec.interimResults = true;
      let finalText = '';
      this.setState('recording');
      this.onInterim('Listening (Zero-Key Browser Voice)... Speak clearly.');

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) finalText += t + ' ';
          else interim += t;
        }
        this.onInterim((finalText + interim).trim() || 'Listening...');
      };
      rec.onerror = (ev) => {
        this.recognition = null;
        this.setState('idle');
        const msg = ev?.error === 'not-allowed'
          ? 'Microphone permission denied. Allow mic access in browser settings or use the text box below.'
          : 'Browser voice recognition unavailable here — type your message in the box below (Free AI will reply & speak!).';
        this.onError(msg);
      };
      rec.onend = () => {
        this.recognition = null;
        const clean = finalText.trim();
        if (clean) {
          this.onTranscript(clean);
        } else if (this.state === 'recording') {
          this.setState('idle');
          this.onInterim('No speech detected. Tap Start Listening or type below.');
        }
      };
      rec.start();
    } catch {
      this.recognition = null;
      this.setState('idle');
      this.onError('Browser voice recognition unavailable — type your message in the box below.');
    }
  }

  stopListening() {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {}
      this.recognition = null;
    }
    if (this.vadTimer) {
      cancelAnimationFrame(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        this.cleanupAudio();
        this.setState('idle');
      }
    } else {
      this.cleanupAudio();
      if (this.state === 'recording') this.setState('idle');
    }
  }

  cleanupAudio() {
    if (this.vadTimer) {
      cancelAnimationFrame(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.mediaRecorder = null;
    this.onAudioLevel(null);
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
    if (hadSpeech) window.speechSynthesis.cancel();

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

    if (hadSpeech) this.speakTimer = setTimeout(runSpeak, 60);
    else runSpeak();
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
