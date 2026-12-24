/* Shared proctoring checks for job assessments, internship assessments and AI interviews.
 *
 * Camera: learns each person's normal head position first (webcams are rarely dead centre),
 *         and only warns when a problem lasts several seconds.
 * Voice:  warns for sustained human speech only. Loudness alone never counts, so typing,
 *         clicks, fans and traffic are ignored.
 */
(function (root) {
  'use strict';

  const CFG = {
    CALIBRATE_SAMPLES: 8,      // single-face frames used to learn the normal head position
    MAX_BASELINE: 0.25,        // stops someone "calibrating" while already turned away
    TURN_DELTA: 0.45,          // turn away from the person's own normal position
    TURN_MS: 4000,
    NO_FACE_MS: 5000,
    MULTI_MS: 3000,
    GAP_MS: 4000,              // a stalled device must not count the stall as a violation
    CAM_COOLDOWN_MS: 10000,

    FRAME_MS: 100,
    MIN_RMS: 0.012,            // quieter than this is never speech
    FLOOR_FACTOR: 2.5,         // speech must stand well above the room's own noise
    CLARITY: 0.6,              // how periodic a sound must be to count as a voice
    WINDOW_MS: 6000,
    SPEECH_MS: 2000,           // voiced time needed inside the window
    PITCH_SPREAD: 0.04,        // speech changes pitch; hums and tones do not
    VOICE_COOLDOWN_MS: 15000,
  };

  const median = list => {
    const s = [...list].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };

  // ── camera rules (no DOM, so they can be tested) ─────────────────────────
  function createCameraJudge() {
    const samples = [], recent = [];
    let baseline = null, last = 0, quietUntil = 0;
    const since = { none: 0, many: 0, turn: 0 };
    const reset = () => { since.none = since.many = since.turn = 0; recent.length = 0; };
    const TEXT = {
      none: 'Your face is not visible',
      many: 'More than one person detected',
      turn: 'Looking away from the screen',
    };
    const LIMIT = { none: CFG.NO_FACE_MS, many: CFG.MULTI_MS, turn: CFG.TURN_MS };

    /** faces: [{score, height, yaw}] → {warn?, hint?, calibrating?} */
    return function judge(faces, now) {
      if (last && now - last > CFG.GAP_MS) reset();
      last = now;

      const sorted = [...faces].sort((a, b) => b.height - a.height);
      const main = sorted[0];
      // A second "face" only counts when it is confident and near: posters and patterns do not.
      const others = sorted.slice(1).filter(f => f.score >= 0.6 && f.height >= main.height * 0.4);

      let problem = null;
      if (!main) problem = 'none';
      else if (others.length) problem = 'many';
      else if (baseline === null) {
        samples.push(main.yaw);
        if (samples.length >= CFG.CALIBRATE_SAMPLES) {
          baseline = Math.max(-CFG.MAX_BASELINE, Math.min(CFG.MAX_BASELINE, median(samples)));
        }
      } else {
        recent.push(main.yaw);
        if (recent.length > 3) recent.shift();
        if (Math.abs(median(recent) - baseline) > CFG.TURN_DELTA) problem = 'turn';
      }

      for (const key of Object.keys(since)) if (key !== problem) since[key] = 0;
      if (!problem) return { calibrating: baseline === null };
      if (now < quietUntil) return {};
      if (!since[problem]) since[problem] = now;
      const held = now - since[problem];
      if (held >= LIMIT[problem]) {
        reset();
        quietUntil = now + CFG.CAM_COOLDOWN_MS;
        return { warn: TEXT[problem] };
      }
      return held >= LIMIT[problem] / 2 ? { hint: TEXT[problem] + ' — please correct this now' } : {};
    };
  }

  // ── voice rules ──────────────────────────────────────────────────────────
  /** Loudness, pitch and periodicity of one short audio frame. */
  function analyseFrame(data, sampleRate) {
    const step = Math.max(1, Math.floor(sampleRate / 11025));
    const rate = sampleRate / step;
    const n = Math.floor(data.length / step);
    const x = new Float32Array(n);
    let mean = 0;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = 0; k < step; k++) v += data[i * step + k];
      x[i] = v / step;
      mean += x[i];
    }
    mean /= n;
    let power = 0;
    for (let i = 0; i < n; i++) { x[i] -= mean; power += x[i] * x[i]; }
    const rms = Math.sqrt(power / n);
    if (rms < CFG.MIN_RMS) return { rms, pitch: 0, clarity: 0 };

    const minLag = Math.floor(rate / 1500), maxLag = Math.min(Math.ceil(rate / 75), n >> 1);
    const corr = new Float32Array(maxLag + 2);
    for (let lag = minLag; lag <= maxLag + 1; lag++) {
      let ab = 0, aa = 0, bb = 0;
      for (let i = 0; i + lag < n; i++) {
        ab += x[i] * x[i + lag]; aa += x[i] * x[i]; bb += x[i + lag] * x[i + lag];
      }
      corr[lag] = ab / (Math.sqrt(aa * bb) || 1);
    }
    // Peaks only count after the correlation has dipped, which rejects rumble and hiss.
    let dipped = false, best = 0;
    const peaks = [];
    for (let lag = minLag + 1; lag <= maxLag; lag++) {
      if (corr[lag] < 0.2) dipped = true;
      if (dipped && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
        peaks.push(lag);
        best = Math.max(best, corr[lag]);
      }
    }
    const lag = peaks.find(p => corr[p] >= best * 0.9);
    const pitch = lag ? rate / lag : 0;
    // Above 400 Hz is a beep, ringtone or squeak, not a speaking voice.
    return { rms, pitch: pitch >= 75 && pitch <= 400 ? pitch : 0, clarity: lag ? corr[lag] : 0 };
  }

  function createVoiceJudge() {
    const window_ = [], levels = [];
    let quietUntil = 0;
    /** frame: result of analyseFrame → true when a warning is due */
    return function judge(frame, now) {
      levels.push(frame.rms);
      if (levels.length > 200) levels.shift();
      const floor = Math.min(0.05, [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.1)]);
      const voiced = frame.pitch > 0 && frame.clarity >= CFG.CLARITY &&
        frame.rms >= Math.max(CFG.MIN_RMS, floor * CFG.FLOOR_FACTOR);
      window_.push({ t: now, pitch: voiced ? frame.pitch : 0 });
      while (window_.length && now - window_[0].t > CFG.WINDOW_MS) window_.shift();
      if (now < quietUntil) return false;
      const pitches = window_.filter(f => f.pitch).map(f => f.pitch);
      if (pitches.length * CFG.FRAME_MS < CFG.SPEECH_MS) return false;
      const avg = pitches.reduce((a, b) => a + b, 0) / pitches.length;
      const spread = Math.sqrt(pitches.reduce((a, p) => a + (p - avg) ** 2, 0) / pitches.length) / avg;
      if (spread < CFG.PITCH_SPREAD) return false;
      window_.length = 0;
      quietUntil = now + CFG.VOICE_COOLDOWN_MS;
      return true;
    };
  }

  // ── browser wiring ───────────────────────────────────────────────────────
  const MODELS = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model/';

  async function loadFaceModels() {
    if (!root.faceapi) throw new Error('The proctoring tools did not load. Check your internet connection and reload.');
    await Promise.all([
      root.faceapi.nets.tinyFaceDetector.loadFromUri(MODELS),
      root.faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS),
    ]);
  }

  /** opts: {onWarn(reason), onHint(text), objectModel(): model|null, paused(): bool} */
  function camera(video, opts) {
    const judge = createCameraJudge();
    let busy = false, lastObject = 0, seen = '';
    const timer = setInterval(async () => {
      if (busy || document.hidden || video.readyState < 2 || (opts.paused && opts.paused())) return;
      busy = true;
      try {
        const api = root.faceapi;
        const found = await api.detectAllFaces(video, new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 }))
          .withFaceLandmarks(true);
        const faces = found.map(f => {
          const p = f.landmarks.positions, half = Math.abs(p[16].x - p[0].x) / 2;
          return {
            score: f.detection.score, height: f.detection.box.height,
            yaw: half > 5 ? (p[30].x - (p[16].x + p[0].x) / 2) / half : 0,
          };
        });
        const out = judge(faces, Date.now());
        if (out.warn) opts.onWarn(out.warn);
        else if (out.hint && opts.onHint) opts.onHint(out.hint);

        const model = opts.objectModel && opts.objectModel();
        if (model && Date.now() - lastObject > 2500) {
          lastObject = Date.now();
          const hit = (await model.detect(video)).find(o =>
            (o.class === 'cell phone' && o.score > 0.65) || (o.class === 'book' && o.score > 0.75));
          const name = hit ? hit.class : '';
          // Must be seen twice in a row: one odd frame is often a mistake.
          if (name && name === seen) { opts.onWarn(name === 'book' ? 'A book is visible' : 'A phone is visible'); seen = ''; }
          else seen = name;
        }
      } catch (e) { console.warn('[proctor] face check', e); }
      finally { busy = false; }
    }, 500);
    return { stop: () => clearInterval(timer) };
  }

  /** opts: {onWarn(reason), paused(): bool} */
  function voice(stream, ctx, opts) {
    const judge = createVoiceJudge();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (document.hidden || (opts.paused && opts.paused())) return;
      analyser.getFloatTimeDomainData(data);
      if (judge(analyseFrame(data, ctx.sampleRate), Date.now())) opts.onWarn('Talking detected near you');
    }, CFG.FRAME_MS);
    return { stop: () => { clearInterval(timer); source.disconnect(); } };
  }

  const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: false };

  const Proctor = { CFG, AUDIO, createCameraJudge, createVoiceJudge, analyseFrame, loadFaceModels, camera, voice };
  if (typeof module !== 'undefined' && module.exports) module.exports = Proctor;
  else root.Proctor = Proctor;
})(typeof window !== 'undefined' ? window : globalThis);
