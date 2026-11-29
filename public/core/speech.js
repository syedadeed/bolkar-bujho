// speech.js — two keyless paths: the browser's own recogniser, and bundled
// seeded clips. Speech synthesis is the fallback when a clip is missing.
// Nothing here sends audio anywhere except the browser's own speech service.

const CLIPS = {
  handover: "audio/handover_hi.mp3",
  followup: "audio/followup_hi.mp3",
  praise: "audio/praise_hi.mp3",
  second: "audio/second_hi.mp3",
  not_heard: "audio/not_heard_hi.mp3",
  think: "audio/think_hi.mp3",
  q_45_27: "audio/q_45_27.mp3",
  q_62_38: "audio/q_62_38.mp3",
  q_53_26: "audio/q_53_26.mp3",
  q_83_57: "audio/q_83_57.mp3",
  q_92_65: "audio/q_92_65.mp3",
  q_40_25: "audio/q_40_25.mp3",
  answer_22: "audio/answer_22.mp3",
  answer_36: "audio/answer_36.mp3",
  answer_15: "audio/answer_15.mp3",
  explain: "audio/explain_hi.mp3",
};

const Rec = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

let currentAudio = null;
let currentRec = null;
let stopMeter = null;

function pickHindiVoice() {
  const voices = speechSynthesis.getVoices?.() ?? [];
  return (
    voices.find((v) => /^hi(-|_)?/i.test(v.lang)) ||
    voices.find((v) => /hindi|हिन्दी|हिंदी/i.test(v.name)) ||
    null
  );
}

function playClip(src, rate) {
  return new Promise((resolve, reject) => {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.playbackRate = rate;
    currentAudio = audio;
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      currentAudio = null;
      if (ok) resolve();
      else reject(new Error("audio"));
    };
    audio.onended = () => done(true);
    audio.onerror = () => done(false);
    audio.play().catch(() => done(false));
  });
}

async function startMeter(onLevel) {
  if (!onLevel || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (const v of data) sum += v;
      onLevel(Math.min(1, sum / data.length / 90));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      try {
        ctx.close();
      } catch {}
    };
  } catch {
    return null;
  }
}

export const speech = {
  liveSupported: Boolean(Rec),
  ttsSupported: "speechSynthesis" in globalThis,

  /** Play a bundled clip; fall back to synthesis; resolve when finished. */
  async say(key, text, { rate = 0.92, pitch = 1 } = {}) {
    this.stop();
    const src = CLIPS[key];
    if (src) {
      try {
        await playClip(src, rate);
        return { source: "clip" };
      } catch {
        /* fall through to synthesis */
      }
    }
    if (!this.ttsSupported || !text) return { source: "none" };
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const v = pickHindiVoice();
      if (v) u.voice = v;
      u.lang = "hi-IN";
      u.rate = rate;
      u.pitch = pitch;
      let done = false;
      const finish = (src) => {
        if (done) return;
        done = true;
        resolve({ source: src });
      };
      u.onend = () => finish("tts");
      u.onerror = () => finish("none");
      speechSynthesis.cancel();
      try {
        speechSynthesis.speak(u);
      } catch {
        finish("none");
      }
      setTimeout(() => finish("tts"), Math.max(600, text.length * 70 + 400));
    });
  },

  stop() {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    try {
      speechSynthesis.cancel();
    } catch {}
    try {
      currentRec?.abort();
    } catch {}
    currentRec = null;
    stopMeter?.();
    stopMeter = null;
  },

  /**
   * Listen once. Resolves { text, confidence, error } and never throws.
   * `onLevel` receives 0..1 while the mic is open.
   */
  listen({ lang = "hi-IN", timeoutMs = 20000, onInterim, onLevel } = {}) {
    if (!Rec) {
      return Promise.resolve({ text: "", confidence: 0, error: "unsupported" });
    }
    return new Promise((resolve) => {
      let finalText = "";
      let confidence = 0;
      let settled = false;
      let timer = null;

      const finish = (payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        stopMeter?.();
        stopMeter = null;
        try {
          rec.onresult = rec.onerror = rec.onend = null;
          rec.stop();
        } catch {}
        if (currentRec === rec) currentRec = null;
        resolve(payload);
      };

      const rec = new Rec();
      currentRec = rec;
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 3;

      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const alt = result[0];
          if (result.isFinal) {
            finalText = `${finalText} ${alt.transcript}`.trim();
            confidence = Math.max(confidence, alt.confidence || 0);
          } else {
            interim += alt.transcript;
          }
        }
        if (interim) onInterim?.(interim);
        if (finalText) onInterim?.(finalText);
      };

      rec.onerror = (event) => finish({ text: finalText, confidence, error: event.error });
      rec.onend = () => finish({ text: finalText, confidence, error: finalText ? null : "no-speech" });

      timer = setTimeout(
        () => finish({ text: finalText, confidence, error: finalText ? null : "timeout" }),
        timeoutMs
      );

      startMeter(onLevel).then((stop) => {
        stopMeter = stop;
      });

      try {
        rec.start();
      } catch {
        finish({ text: "", confidence: 0, error: "start-failed" });
      }
    });
  },
};

export function warmVoices() {
  if (!("speechSynthesis" in globalThis)) return;
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
}
