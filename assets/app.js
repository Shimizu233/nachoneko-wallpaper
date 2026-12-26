(function () {
  "use strict";

  const ASSETS = window.__NACHO_ASSETS__;
  if (!ASSETS || !ASSETS.main || !ASSETS.star) {
    console.error("[NachoWallpaper] Missing window.__NACHO_ASSETS__ bundle (assets/textures.js).");
    return;
  }

  /* =========================================================================
     Calibrated baseline multipliers (so 100% = user's final sweet-spot preset!)
     From v2 screenshot: 70% / 130% / 95% / 100% / 100% / 110% / 35%
     ========================================================================= */
  const BASE = {
    parallax: 0.42,     // 0.60 * 0.70
    motion: 1.43,       // 1.10 * 1.30
    scale: 0.9975,      // 1.05 * 0.95
    clouds: 1.30,       // 1.30 * 1.00
    sparkles: 1.20,     // 1.20 * 1.00
    haloGlow: 1.98,     // 1.80 * 1.10
    cursorTrail: 0.525, // 1.50 * 0.35
  };

  /* Centralized defaults & live parameters (all sliders centered dead-middle at 100%) */
  const STORAGE_KEY = "nachoneko_cloud_wallpaper_v3";
  const DEFAULTS = {
    parallax: 1.0,    // 0 .. 2.0 (100% = calibrated 0.42x)
    motion: 1.0,      // 0 .. 2.0 (100% = calibrated 1.43x)
    scale: 1.0,       // 0.70 .. 1.30 (100% = calibrated 0.9975x)
    clouds: 1.0,      // 0 .. 2.0 (100% = calibrated 1.30x)
    sparkles: 1.0,    // 0 .. 2.0 (100% = calibrated 1.20x)
    haloGlow: 1.0,    // 0 .. 2.0 (100% = calibrated 1.98x)
    cursorTrail: 1.0, // 0 .. 2.0 (100% = calibrated 0.525x)
    sleepyZ: true,    // boolean
    earTwitch: true,  // boolean (auto ear twitch + petting/star click)
    fpsLimit: 0,      // 0 (native/unlimited default) | 60 | 30
  };
  const PARAMS = Object.assign({}, DEFAULTS);

  function effParallax() { return PARAMS.parallax * BASE.parallax; }
  function effMotion() { return PARAMS.motion * BASE.motion; }
  function effScale() { return PARAMS.scale * BASE.scale; }
  function effClouds() { return PARAMS.clouds * BASE.clouds; }
  function effSparkles() { return PARAMS.sparkles * BASE.sparkles; }
  function effHaloGlow() { return PARAMS.haloGlow * BASE.haloGlow; }
  function effTrail() { return PARAMS.cursorTrail * BASE.cursorTrail; }

  let isWE =
    typeof window.wallpaperRegisterAudioListener === "function" ||
    typeof window.wallpaperRequestRandomFileForProperty === "function" ||
    location.search.indexOf("we=1") >= 0;
  let weGeneralFps = 0;
  let isPaused = false;
  let panelOpen = false;
  let cornerHot = false;
  let cornerHideTimer = null;
  let consecutiveRenderErrors = 0;

  /* Verified UV rig coordinates (from debug_uv_grid.png + pixel measurements) */
  const RIG = {
    mainAspect: ASSETS.artAspect || (ASSETS.main.w / ASSETS.main.h),
    meshPad: 0.085,
    gridX: 96,
    gridY: 76,
    halo: {
      cx: 0.2921,
      cy: 0.2205,
      majPx: 213.5,
      minPx: 70.0,
      angleRad: (108.12 * Math.PI) / 180.0,
    },
    headCenter: { u: 0.440, v: 0.310 },
    faceGuard: { u: 0.462, v: 0.345 },
    sleepyZOrigin: { u: 0.492, v: 0.278 },
    upperEarPivot: { u: 0.382, v: 0.224 },
    lowerEarPivot: { u: 0.368, v: 0.285 },
    tailRoot: { u: 0.762, v: 0.525 },
    wingRoot: { u: 0.630, v: 0.275 },
    starBRUpper: { u: 0.9433, v: 0.7186 },
    starBRLower: { u: 0.8964, v: 0.8246 },
    pillowStars: [
      { u: 0.250, v: 0.435, phase: 0.7, size: 1.0 },
      { u: 0.922, v: 0.478, phase: 2.3, size: 0.85 },
      { u: 0.548, v: 0.242, phase: 4.1, size: 0.7 },
    ],
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clampNum(v, lo, hi, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  function setParam(key, rawValue, persist = false) {
    if (!(key in PARAMS)) return;
    let changedLayout = false;
    switch (key) {
      case "parallax":
        PARAMS.parallax = clampNum(rawValue, 0, 2.0, DEFAULTS.parallax);
        break;
      case "motion":
        PARAMS.motion = clampNum(rawValue, 0, 2.0, DEFAULTS.motion);
        break;
      case "scale": {
        const next = clampNum(rawValue, 0.70, 1.30, DEFAULTS.scale);
        if (Math.abs(next - PARAMS.scale) > 0.0005) changedLayout = true;
        PARAMS.scale = next;
        break;
      }
      case "clouds":
        PARAMS.clouds = clampNum(rawValue, 0, 2.0, DEFAULTS.clouds);
        break;
      case "sparkles":
        PARAMS.sparkles = clampNum(rawValue, 0, 2.0, DEFAULTS.sparkles);
        break;
      case "haloGlow":
        PARAMS.haloGlow = clampNum(rawValue, 0, 2.0, DEFAULTS.haloGlow);
        break;
      case "cursorTrail": {
        if (typeof rawValue === "boolean") {
          PARAMS.cursorTrail = rawValue ? 1.0 : 0.0;
        } else {
          PARAMS.cursorTrail = clampNum(rawValue, 0, 2.0, DEFAULTS.cursorTrail);
        }
        if (PARAMS.cursorTrail <= 0.001) trailParticles.length = 0;
        break;
      }
      case "sleepyZ":
        PARAMS.sleepyZ = !!rawValue;
        break;
      case "earTwitch":
        PARAMS.earTwitch = !!rawValue;
        break;
      case "fpsLimit": {
        const n = Number(rawValue);
        PARAMS.fpsLimit = (n === 0 || n === 30 || n === 60) ? n : DEFAULTS.fpsLimit;
        break;
      }
    }
    if (changedLayout && ready) resize();
    syncUI();
    if (persist && !isWE) saveLocalPrefs();
    if (ready && manualTime !== null) renderFrame(manualTime, 0);
  }

  function saveLocalPrefs() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(PARAMS));
    } catch (_) { /* ignore file:// storage restrictions */ }
  }

  function loadLocalPrefs() {
    if (isWE) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        for (const k in DEFAULTS) {
          if (k in obj) setParam(k, obj[k], false);
        }
      }
    } catch (_) { /* ignore */ }
  }

  function resetParams(persist = true) {
    for (const k in DEFAULTS) setParam(k, DEFAULTS[k], false);
    if (persist && !isWE) saveLocalPrefs();
  }

  /* =========================================================================
     Canvas setup (Single onscreen canvas, WE/CEF-safe, DPR capped <= 1.5)
     ========================================================================= */
  const stage = document.getElementById("stage");
  const ctx = stage.getContext("2d", { alpha: false });
  const glCanvas = document.createElement("canvas");

  let viewW = 1920;
  let viewH = 1080;
  let dpr = 1;
  let heroW = 1200;
  let heroH = 950;
  let heroCx = 960;
  let heroCy = 540;
  let heroScale = 1;

  let renderMode = "webgl";
  let ready = false;
  let frameCount = 0;

  let gl = null;
  let glProgram = null;
  let glTex = null;
  let glIndexCount = 0;
  let glUniforms = null;
  let glPosLoc = -1;
  let glUvLoc = -1;
  let glPosBuf = null;
  let glUvBuf = null;
  let glIdxBuf = null;

  const mainImg = new Image();
  const starImg = new Image();
  let mainLoaded = false;
  let starLoaded = false;

  /* Timing & integrated drift clock (prevents cloud/mote jumps when dragging motion slider!) */
  let manualTime = null;
  let elapsed = 0;
  let driftTime = 0;
  let lastNow = performance.now();
  let lastRenderTs = 0;
  let rafId = null;

  let targetMouseX = 0;
  let targetMouseY = 0;
  let mouseX = 0;
  let mouseY = 0;
  let lastPointerClientX = -999;
  let lastPointerClientY = -999;
  let cursorAccum = 0;

  /* Ear twitch events */
  let earTwitchState = {
    leftStart: -10,
    rightStart: -10,
    nextAutoTime: 3.4,
    autoRng: mulberry32(20261225),
  };

  /* Floating star interactive bounce */
  let starBounce = {
    start: -10,
    dir: 1,
    hovered: false,
  };

  const trailParticles = [];
  const puffParticles = [];
  const starHitbox = { x: 0, y: 0, r: 40 };

  /* =========================================================================
     Atmospheric particle pools (Clouds, Far Twinkles, Dream Motes)
     ========================================================================= */
  const clouds = (() => {
    const rng = mulberry32(88421);
    const items = [];
    const specs = [
      { x: 0.08, y: 0.22, s: 1.15, d: 0.16, spd: 0.0042, op: 0.78 },
      { x: 0.14, y: 0.78, s: 1.32, d: 0.16, spd: 0.0036, op: 0.74 },
      { x: 0.90, y: 0.20, s: 1.24, d: 0.16, spd: 0.0039, op: 0.76 },
      { x: 0.92, y: 0.76, s: 1.16, d: 0.16, spd: 0.0045, op: 0.72 },
      { x: 0.19, y: 0.52, s: 0.86, d: 0.28, spd: 0.0058, op: 0.64 },
      { x: 0.83, y: 0.46, s: 0.90, d: 0.28, spd: 0.0053, op: 0.66 },
      { x: 0.24, y: 0.13, s: 0.70, d: 0.24, spd: 0.0048, op: 0.58 },
      { x: 0.77, y: 0.89, s: 0.78, d: 0.26, spd: 0.0050, op: 0.60 },
    ];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const puffCount = 4 + Math.floor(rng() * 2);
      const puffs = [];
      for (let p = 0; p < puffCount; p++) {
        const u = (p / (puffCount - 1)) - 0.5;
        const arch = 1.0 - Math.abs(u) * 1.1;
        puffs.push({
          ox: u * 1.45 + (rng() - 0.5) * 0.14,
          oy: -arch * 0.22 + (rng() - 0.5) * 0.08,
          rx: 0.36 + arch * 0.22 + rng() * 0.08,
          ry: 0.28 + arch * 0.18 + rng() * 0.06,
        });
      }
      items.push({
        baseX: sp.x,
        baseY: sp.y,
        scale: sp.s,
        depth: sp.d,
        speed: sp.spd * (rng() > 0.5 ? 1 : 0.82),
        bobPhase: rng() * Math.PI * 2,
        bobAmp: 0.006 + rng() * 0.004,
        opacity: sp.op,
        puffs,
      });
    }
    return items;
  })();

  const farStars = (() => {
    const rng = mulberry32(41793);
    const palette = ["#ffe285", "#9bc4ff", "#ffb8d4", "#ffffff"];
    const items = [];
    for (let i = 0; i < 40; i++) {
      let x;
      const lane = rng();
      if (lane < 0.42) x = 0.02 + rng() * 0.27;
      else if (lane < 0.84) x = 0.71 + rng() * 0.27;
      else x = 0.26 + rng() * 0.48;
      let y = 0.05 + rng() * 0.90;
      if (x > 0.32 && x < 0.68 && y > 0.14 && y < 0.88) {
        y = rng() > 0.5 ? 0.04 + rng() * 0.09 : 0.89 + rng() * 0.08;
      }
      items.push({
        x,
        y,
        size: 5.5 + rng() * 9.5,
        kind: rng() < 0.64 ? "star" : "dot",
        color: palette[Math.floor(rng() * palette.length)],
        phase: rng() * Math.PI * 2,
        freq: 0.55 + rng() * 0.95,
        depth: 0.22 + rng() * 0.16,
        rot: (rng() - 0.5) * 0.35,
      });
    }
    return items;
  })();

  const dreamMotes = (() => {
    const rng = mulberry32(99317);
    const palette = [
      "rgba(255,255,255,0.88)",
      "rgba(182,216,255,0.72)",
      "rgba(255,232,148,0.76)",
      "rgba(255,198,222,0.70)",
    ];
    const items = [];
    for (let i = 0; i < 18; i++) {
      const x = i % 2 === 0 ? 0.03 + rng() * 0.25 : 0.72 + rng() * 0.25;
      items.push({
        x,
        y: rng(),
        r: 3.4 + rng() * 5.8,
        vy: 0.008 + rng() * 0.011,
        swayAmp: 0.006 + rng() * 0.010,
        swayFreq: 0.35 + rng() * 0.45,
        phase: rng() * Math.PI * 2,
        color: palette[i % palette.length],
        depth: 1.18 + rng() * 0.28,
        ring: rng() < 0.38,
      });
    }
    return items;
  })();

  /* =========================================================================
     WebGL1 Shaders (Live2D-style volumetric depth + organic part rigs)
     ========================================================================= */
  const VERT_SRC = `
    attribute vec2 a_pos;
    attribute vec2 a_uv;

    uniform float u_time;
    uniform float u_aspect;
    uniform vec2 u_mouse;
    uniform float u_parallax;
    uniform float u_motion;
    uniform float u_breath;
    uniform float u_leftEar;
    uniform float u_rightEar;
    uniform float u_pad;
    uniform float u_heroTilt;

    varying vec2 v_uv;

    float gauss(vec2 p, vec2 c, vec2 r) {
      vec2 d = (p - c) / r;
      return exp(-dot(d, d));
    }

    vec2 rotateAround(vec2 p, vec2 pivot, float angle) {
      vec2 d = p - pivot;
      d.x *= u_aspect;
      float ca = cos(angle);
      float sa = sin(angle);
      vec2 rd = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
      rd.x /= u_aspect;
      return pivot + rd;
    }

    void main() {
      v_uv = a_uv;
      vec2 uv = a_uv;
      vec2 disp = vec2(0.0);

      float t = u_time;
      float mot = u_motion;

      // Rigid face protection mask so eyes, blush, nose & mouth NEVER warp
      float faceGuard = gauss(uv, vec2(0.462, 0.345), vec2(0.068, 0.064));
      float freeFace = 1.0 - smoothstep(0.15, 0.85, faceGuard);

      // Gentle asymmetric sleep breathing curve (soft inhale, relaxed exhale)
      float bp = fract(t / 4.2);
      float breathWave = pow(sin(bp * 3.14159265), 1.45) - 0.38;
      float breathAmt = breathWave * u_breath;

      // 1. Sleeping breathing (torso + blue cat plushie expand gently; pillow subtly cushions)
      float torsoMask = gauss(uv, vec2(0.558, 0.438), vec2(0.112, 0.125)) * freeFace;
      vec2 fromTorso = uv - vec2(0.555, 0.455);
      disp += fromTorso * (0.024 * breathAmt * torsoMask);
      disp.y -= 0.0042 * breathAmt * torsoMask;

      float pillowMask = gauss(uv, vec2(0.510, 0.560), vec2(0.240, 0.165))
                       * (1.0 - smoothstep(0.35, 0.85, torsoMask));
      disp.y += 0.0038 * breathAmt * pillowMask;

      float headMask = gauss(uv, vec2(0.440, 0.312), vec2(0.095, 0.105));
      disp.y -= 0.0030 * breathAmt * headMask;
      vec2 headRot = rotateAround(uv, vec2(0.450, 0.380), 0.009 * mot * sin(t * 1.49 - 0.4)) - uv;
      disp += headRot * headMask;

      // 2. Cat Ear Twitch
      vec2 upPivot = vec2(0.382, 0.224);
      vec2 upDir = uv - upPivot;
      float upAlong = clamp(dot(upDir, normalize(vec2(-0.22, -0.97))) / 0.075, 0.0, 1.0);
      float upEarMask = smoothstep(0.0, 0.35, upAlong) * gauss(uv, vec2(0.372, 0.186), vec2(0.044, 0.048));
      vec2 upRot = rotateAround(uv, upPivot, u_rightEar) - uv;
      disp += upRot * upEarMask;

      vec2 loPivot = vec2(0.368, 0.285);
      vec2 loDir = uv - loPivot;
      float loAlong = clamp(dot(loDir, normalize(vec2(-0.68, 0.73))) / 0.075, 0.0, 1.0);
      float loEarMask = smoothstep(0.0, 0.35, loAlong) * gauss(uv, vec2(0.340, 0.308), vec2(0.042, 0.046));
      vec2 loRot = rotateAround(uv, loPivot, u_leftEar) - uv;
      disp += loRot * loEarMask;

      // 3. Cat tail lazy sleep-swish
      vec2 tailPivot = vec2(0.762, 0.525);
      float tailAlong = clamp((uv.y - tailPivot.y) / 0.135, 0.0, 1.0);
      float tailBand = smoothstep(0.0, 0.22, tailAlong) * gauss(uv, vec2(0.774, 0.600), vec2(0.056, 0.105));
      float tailAng = mot * (0.155 * sin(t * 1.61) + 0.038 * sin(t * 2.57 + 0.8));
      vec2 tailRot = rotateAround(uv, tailPivot, tailAng) - uv;
      disp += tailRot * tailBand;

      // 4. Upper-right flowing hair tips breeze
      float hairReach = smoothstep(0.495, 0.675, uv.x);
      float hairMask = hairReach * gauss(uv, vec2(0.612, 0.240), vec2(0.115, 0.088)) * freeFace;
      disp.x += mot * 0.0052 * sin(t * 1.87 - uv.x * 11.0 + uv.y * 5.0) * hairMask;
      disp.y += mot * 0.0068 * sin(t * 1.43 - uv.x * 9.5) * hairMask;

      float leftLockReach = smoothstep(0.405, 0.495, uv.y);
      float leftLockMask = leftLockReach * gauss(uv, vec2(0.415, 0.455), vec2(0.048, 0.068)) * freeFace;
      disp.x += mot * 0.0046 * sin(t * 1.71 + uv.y * 12.0) * leftLockMask;
      disp.y += mot * 0.0018 * cos(t * 1.33) * leftLockMask;

      // 5. White angel wing gentle flutter
      vec2 wingPivot = vec2(0.630, 0.275);
      float wingReach = smoothstep(0.618, 0.690, uv.x);
      float wingMask = wingReach * gauss(uv, vec2(0.672, 0.270), vec2(0.058, 0.072));
      float wingAng = mot * (0.078 * sin(t * 1.49 - 0.55) + 0.032 * breathAmt);
      vec2 wingRot = rotateAround(uv, wingPivot, wingAng) - uv;
      disp += wingRot * wingMask;

      // 6. Dress scalloped hem & paw-ribbon gentle wave
      float hemMask = gauss(uv, vec2(0.745, 0.435), vec2(0.155, 0.095))
                    * smoothstep(0.565, 0.660, uv.x)
                    * (1.0 - smoothstep(0.25, 0.85, tailBand));
      disp.y += mot * 0.0038 * sin(t * 1.93 + uv.x * 14.0) * hemMask;
      disp.x += mot * 0.0016 * cos(t * 1.52 + uv.y * 9.0) * hemMask;

      // 7. Golden halo independent levitation
      float haloMask = gauss(uv, vec2(0.2921, 0.2205), vec2(0.078, 0.138))
                     * (1.0 - smoothstep(0.15, 0.80, gauss(uv, vec2(0.395, 0.245), vec2(0.058, 0.088))));
      float haloBobY = mot * (0.0074 * sin(t * 1.29 + 1.15));
      float haloBobX = mot * (0.0020 * sin(t * 0.87 + 0.40));
      float haloTilt = mot * (0.036 * sin(t * 1.07 + 0.70));
      vec2 haloRot = rotateAround(uv, vec2(0.2921, 0.2205), haloTilt) - uv;
      disp += (vec2(haloBobX, haloBobY) + haloRot) * haloMask;

      // 8. Upper-right blue ribbon bow & trailing ends
      float bowMask = gauss(uv, vec2(0.840, 0.145), vec2(0.085, 0.085));
      disp.y += mot * 0.0044 * sin(t * 1.77 - uv.x * 8.0) * bowMask;
      float ribbonTipMask = gauss(uv, vec2(0.920, 0.225), vec2(0.075, 0.105)) * smoothstep(0.84, 0.94, uv.x);
      disp.x += mot * 0.0070 * sin(t * 2.17 + uv.y * 14.0) * ribbonTipMask;
      disp.y += mot * 0.0062 * cos(t * 1.83 + uv.x * 10.0) * ribbonTipMask;
      float topArchMask = gauss(uv, vec2(0.690, 0.092), vec2(0.140, 0.045));
      disp.y += mot * 0.0036 * sin(t * 1.63 + uv.x * 10.0) * topArchMask;

      float leftStrapMask = gauss(uv, vec2(0.045, 0.440), vec2(0.068, 0.155));
      disp.x += mot * 0.0042 * sin(t * 1.54 + uv.y * 9.0) * leftStrapMask;
      disp.y += mot * 0.0028 * cos(t * 1.31 + uv.y * 6.0) * leftStrapMask;

      // 9. Bottom-left NACHONEKO charm chain cascading buoyant wave
      float keysMask = smoothstep(0.57, 0.69, uv.y) * smoothstep(0.60, 0.48, uv.x);
      float keyWave = sin(t * 1.57 - uv.x * 9.5 + uv.y * 2.2);
      disp.y += mot * 0.0048 * keyWave * keysMask;
      disp.x += mot * 0.0014 * cos(t * 1.23 - uv.x * 7.0) * keysMask;

      // 10. Big blue cat cushion (- ... -)
      float cushMask = gauss(uv, vec2(0.355, 0.600), vec2(0.135, 0.115));
      vec2 fromCush = uv - vec2(0.355, 0.605);
      disp += fromCush * (0.015 * sin(t * 1.52 + 0.9) * mot * cushMask);

      // 11. Dangling white-socked feet & foot cloud puff
      float feetMask = gauss(uv, vec2(0.625, 0.720), vec2(0.095, 0.130)) * smoothstep(0.56, 0.64, uv.y);
      disp.x += mot * 0.0036 * sin(t * 1.38 + 1.5) * feetMask;
      disp.y += mot * 0.0032 * cos(t * 1.19 + 0.5) * feetMask;

      // 12. Bottom-right yellow star charms
      float brStarsMask = gauss(uv, vec2(0.918, 0.775), vec2(0.085, 0.115));
      disp.y += mot * 0.0056 * sin(t * 1.98 + 0.3) * brStarsMask;
      disp.x += mot * 0.0022 * cos(t * 1.44 + 0.8) * brStarsMask;

      // 13. Smooth 2.5D Volumetric Depth Parallax
      float depth = 0.38;
      depth = mix(depth, 0.16, smoothstep(0.15, 0.75, bowMask + topArchMask + ribbonTipMask));
      depth = mix(depth, 0.60, clamp(keysMask * 0.8 + brStarsMask * 0.9, 0.0, 1.0));
      depth = mix(depth, 0.68, smoothstep(0.15, 0.80, cushMask));
      depth = mix(depth, 0.84, clamp(headMask * 0.95 + torsoMask * 0.7 + tailBand * 0.6 + feetMask * 0.55, 0.0, 1.0));
      depth = mix(depth, 0.98, clamp(haloMask * 0.92 + gauss(uv, vec2(0.568, 0.425), vec2(0.075, 0.092)) * 0.92, 0.0, 1.0));

      float zDelta = depth - 0.50;
      disp.x += (u_mouse.x * u_parallax) * zDelta * 0.022;
      disp.y += (u_mouse.y * u_parallax) * zDelta * 0.018;

      vec2 displacedUv = uv + disp;
      vec2 centered = displacedUv - vec2(0.5);
      centered.x *= u_aspect;
      float ct = cos(u_heroTilt);
      float st = sin(u_heroTilt);
      vec2 rc = vec2(centered.x * ct - centered.y * st, centered.x * st + centered.y * ct);
      rc.x /= u_aspect;

      vec2 finalUv = rc + vec2(0.5);
      float invSpan = 1.0 / (1.0 + 2.0 * u_pad);
      vec2 ndc = vec2(
        (finalUv.x * 2.0 - 1.0) * invSpan,
        (1.0 - finalUv.y * 2.0) * invSpan
      );

      gl_Position = vec4(ndc, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;
    uniform sampler2D u_tex;
    varying vec2 v_uv;

    void main() {
      gl_FragColor = texture2D(u_tex, v_uv);
    }
  `;

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error("[NachoWallpaper] Shader compile error:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function initWebGL() {
    try {
      gl = glCanvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        preserveDrawingBuffer: false,
      }) || glCanvas.getContext("experimental-webgl", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
      });
      if (!gl) return false;

      const vs = compileShader(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return false;

      glProgram = gl.createProgram();
      gl.attachShader(glProgram, vs);
      gl.attachShader(glProgram, fs);
      gl.linkProgram(glProgram);
      if (!gl.getProgramParameter(glProgram, gl.LINK_STATUS)) {
        console.error("[NachoWallpaper] Program link error:", gl.getProgramInfoLog(glProgram));
        return false;
      }

      gl.useProgram(glProgram);
      glPosLoc = gl.getAttribLocation(glProgram, "a_pos");
      glUvLoc = gl.getAttribLocation(glProgram, "a_uv");

      glUniforms = {
        time: gl.getUniformLocation(glProgram, "u_time"),
        aspect: gl.getUniformLocation(glProgram, "u_aspect"),
        mouse: gl.getUniformLocation(glProgram, "u_mouse"),
        parallax: gl.getUniformLocation(glProgram, "u_parallax"),
        motion: gl.getUniformLocation(glProgram, "u_motion"),
        breath: gl.getUniformLocation(glProgram, "u_breath"),
        leftEar: gl.getUniformLocation(glProgram, "u_leftEar"),
        rightEar: gl.getUniformLocation(glProgram, "u_rightEar"),
        pad: gl.getUniformLocation(glProgram, "u_pad"),
        heroTilt: gl.getUniformLocation(glProgram, "u_heroTilt"),
        tex: gl.getUniformLocation(glProgram, "u_tex"),
      };

      const nx = RIG.gridX;
      const ny = RIG.gridY;
      const posArr = new Float32Array((nx + 1) * (ny + 1) * 2);
      const uvArr = new Float32Array((nx + 1) * (ny + 1) * 2);
      let k = 0;
      for (let j = 0; j <= ny; j++) {
        const v = j / ny;
        for (let i = 0; i <= nx; i++) {
          const u = i / nx;
          posArr[k] = u * 2.0 - 1.0;
          posArr[k + 1] = 1.0 - v * 2.0;
          uvArr[k] = u;
          uvArr[k + 1] = v;
          k += 2;
        }
      }
      const indices = new Uint16Array(nx * ny * 6);
      let m = 0;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i;
          const b = a + 1;
          const c = a + (nx + 1);
          const d = c + 1;
          indices[m++] = a;
          indices[m++] = c;
          indices[m++] = b;
          indices[m++] = b;
          indices[m++] = c;
          indices[m++] = d;
        }
      }
      glIndexCount = indices.length;

      glPosBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, glPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(glPosLoc);
      gl.vertexAttribPointer(glPosLoc, 2, gl.FLOAT, false, 0, 0);

      glUvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, glUvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, uvArr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(glUvLoc);
      gl.vertexAttribPointer(glUvLoc, 2, gl.FLOAT, false, 0, 0);

      glIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, glIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

      glTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mainImg);
      gl.uniform1i(glUniforms.tex, 0);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);

      return true;
    } catch (err) {
      console.warn("[NachoWallpaper] WebGL1 init failed, using Canvas2D fallback:", err);
      return false;
    }
  }

  glCanvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    renderMode = "2d";
  });

  glCanvas.addEventListener("webglcontextrestored", () => {
    if (mainLoaded && initWebGL()) {
      renderMode = "webgl";
      resize();
    }
  });

  /* =========================================================================
     Layout & Resize
     ========================================================================= */
  function resize() {
    const cw = Math.max(window.innerWidth || 1, 1);
    const ch = Math.max(window.innerHeight || 1, 1);
    const rawDpr = Math.min(window.devicePixelRatio || 1, isWE ? 1.25 : 1.5);
    const maxDim = 3840;
    const scaleCap = Math.min(1, maxDim / Math.max(cw * rawDpr, ch * rawDpr));
    dpr = rawDpr * scaleCap;

    viewW = Math.round(cw * dpr);
    viewH = Math.round(ch * dpr);
    if (stage.width !== viewW || stage.height !== viewH) {
      stage.width = viewW;
      stage.height = viewH;
    }

    const baseTargetH = viewH * 0.84;
    const baseTargetW = viewW * 0.86;
    const baseScale = Math.min(baseTargetH / ASSETS.main.h, baseTargetW / ASSETS.main.w);
    heroScale = baseScale * effScale();
    heroW = ASSETS.main.w * heroScale;
    heroH = ASSETS.main.h * heroScale;
    heroCx = viewW * 0.5;
    heroCy = viewH * 0.5;

    const padFactor = 1 + 2 * RIG.meshPad;
    const glW = Math.min(Math.round(heroW * padFactor), 3200);
    const glH = Math.min(Math.round(heroH * padFactor), 2600);
    if (glCanvas.width !== Math.max(glW, 1) || glCanvas.height !== Math.max(glH, 1)) {
      glCanvas.width = Math.max(glW, 1);
      glCanvas.height = Math.max(glH, 1);
    }
    if (gl && renderMode === "webgl") {
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    }
  }

  window.addEventListener("resize", resize);

  /* =========================================================================
     Helper Drawing Functions
     ========================================================================= */
  function drawFourPointStar(x, y, r, rot, fill, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    const inner = r * 0.30;
    for (let i = 0; i < 4; i++) {
      const a0 = (i * Math.PI) / 2;
      const a1 = a0 + Math.PI / 4;
      const px = Math.cos(a0) * r;
      const py = Math.sin(a0) * r;
      const qx = Math.cos(a1) * inner;
      const qy = Math.sin(a1) * inner;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.quadraticCurveTo(0, 0, px, py);
      ctx.quadraticCurveTo(0, 0, qx, qy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCrispFourGlint(x, y, r, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.25);
    grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
    grad.addColorStop(0.32, "rgba(255, 234, 148, 0.82)");
    grad.addColorStop(1, "rgba(255, 234, 148, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 252, 230, 0.98)";
    ctx.beginPath();
    const w = r * 0.16;
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(w, -w, r, 0);
    ctx.quadraticCurveTo(w, w, 0, r);
    ctx.quadraticCurveTo(-w, w, -r, 0);
    ctx.quadraticCurveTo(-w, -w, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHeart(x, y, size, rot, fill, stroke, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.35);
    ctx.bezierCurveTo(-size * 0.95, -size * 0.35, -size * 0.55, -size * 1.05, 0, -size * 0.42);
    ctx.bezierCurveTo(size * 0.55, -size * 1.05, size * 0.95, -size * 0.35, 0, size * 0.35);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.2, size * 0.14);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPastelCloud(c, t, dTime, pxNorm, pyNorm, cloudMult, mot) {
    // Use integrated driftTime (never t * motion!) so dragging motion slider NEVER causes speed bursts or jumps
    const drift = ((c.baseX + dTime * c.speed) % 1.36) - 0.18;
    const bob = Math.sin(t * 0.65 + c.bobPhase) * c.bobAmp * mot;
    // Gently scale cloud size above 100% slider so 100%..150% remains visibly expressive
    const extraSize = 1.0 + Math.max(0, PARAMS.clouds - 1.0) * 0.18;
    const unit = viewH * 0.095 * c.scale * extraSize;
    const cx = drift * viewW + pxNorm * viewW * 0.018 * c.depth * 3.0;
    const cy = (c.baseY + bob) * viewH + pyNorm * viewH * 0.018 * c.depth * 3.0;
    const alpha = Math.min(1.0, c.opacity * cloudMult);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha;

    ctx.fillStyle = "#dcebff";
    ctx.beginPath();
    for (let i = 0; i < c.puffs.length; i++) {
      const p = c.puffs[i];
      ctx.moveTo(p.ox * unit + p.rx * unit, p.oy * unit + unit * 0.10);
      ctx.ellipse(p.ox * unit, p.oy * unit + unit * 0.10, p.rx * unit, p.ry * unit * 0.92, 0, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    for (let i = 0; i < c.puffs.length; i++) {
      const p = c.puffs[i];
      ctx.moveTo(p.ox * unit + p.rx * unit, p.oy * unit);
      ctx.ellipse(p.ox * unit, p.oy * unit, p.rx * unit, p.ry * unit, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  function evalEarTwitch(age, sign) {
    if (age < 0 || age > 0.60) return 0;
    return sign * 0.165 * Math.sin(age * 27.0) * Math.exp(-age * 7.8);
  }

  function uvToScreen(u, v, heroState) {
    const lx = (u - 0.5) * heroW;
    const ly = (v - 0.5) * heroH;
    const ct = Math.cos(heroState.tilt);
    const st = Math.sin(heroState.tilt);
    return {
      x: heroState.cx + lx * ct - ly * st,
      y: heroState.cy + lx * st + ly * ct,
    };
  }

  function updateAutoEarTwitch(t) {
    if (!PARAMS.earTwitch || manualTime !== null) return;
    if (t >= earTwitchState.nextAutoTime) {
      const pick = earTwitchState.autoRng();
      if (pick < 0.44) {
        earTwitchState.leftStart = t;
      } else if (pick < 0.88) {
        earTwitchState.rightStart = t;
      } else {
        earTwitchState.leftStart = t;
        earTwitchState.rightStart = t + 0.12;
      }
      earTwitchState.nextAutoTime = t + 4.2 + earTwitchState.autoRng() * 4.2;
    }
  }

  function drawSleepyZs(t, heroState, par) {
    if (!PARAMS.sleepyZ) return;
    const period = 3.2;
    const slots = 3;
    const origin = uvToScreen(RIG.sleepyZOrigin.u, RIG.sleepyZOrigin.v, heroState);
    const pShiftX = mouseX * par * (0.84 - 0.5) * 0.022 * heroW;
    const pShiftY = mouseY * par * (0.84 - 0.5) * 0.018 * heroH;
    const ox = origin.x + pShiftX;
    const oy = origin.y + pShiftY;

    const baseSize = heroH * 0.036;
    for (let i = 0; i < slots; i++) {
      const life = ((t / period) + i / slots) % 1.0;
      const fadeIn = Math.min(1, life / 0.16);
      const fadeOut = Math.min(1, (1 - life) / 0.28);
      const alpha = fadeIn * fadeOut * 0.90;
      if (alpha <= 0.02) continue;

      const rise = life * heroH * 0.205;
      const driftX = life * heroH * 0.048 + Math.sin(life * Math.PI * 2.1 + i * 1.7) * heroH * 0.020;
      const scale = 0.64 + life * 0.74;
      const rot = 0.08 + Math.sin(life * Math.PI * 2.0 + i) * 0.12;
      const ch = i % 2 === 0 ? "z" : "Z";
      const fontSize = Math.round(baseSize * scale);

      ctx.save();
      ctx.translate(ox + driftX, oy - rise);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px "Quicksand", "Nunito", "Segoe UI Rounded", "Arial Rounded MT Bold", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(2.8, fontSize * 0.20);
      ctx.strokeStyle = "#82a5de";
      ctx.strokeText(ch, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }

  function getHaloTransform(t, heroState, mot, par, halo) {
    const haloBobY = mot * (0.0074 * Math.sin(t * 1.29 + 1.15));
    const haloBobX = mot * (0.0020 * Math.sin(t * 0.87 + 0.40));
    const haloTilt = mot * (0.036 * Math.sin(t * 1.07 + 0.70));

    const pShiftX = mouseX * par * (0.98 - 0.5) * 0.022 * heroW;
    const pShiftY = mouseY * par * (0.98 - 0.5) * 0.018 * heroH;
    const center = uvToScreen(RIG.halo.cx + haloBobX, RIG.halo.cy + haloBobY, heroState);
    return {
      cx: center.x + pShiftX,
      cy: center.y + pShiftY,
      majR: RIG.halo.majPx * heroScale * 0.96,
      minR: RIG.halo.minPx * heroScale * 0.98,
      angle: RIG.halo.angleRad + haloTilt + heroState.tilt,
      strength: (0.76 + 0.24 * Math.sin(t * 1.85)) * halo,
    };
  }

  function drawHaloAura(t, heroState, mot, par, halo) {
    if (halo <= 0.01) return;
    const h = getHaloTransform(t, heroState, mot, par, halo);
    ctx.save();
    ctx.translate(h.cx, h.cy);
    ctx.rotate(h.angle);
    ctx.scale(1, h.minR / h.majR);
    const outerMult = 1.55 + Math.max(0, PARAMS.haloGlow - 1.0) * 0.22;
    const grad = ctx.createRadialGradient(0, 0, h.majR * 0.42, 0, 0, h.majR * outerMult);
    grad.addColorStop(0, "rgba(255, 245, 190, 0)");
    grad.addColorStop(0.55, `rgba(255, 244, 185, ${Math.min(0.84, 0.34 * h.strength).toFixed(3)})`);
    grad.addColorStop(1, "rgba(255, 244, 185, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, h.majR * outerMult, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHaloGlint(t, heroState, mot, par, halo) {
    if (halo <= 0.01) return;
    const h = getHaloTransform(t, heroState, mot, par, halo);
    const orbit = t * 1.08 + 0.35;
    const ex = Math.cos(orbit) * h.majR;
    const ey = Math.sin(orbit) * h.minR;
    const ca = Math.cos(h.angle);
    const sa = Math.sin(h.angle);
    const gx = h.cx + ex * ca - ey * sa;
    const gy = h.cy + ex * sa + ey * ca;
    const glintAlpha = Math.min(1, (0.65 + 0.35 * Math.pow(Math.max(0, Math.sin(orbit * 2.0 + 0.8)), 2)) * h.strength);
    const sizeBoost = 1.0 + Math.max(0, PARAMS.haloGlow - 1.0) * 0.18;
    drawCrispFourGlint(gx, gy, heroH * 0.036 * sizeBoost * (0.80 + 0.25 * glintAlpha), glintAlpha * 0.96);
  }

  function drawFloatingStar(t, heroState, mot, par, sp) {
    if (!starLoaded) return;
    const baseW = heroW * ASSETS.star.relScale;
    const baseH = baseW * (ASSETS.star.h / ASSETS.star.w);

    const bobX = mot * Math.sin(t * 0.97 + 1.4) * heroH * 0.008;
    const bobY = mot * Math.sin(t * 1.48 + 0.5) * heroH * 0.016;
    const rock = mot * Math.sin(t * 1.18 + 2.1) * 0.11;

    const bAge = t - starBounce.start;
    let extraSpin = 0;
    let extraScale = 1.0;
    let extraY = 0;
    if (bAge >= 0 && bAge < 0.85) {
      const decay = Math.exp(-bAge * 4.5);
      extraSpin = starBounce.dir * (1 - decay) * Math.PI * 2;
      extraScale = 1 + 0.20 * Math.sin(bAge * 18.0) * decay;
      extraY = -Math.sin(Math.min(1, bAge / 0.35) * Math.PI) * heroH * 0.028 * decay;
    } else if (starBounce.hovered && PARAMS.earTwitch) {
      extraScale = 1.08;
    }

    const stX = heroState.cx
      + ASSETS.star.relX * heroW
      + mouseX * par * (viewW * 0.0065)
      + bobX;
    const stY = heroState.cy
      + ASSETS.star.relY * heroH
      + mouseY * par * (viewH * 0.0080)
      + bobY + extraY;

    starHitbox.x = stX;
    starHitbox.y = stY;
    starHitbox.r = baseW * 0.56;

    const auraR = baseW * 0.85;
    const aura = ctx.createRadialGradient(stX, stY, auraR * 0.1, stX, stY, auraR);
    aura.addColorStop(0, `rgba(255, 255, 255, ${(0.55 * (0.8 + 0.2 * Math.sin(t * 2.1))).toFixed(3)})`);
    aura.addColorStop(0.55, "rgba(255, 246, 205, 0.22)");
    aura.addColorStop(1, "rgba(255, 246, 205, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(stX, stY, auraR, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(stX, stY);
    ctx.rotate(rock + extraSpin);
    ctx.scale(extraScale, extraScale);
    ctx.drawImage(starImg, -baseW * 0.5, -baseH * 0.5, baseW, baseH);
    ctx.restore();

    const sg = Math.pow(Math.max(0, Math.sin(t * 2.15 + 0.9)), 6) * Math.min(1.5, sp);
    if (sg > 0.05) {
      drawCrispFourGlint(stX - baseW * 0.24, stY - baseH * 0.22, baseW * 0.16, Math.min(1, sg * 0.85));
    }
  }

  /* =========================================================================
     Vivid Adjustable Cursor Sparkle Trail (default 100% = ~1.5x previous)
     ========================================================================= */
  function spawnTrailSparkle(clientX, clientY) {
    const tr = effTrail();
    if (tr <= 0.01) return;
    const maxPool = Math.min(110, Math.round(48 * tr));
    if (trailParticles.length >= maxPool) return;

    // Richer pastel-gem palette so sparkles pop cleanly against #EDF6FF
    const palette = [
      { fill: "#ffd55c", glow: "rgba(255, 213, 92, 0.48)" },
      { fill: "#ff9bc7", glow: "rgba(255, 155, 199, 0.45)" },
      { fill: "#7db3ff", glow: "rgba(125, 179, 255, 0.46)" },
      { fill: "#bfa2ff", glow: "rgba(191, 162, 255, 0.42)" },
      { fill: "#ffe999", glow: "rgba(255, 233, 153, 0.50)" },
    ];
    const sizeScale = 0.78 + 0.34 * tr; // ~1.29x at default 100%, ~1.80x at 200%
    const count = (tr >= 1.25 && Math.random() < Math.min(0.85, (tr - 1.0) * 0.65)) ? 2 : 1;

    for (let c = 0; c < count; c++) {
      if (trailParticles.length >= maxPool) break;
      const tone = palette[Math.floor(Math.random() * palette.length)];
      const spread = c === 0 ? 5 : 14;
      trailParticles.push({
        x: (clientX + (Math.random() - 0.5) * spread) * dpr,
        y: (clientY + (Math.random() - 0.5) * spread) * dpr,
        vx: (Math.random() - 0.5) * 34 * dpr,
        vy: (-18 - Math.random() * 28) * dpr,
        size: (6.2 + Math.random() * 7.8) * dpr * sizeScale * (c === 0 ? 1.0 : 0.68),
        life: 0,
        maxLife: 0.78 + Math.random() * 0.40,
        color: tone.fill,
        glow: tone.glow,
        rot: Math.random() * Math.PI,
        kind: (c === 0 || Math.random() < 0.74) ? "star" : "dot",
        intensity: Math.min(1.0, 0.72 + 0.22 * tr),
      });
    }
  }

  function spawnPetPuff(x, y) {
    const colors = ["#ffd3e6", "#fff1ad", "#cfe3ff", "#ffffff"];
    for (let i = 0; i < 8; i++) {
      const ang = -Math.PI * 0.88 + (i / 7) * Math.PI * 0.76 + (Math.random() - 0.5) * 0.2;
      const spd = (55 + Math.random() * 65) * dpr;
      puffParticles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20 * dpr,
        size: (8 + Math.random() * 8) * dpr,
        life: 0,
        maxLife: 0.85 + Math.random() * 0.40,
        color: colors[i % colors.length],
        rot: (Math.random() - 0.5) * 0.5,
        kind: i % 3 === 0 ? "heart" : "star",
      });
    }
  }

  function updateAndDrawEphemeral(dt) {
    for (let i = trailParticles.length - 1; i >= 0; i--) {
      const p = trailParticles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        trailParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.95;
      const u = p.life / p.maxLife;
      const alpha = (1 - u) * Math.min(1, (u + 0.06) / 0.12) * p.intensity;
      const sz = p.size * (0.86 + Math.sin(Math.min(1, u * 1.5) * Math.PI * 0.5) * 0.34);

      if (p.kind === "star") {
        // Soft pastel glow halo + crisp 4-point star + bright white center glint
        ctx.save();
        ctx.globalAlpha = alpha * 0.85;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, sz * 1.25);
        g.addColorStop(0, p.glow);
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 1.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        drawFourPointStar(p.x, p.y, sz, p.rot + u * 1.5, p.color, alpha);
        drawFourPointStar(p.x, p.y, sz * 0.46, p.rot + u * 1.5, "#ffffff", alpha * 0.92);
      } else {
        ctx.save();
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    for (let i = puffParticles.length - 1; i >= 0; i--) {
      const p = puffParticles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        puffParticles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 45 * dpr * dt;
      p.vx *= 0.96;
      const u = p.life / p.maxLife;
      const alpha = (1 - u) * Math.min(1, u / 0.12) * 0.95;
      const sz = p.size * (0.75 + Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5) * 0.45);
      if (p.kind === "heart") {
        drawHeart(p.x, p.y, sz, p.rot + u * 0.3, p.color, "#93b2e3", alpha);
      } else {
        drawFourPointStar(p.x, p.y, sz, p.rot + u * 1.6, p.color, alpha);
      }
    }
  }

  /* =========================================================================
     Main Frame Renderer
     ========================================================================= */
  function renderFrame(t, dt) {
    if (!ready) return;
    try {
      const par = effParallax();
      const mot = effMotion();
      const cld = effClouds();
      const sp = effSparkles();
      const halo = effHaloGlow();

      ctx.fillStyle = ASSETS.bgHex || "#edf6ff";
      ctx.fillRect(0, 0, viewW, viewH);

      const auraPulse = 0.85 + 0.15 * Math.sin(t * 0.72);
      const auraR = Math.max(viewW * 0.44, viewH * 0.75);
      const bgAura = ctx.createRadialGradient(heroCx, heroCy, auraR * 0.05, heroCx, heroCy, auraR);
      bgAura.addColorStop(0, `rgba(255, 255, 255, ${(0.16 * auraPulse).toFixed(3)})`);
      bgAura.addColorStop(0.35, `rgba(255, 255, 255, ${(0.11 * auraPulse).toFixed(3)})`);
      bgAura.addColorStop(0.70, `rgba(255, 255, 255, ${(0.04 * auraPulse).toFixed(3)})`);
      bgAura.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = bgAura;
      ctx.fillRect(0, 0, viewW, viewH);

      const pxNorm = mouseX * par;
      const pyNorm = mouseY * par;

      if (cld > 0.01) {
        for (let i = 0; i < clouds.length; i++) {
          drawPastelCloud(clouds[i], t, driftTime, pxNorm, pyNorm, cld, mot);
        }
      }

      if (sp > 0.01) {
        const spAlpha = Math.min(1.0, sp);
        const spScale = 0.8 + 0.2 * sp;
        for (let i = 0; i < farStars.length; i++) {
          const s = farStars[i];
          const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.freq + s.phase));
          const sx = s.x * viewW + pxNorm * viewW * 0.016 * s.depth * 2.2;
          const sy = s.y * viewH + pyNorm * viewH * 0.016 * s.depth * 2.2;
          const sz = s.size * (viewH / 1080) * (0.85 + 0.25 * tw) * spScale;
          if (s.kind === "star") {
            drawFourPointStar(sx, sy, sz, s.rot + Math.sin(t * 0.35 + s.phase) * 0.08, s.color, tw * 0.94 * spAlpha);
          } else {
            ctx.save();
            ctx.globalAlpha = tw * 0.78 * spAlpha;
            ctx.fillStyle = s.color;
            ctx.beginPath();
            ctx.arc(sx, sy, sz * 0.44, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      const bobX = mot * Math.sin(t * 0.706) * heroH * 0.0036;
      const bobY = mot * Math.sin(t * 1.013) * heroH * 0.0110;
      const tilt = mot * Math.sin(t * 0.706 + 0.9) * ((0.50 * Math.PI) / 180.0);

      const parHeroX = pxNorm * Math.min(viewW * 0.0075, 26 * dpr);
      const parHeroY = pyNorm * Math.min(viewH * 0.0110, 16 * dpr);

      const heroState = {
        cx: heroCx + bobX + parHeroX,
        cy: heroCy + bobY + parHeroY,
        tilt,
      };

      const shadowLift = Math.sin(t * 1.013) * mot;
      const shScale = 1.0 - shadowLift * 0.065;
      const shAlpha = Math.max(0.05, Math.min(0.22, 0.13 + shadowLift * 0.025));
      const shX = heroCx + parHeroX * 0.55;
      const shY = heroCy + heroH * 0.485 + parHeroY * 0.35;
      ctx.save();
      ctx.translate(shX, shY);
      ctx.scale(1, 0.11);
      const shGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, heroW * 0.36 * shScale);
      shGrad.addColorStop(0, `rgba(148, 184, 228, ${shAlpha.toFixed(3)})`);
      shGrad.addColorStop(0.65, `rgba(155, 190, 232, ${(shAlpha * 0.45).toFixed(3)})`);
      shGrad.addColorStop(1, "rgba(155, 190, 232, 0)");
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.arc(0, 0, heroW * 0.36 * shScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawHaloAura(t, heroState, mot, par, halo);

      updateAutoEarTwitch(t);
      const leftEarAng = PARAMS.earTwitch ? evalEarTwitch(t - earTwitchState.leftStart, 1) : 0;
      const rightEarAng = PARAMS.earTwitch ? evalEarTwitch(t - earTwitchState.rightStart, -1) : 0;

      if (renderMode === "webgl" && gl) {
        gl.useProgram(glProgram);
        gl.uniform1f(glUniforms.time, t);
        gl.uniform1f(glUniforms.aspect, RIG.mainAspect);
        gl.uniform2f(glUniforms.mouse, mouseX, mouseY);
        gl.uniform1f(glUniforms.parallax, par);
        gl.uniform1f(glUniforms.motion, mot);
        gl.uniform1f(glUniforms.breath, mot);
        gl.uniform1f(glUniforms.leftEar, leftEarAng);
        gl.uniform1f(glUniforms.rightEar, rightEarAng);
        gl.uniform1f(glUniforms.pad, RIG.meshPad);
        gl.uniform1f(glUniforms.heroTilt, tilt);

        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, glIndexCount, gl.UNSIGNED_SHORT, 0);

        const padFactor = 1 + 2 * RIG.meshPad;
        const drawW = heroW * padFactor;
        const drawH = heroH * padFactor;
        ctx.drawImage(glCanvas, heroState.cx - drawW * 0.5, heroState.cy - drawH * 0.5, drawW, drawH);
      } else {
        ctx.save();
        ctx.translate(heroState.cx, heroState.cy);
        ctx.rotate(heroState.tilt);
        const breathScale = 1 + Math.sin(t * 1.5) * 0.009 * mot;
        ctx.scale(breathScale, breathScale);
        ctx.drawImage(mainImg, -heroW * 0.5, -heroH * 0.5, heroW, heroH);
        ctx.restore();
      }

      if (sp > 0.01) {
        const spA = Math.min(1.0, sp);
        const brP = { x: pxNorm * 0.20 * 0.022 * heroW, y: pyNorm * 0.20 * 0.018 * heroH };
        const u1 = uvToScreen(RIG.starBRUpper.u, RIG.starBRUpper.v, heroState);
        const g1 = Math.pow(Math.max(0, Math.sin(t * 1.9 + 0.2)), 5) * spA;
        drawCrispFourGlint(u1.x + brP.x, u1.y + brP.y, heroH * 0.025, g1 * 0.90);

        const u2 = uvToScreen(RIG.starBRLower.u, RIG.starBRLower.v, heroState);
        const g2 = Math.pow(Math.max(0, Math.sin(t * 1.65 + 2.5)), 5) * spA;
        drawCrispFourGlint(u2.x + brP.x, u2.y + brP.y, heroH * 0.027, g2 * 0.88);

        for (let i = 0; i < RIG.pillowStars.length; i++) {
          const ps = RIG.pillowStars[i];
          const pt = uvToScreen(ps.u, ps.v, heroState);
          const gp = Math.pow(Math.max(0, Math.sin(t * 1.55 + ps.phase)), 6) * spA;
          drawCrispFourGlint(pt.x, pt.y, heroH * 0.018 * ps.size, gp * 0.72);
        }
      }

      drawHaloGlint(t, heroState, mot, par, halo);
      drawFloatingStar(t, heroState, mot, par, sp);
      drawSleepyZs(t, heroState, par);

      if (sp > 0.01) {
        const spA = Math.min(1.0, sp);
        const spSize = 0.85 + 0.15 * sp;
        for (let i = 0; i < dreamMotes.length; i++) {
          const dm = dreamMotes[i];
          // Integrated driftTime prevents sudden upward jump when dragging motion slider
          const lifeY = (1.12 - ((dm.y + driftTime * dm.vy) % 1.24));
          const mxPos = dm.x * viewW
            + Math.sin(t * dm.swayFreq + dm.phase) * viewW * dm.swayAmp * mot
            + pxNorm * viewW * 0.018 * dm.depth;
          const myPos = lifeY * viewH + pyNorm * viewH * 0.018 * dm.depth;
          const r = dm.r * (viewH / 1080) * spSize;
          const pulse = 0.65 + 0.35 * Math.sin(t * 1.4 + dm.phase);
          ctx.save();
          ctx.globalAlpha = pulse * 0.78 * spA;
          if (dm.ring) {
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = Math.max(1.2, r * 0.25);
            ctx.beginPath();
            ctx.arc(mxPos, myPos, r, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = dm.color;
            ctx.beginPath();
            ctx.arc(mxPos, myPos, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      updateAndDrawEphemeral(dt);
      frameCount++;
      consecutiveRenderErrors = 0;
    } catch (err) {
      consecutiveRenderErrors++;
      if (consecutiveRenderErrors >= 3 && renderMode === "webgl") {
        console.warn("[NachoWallpaper] Falling back to Canvas2D after repeated WebGL errors:", err);
        renderMode = "2d";
      }
    }
  }

  /* =========================================================================
     Animation Loop (snappy mouse damping + integrated driftTime + FPS cap)
     ========================================================================= */
  function getEffectiveFpsCap() {
    let cap = PARAMS.fpsLimit;
    if (weGeneralFps > 0) {
      cap = cap > 0 ? Math.min(cap, weGeneralFps) : weGeneralFps;
    }
    return cap;
  }

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    if (document.hidden || isPaused) {
      lastNow = now;
      return;
    }

    const cap = getEffectiveFpsCap();
    if (manualTime === null && cap > 0) {
      const minInterval = 1000 / cap;
      if (now - lastRenderTs < minInterval * 0.92) {
        return;
      }
      lastRenderTs = now;
    }

    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    if (manualTime === null) {
      elapsed += rawDt;
      // Smoothly integrate drift velocity (no discontinuity when dragging motion slider!)
      driftTime += rawDt * (0.60 + 0.40 * Math.min(2.2, effMotion()));
      // Snappy, responsive mouse tracking (~57ms time constant; zero laggy float!)
      const k = 1 - Math.exp(-rawDt * 17.5);
      mouseX += (targetMouseX - mouseX) * k;
      mouseY += (targetMouseY - mouseY) * k;
      renderFrame(elapsed, rawDt);
    }
  }

  /* =========================================================================
     Panel UI Binding (Default hidden toggle, reveals on bottom-right hover)
     ========================================================================= */
  const panelEl = document.getElementById("panel");
  const toggleBtn = document.getElementById("panel-toggle");
  const closeBtn = document.getElementById("panel-close");
  const resetBtn = document.getElementById("panel-reset");
  const fpsSeg = document.getElementById("fps-seg");

  function setPanelOpen(open) {
    panelOpen = !!open;
    document.body.classList.toggle("panel-open", panelOpen);
  }

  function setCornerHot(hot, immediate = false) {
    if (cornerHideTimer) {
      clearTimeout(cornerHideTimer);
      cornerHideTimer = null;
    }
    if (hot) {
      cornerHot = true;
      document.body.classList.add("corner-hot");
    } else if (immediate) {
      cornerHot = false;
      document.body.classList.remove("corner-hot");
    } else {
      cornerHideTimer = setTimeout(() => {
        cornerHot = false;
        document.body.classList.remove("corner-hot");
        cornerHideTimer = null;
      }, 40);
    }
  }

  function applyWEModeClass() {
    document.body.classList.toggle("we-mode", isWE);
  }

  function syncUI() {
    if (!panelEl) return;
    const sliders = panelEl.querySelectorAll("input[type='range'][data-param]");
    for (let i = 0; i < sliders.length; i++) {
      const el = sliders[i];
      const key = el.getAttribute("data-param");
      if (!(key in PARAMS)) continue;
      const pct = Math.round(PARAMS[key] * 100);
      if (Number(el.value) !== pct) el.value = String(pct);
      const valSpan = panelEl.querySelector(`[data-val="${key}"]`);
      if (valSpan) valSpan.textContent = `${pct}%`;
    }

    const bools = panelEl.querySelectorAll("input[type='checkbox'][data-bool]");
    for (let i = 0; i < bools.length; i++) {
      const el = bools[i];
      const key = el.getAttribute("data-bool");
      if (key in PARAMS) el.checked = !!PARAMS[key];
    }

    if (fpsSeg) {
      const btns = fpsSeg.querySelectorAll("[data-fps]");
      for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        b.classList.toggle("active", Number(b.getAttribute("data-fps")) === PARAMS.fpsLimit);
      }
      const valSpan = panelEl.querySelector('[data-val="fpsLimit"]');
      if (valSpan) {
        valSpan.textContent = PARAMS.fpsLimit === 0 ? "跟随屏幕" : `${PARAMS.fpsLimit} FPS`;
      }
    }
  }

  let activeSlider = null;

  function updateSliderFromClientX(el, clientX) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const min = Number(el.min);
    const max = Number(el.max);
    const step = Number(el.step) || 1;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const raw = min + ratio * (max - min);
    const snapped = Math.round(raw / step) * step;
    const clamped = Math.max(min, Math.min(max, snapped));
    const key = el.getAttribute("data-param");
    setParam(key, clamped / 100, true);
  }

  function bindUI() {
    applyWEModeClass();
    if (toggleBtn) {
      toggleBtn.addEventListener("pointerenter", () => setCornerHot(true));
      toggleBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPanelOpen(true);
      });
      toggleBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPanelOpen(false);
        setCornerHot(false, true);
      });
      closeBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        resetParams(true);
      });
      resetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }
    if (panelEl) {
      panelEl.addEventListener("pointerdown", (e) => e.stopPropagation());
      panelEl.addEventListener("pointermove", (e) => {
        if (activeSlider) updateSliderFromClientX(activeSlider, e.clientX);
        e.stopPropagation();
      });

      const sliders = panelEl.querySelectorAll("input[type='range'][data-param]");
      for (let i = 0; i < sliders.length; i++) {
        const el = sliders[i];
        // Explicit pointer drag handling works reliably even in unfocused WE desktop Chromium
        el.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          activeSlider = el;
          updateSliderFromClientX(el, e.clientX);
        });
        el.addEventListener("input", () => {
          const key = el.getAttribute("data-param");
          setParam(key, Number(el.value) / 100, true);
        });
      }

      // Prevent clicking a slider's <label> text/row from hijacking focus unnecessarily
      const toggleLabels = panelEl.querySelectorAll(".ctrl-toggle");
      for (let i = 0; i < toggleLabels.length; i++) {
        const lbl = toggleLabels[i];
        const cb = lbl.querySelector("input[type='checkbox'][data-bool]");
        if (!cb) continue;
        lbl.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const key = cb.getAttribute("data-bool");
          setParam(key, !PARAMS[key], true);
        });
        lbl.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
        cb.addEventListener("change", () => {
          const key = cb.getAttribute("data-bool");
          setParam(key, cb.checked, true);
        });
      }
    }
    if (fpsSeg) {
      fpsSeg.addEventListener("pointerdown", (e) => {
        const btn = e.target.closest("[data-fps]");
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        setParam("fpsLimit", Number(btn.getAttribute("data-fps")), true);
      });
      fpsSeg.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }

    window.addEventListener("pointerup", () => { activeSlider = null; });
    window.addEventListener("pointercancel", () => { activeSlider = null; });

    window.addEventListener("keydown", (e) => {
      if (e.key === "h" || e.key === "H") {
        setPanelOpen(!panelOpen);
      } else if (e.key === "Escape" && panelOpen) {
        setPanelOpen(false);
        setCornerHot(false, true);
      }
    });
  }

  /* =========================================================================
     Wallpaper Engine Property Listener (installed unconditionally!)
     ========================================================================= */
  window.wallpaperPropertyListener = {
    applyUserProperties(props) {
      if (!props) return;
      if (!isWE) {
        isWE = true;
        applyWEModeClass();
        if (ready) resize();
      }
      const get = (k) => (props[k] && props[k].value !== undefined ? props[k].value : undefined);

      const pParallax = get("parallax");
      if (pParallax !== undefined) setParam("parallax", Number(pParallax) / 100, false);

      const pMotion = get("motion");
      if (pMotion !== undefined) setParam("motion", Number(pMotion) / 100, false);

      const pScale = get("scale");
      if (pScale !== undefined) setParam("scale", Number(pScale) / 100, false);

      const pClouds = get("clouds");
      if (pClouds !== undefined) setParam("clouds", Number(pClouds) / 100, false);

      const pSparkles = get("sparkles");
      if (pSparkles !== undefined) setParam("sparkles", Number(pSparkles) / 100, false);

      const pHalo = get("haloglow");
      if (pHalo !== undefined) setParam("haloGlow", Number(pHalo) / 100, false);

      const pTrail = get("cursortrail");
      if (pTrail !== undefined) {
        if (typeof pTrail === "boolean") setParam("cursorTrail", pTrail ? 1.0 : 0.0, false);
        else setParam("cursorTrail", Number(pTrail) / 100, false);
      }

      const pZ = get("sleepyz");
      if (pZ !== undefined) setParam("sleepyZ", !!pZ, false);

      const pEar = get("eartwitch");
      if (pEar !== undefined) setParam("earTwitch", !!pEar, false);

      const pFps = get("fpslimit");
      if (pFps !== undefined) setParam("fpsLimit", Number(pFps), false);

      const pPanel = get("showpanel");
      if (pPanel !== undefined) setPanelOpen(!!pPanel);
    },
    applyGeneralProperties(props) {
      if (!props) return;
      if (!isWE) {
        isWE = true;
        applyWEModeClass();
        if (ready) resize();
      }
      if (props.fps !== undefined && Number.isFinite(Number(props.fps)) && Number(props.fps) > 0) {
        weGeneralFps = Math.min(240, Number(props.fps));
      }
    },
    setPaused(paused) {
      isPaused = !!paused;
      if (!isPaused) lastNow = performance.now();
    },
  };

  /* =========================================================================
     Pointer & Click Interactions (Parallax, Hover Corner, Trail, Petting)
     ========================================================================= */
  window.addEventListener("pointermove", (e) => {
    if (activeSlider) {
      updateSliderFromClientX(activeSlider, e.clientX);
      return;
    }

    const cw = Math.max(window.innerWidth || 1, 1);
    const ch = Math.max(window.innerHeight || 1, 1);
    targetMouseX = Math.max(-1, Math.min(1, (e.clientX / cw) * 2 - 1));
    targetMouseY = Math.max(-1, Math.min(1, (e.clientY / ch) * 2 - 1));

    // Reveal top-right settings trigger pill in BOTH Wallpaper Engine desktop & browser
    if (!panelOpen) {
      const nearCorner = (cw - e.clientX <= 230) && (e.clientY <= 140);
      setCornerHot(nearCorner);
    }

    const px = e.clientX * dpr;
    const py = e.clientY * dpr;
    const distStar = Math.hypot(px - starHitbox.x, py - starHitbox.y);
    starBounce.hovered = distStar <= starHitbox.r * 1.15;
    const headPt = uvToScreen(RIG.headCenter.u, RIG.headCenter.v, { cx: heroCx, cy: heroCy, tilt: 0 });
    const overHead = Math.hypot(px - headPt.x, py - headPt.y) <= heroH * 0.16;
    stage.style.cursor = (PARAMS.earTwitch && (starBounce.hovered || overHead)) ? "pointer" : "default";

    const tr = effTrail();
    if (tr > 0.01 && lastPointerClientX > -500) {
      const moved = Math.hypot(e.clientX - lastPointerClientX, e.clientY - lastPointerClientY);
      cursorAccum += moved;
      const stepPx = Math.max(10, 26 / Math.sqrt(tr));
      if (cursorAccum >= stepPx) {
        cursorAccum = 0;
        spawnTrailSparkle(e.clientX, e.clientY);
      }
    }
    lastPointerClientX = e.clientX;
    lastPointerClientY = e.clientY;
  });

  window.addEventListener("pointerleave", () => {
    targetMouseX = 0;
    targetMouseY = 0;
    starBounce.hovered = false;
    lastPointerClientX = -999;
    setCornerHot(false, true);
  });

  window.addEventListener("pointerdown", (e) => {
    if (panelOpen) {
      setPanelOpen(false);
      setCornerHot(false, true);
      return;
    }
    if (!PARAMS.earTwitch) return;
    const px = e.clientX * dpr;
    const py = e.clientY * dpr;
    const tNow = manualTime !== null ? manualTime : elapsed;

    if (Math.hypot(px - starHitbox.x, py - starHitbox.y) <= starHitbox.r * 1.25) {
      starBounce.start = tNow;
      starBounce.dir = starBounce.dir * -1;
      spawnPetPuff(starHitbox.x, starHitbox.y);
      return;
    }

    const headPt = uvToScreen(RIG.headCenter.u, RIG.headCenter.v, {
      cx: heroCx,
      cy: heroCy,
      tilt: 0,
    });
    if (Math.hypot(px - headPt.x, py - headPt.y) <= heroH * 0.16) {
      earTwitchState.leftStart = tNow;
      earTwitchState.rightStart = tNow + 0.10;
      spawnPetPuff(px, py);
    }
  });

  /* =========================================================================
     Asset Boot
     ========================================================================= */
  function tryBoot() {
    if (!mainLoaded || !starLoaded) return;
    loadLocalPrefs();
    bindUI();
    syncUI();
    resize();
    if (initWebGL()) {
      renderMode = "webgl";
    } else {
      renderMode = "2d";
    }
    resize();
    ready = true;
    lastNow = performance.now();
    renderFrame(0, 0);
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  mainImg.onload = () => {
    mainLoaded = true;
    tryBoot();
  };
  starImg.onload = () => {
    starLoaded = true;
    tryBoot();
  };
  mainImg.src = ASSETS.main.src;
  starImg.src = ASSETS.star.src;

  /* =========================================================================
     Public API
     ========================================================================= */
  window.NachoWallpaper = {
    params: PARAMS,
    defaults: DEFAULTS,
    baseCalibration: BASE,
    setParam,
    reset: resetParams,
    setPanelOpen,
    setCornerHot,
    spawnTrailSparkle,
    setTime(seconds) {
      if (typeof seconds === "number" && Number.isFinite(seconds)) {
        manualTime = seconds;
        elapsed = seconds;
        driftTime = seconds;
        if (ready) renderFrame(seconds, 0);
      } else {
        manualTime = null;
        lastNow = performance.now();
      }
    },
    setMouse(nx, ny, instant = true) {
      const cx = Math.max(-1, Math.min(1, nx));
      const cy = Math.max(-1, Math.min(1, ny));
      targetMouseX = cx;
      targetMouseY = cy;
      if (instant) {
        mouseX = cx;
        mouseY = cy;
      }
      if (ready && manualTime !== null) renderFrame(manualTime, 0);
    },
    triggerEarTwitch(which = "both") {
      const tNow = manualTime !== null ? manualTime : elapsed;
      const startOffset = manualTime !== null ? tNow - 0.058 : tNow;
      if (which === "left" || which === "both") earTwitchState.leftStart = startOffset;
      if (which === "right" || which === "both") earTwitchState.rightStart = startOffset;
      if (ready && manualTime !== null) renderFrame(manualTime, 0);
    },
    getState() {
      return {
        mode: renderMode,
        isWE,
        panelOpen,
        cornerHot,
        driftTime,
        width: viewW,
        height: viewH,
        ready,
        frameCount,
        heroW: Math.round(heroW),
        heroH: Math.round(heroH),
        trailCount: trailParticles.length,
        time: manualTime !== null ? manualTime : elapsed,
        mouse: { x: mouseX, y: mouseY },
        params: Object.assign({}, PARAMS),
      };
    },
  };
})();
