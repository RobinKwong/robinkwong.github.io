// Look up at tonight's sky in Urania's Mirror: the same 32-card RA/Dec map as ../urania-sky,
// seen through a camera you turn. Stereographic about the view direction (as planetarium
// software does), so a narrow view keeps the figures' true shapes and zooming right out
// with the camera pointing straight up gives the round chart of the other page.
(() => {
  const U = window.URANIA, view = document.getElementById('view'), cv = document.getElementById('gl'), sc = document.getElementById('stars'), pts = document.getElementById('pts');
  const readout = document.getElementById('readout'), cardEl = document.getElementById('card'), status = document.getElementById('status');
  const announce = t => { status.textContent = ''; setTimeout(() => status.textContent = t, 30); };
  const lampBtn = document.getElementById('lampBtn'), upBtn = document.getElementById('upBtn'), nightBtn = document.getElementById('nightBtn'), yearBtn = document.getElementById('yearBtn'), nowBtn = document.getElementById('nowBtn');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LAT = 51.5074, LON = -0.1278, D2R = Math.PI / 180, PHI = LAT * D2R;
  const gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
  const cx = sc.getContext('2d');
  if (!gl) { readout.textContent = 'This needs WebGL 2, which this browser does not offer.'; return; }

  // ---- time and coordinates (as in ../urania-sky/urania.js) ----
  const jd = ms => ms / 86400000 + 2440587.5;
  const lstRad = ms => { const d = jd(ms) - 2451545; return (((280.46061837 + 360.98564736629 * d + LON) % 360 + 360) % 360) * D2R; };
  function sun(ms) {
    const n = jd(ms) - 2451545, L = (280.46 + 0.9856474 * n) * D2R, g = (357.528 + 0.9856003 * n) * D2R;
    const lam = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R, eps = 23.439 * D2R;
    return [Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), Math.asin(Math.sin(eps) * Math.sin(lam))];
  }
  function altaz(ra, dec, lst) {                   // -> [alt, az], az from north through east
    const H = lst - ra, sa = Math.sin(PHI) * Math.sin(dec) + Math.cos(PHI) * Math.cos(dec) * Math.cos(H);
    return [Math.asin(sa), Math.atan2(-Math.cos(dec) * Math.sin(H), Math.cos(PHI) * Math.sin(dec) - Math.sin(PHI) * Math.cos(dec) * Math.cos(H))];
  }
  function radec(alt, az, lst) {
    const dec = Math.asin(Math.sin(PHI) * Math.sin(alt) + Math.cos(PHI) * Math.cos(alt) * Math.cos(az));
    const H = Math.atan2(-Math.sin(az) * Math.cos(alt), Math.cos(PHI) * Math.sin(alt) - Math.sin(PHI) * Math.cos(alt) * Math.cos(az));
    return [((lst - H) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), dec];
  }

  // ---- the camera: yaw = compass bearing looked at, pitch = height above the horizon, fov across the screen's shorter side ----
  const cam = { yaw: 180 * D2R, pitch: 28 * D2R, fov: 90 * D2R };
  const FOV_MIN = 30 * D2R, FOV_MAX = 200 * D2R, P_MIN = -15 * D2R, P_MAX = 90 * D2R;
  let W = 0, H = 0, CX = 0, CY = 0, AH = 0, dpr = 1, F = 1, K = 2;   // CX, CY: view centre, in the space above the controls (height AH)          // F: screen px per radian at the centre; K: 1 = true perspective, 2 = stereographic
  function basis() {
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    return { fwd: [cp * sy, cp * cy, sp], right: [cy, -sy, 0], up: [-sy * sp, -cy * sp, cp] };   // in (east, north, up)
  }
  // r = K F tan(theta / K): perspective when zoomed in (straight horizon), easing to stereographic as the view widens to the whole dome
  const setF = () => { K = 1 + Math.max(0, Math.min(1, (cam.fov - 60 * D2R) / (90 * D2R))); F = (Math.min(W, AH) / 2) / (K * Math.tan(cam.fov / (2 * K))); };
  function toScreen(alt, az, b) {                   // -> [x, y] or null when behind
    const v = [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
    const x = v[0] * b.right[0] + v[1] * b.right[1], y = v[0] * b.up[0] + v[1] * b.up[1] + v[2] * b.up[2];
    const z = v[0] * b.fwd[0] + v[1] * b.fwd[1] + v[2] * b.fwd[2];
    if (z < -0.95) return null;
    const th = Math.acos(Math.max(-1, Math.min(1, z))); if (th / K > 1.5) return null;
    const s = Math.hypot(x, y), r = K * F * Math.tan(th / K);
    if (s < 1e-9) return [CX, CY];
    return [CX + x / s * r, CY - y / s * r];
  }
  function fromScreen(px, py, b) {                  // -> [alt, az]
    const qx = px - CX, qy = CY - py, r = Math.hypot(qx, qy), th = K * Math.atan(r / (K * F));
    const dx = r ? qx / r : 0, dy = r ? qy / r : 0, c = [Math.sin(th) * dx, Math.sin(th) * dy, Math.cos(th)];
    const w = [0, 1, 2].map(i => c[0] * b.right[i] + c[1] * b.up[i] + c[2] * b.fwd[i]);
    return [Math.asin(Math.max(-1, Math.min(1, w[2]))), Math.atan2(w[0], w[1])];
  }

  // ---- WebGL: the cards ----
  const VS = `#version 300 es
  in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
  precision highp float;
  uniform sampler2D uSky, uCon; uniform float uFocus, uDim; uniform float uLst, uPhi, uF, uK, uDpr, uDmin, uLamp, uTexW; uniform vec2 uC; uniform vec3 uFwd, uRight, uUp;
  out vec4 o;
  const float PI = 3.14159265;
  void main(){
    vec2 q = gl_FragCoord.xy / uDpr - uC;                  // y up, centre of the screen
    float r = length(q), th = uK * atan(r / (uK * uF));
    vec2 d = r > 0. ? q / r : vec2(0.);
    vec3 w = sin(th) * d.x * uRight + sin(th) * d.y * uUp + cos(th) * uFwd;   // (east, north, up)
    float alt = asin(clamp(w.z, -1., 1.)), az = atan(w.x, w.y);
    vec3 haze = uLamp > .5 ? vec3(.05, .05, .075) : vec3(.86, .84, .8);
    if (alt < 0.) {                                         // the ground: dark, a little lighter near the horizon
      vec3 g = mix(vec3(.07, .05, .045), vec3(.16, .11, .09), smoothstep(-.25, 0., alt));
      g = mix(g, g * .25, uLamp);                            // at night the ground is darker than the sky
      g = mix(g, haze, smoothstep(-.012, 0., alt) * .5);
      o = vec4(g, 1.); return;
    }
    float sd = sin(uPhi) * sin(alt) + cos(uPhi) * cos(alt) * cos(az), dec = asin(sd);
    float H = atan(-sin(az) * cos(alt), cos(uPhi) * sin(alt) - sin(uPhi) * cos(alt) * cos(az));
    float ra = mod(uLst - H, 2. * PI);
    vec2 uv = vec2(ra / (2. * PI), (PI / 2. - dec) / (PI / 2. - uDmin));
    float k = r / (uK * uF), ang = 1. / (uF * (1. + k * k) * uDpr);   // radians one device pixel covers here
    float lod = max(0., log2(ang * uTexW / (2. * PI)) + 0.5 * log2(1. / max(cos(dec), .05)));
    vec3 col = uv.y > 1. ? vec3(.89, .89, .84) : textureLod(uSky, uv, lod).rgb;
    float lum = dot(col, vec3(.3, .55, .15));
    vec3 lamp = vec3(1., .66, .38) * pow(lum, 3.) * .2 + vec3(.016, .021, .044);   // held to the lamp: the engraving only a faint ghost on a night-blue sky
    vec3 c = mix(col, lamp, uLamp);
    if (uFocus > 0.) {                                      // a constellation picked: dim the rest and trace its border
      vec2 cu = vec2(ra / (2. * PI), (PI / 2. - dec) / PI);
      float px = ang * uDpr * 1.1;                            // about one screen pixel, in radians
      vec2 o1 = vec2(px / (2. * PI) / max(cos(dec), .05), px / PI);
      float inside = step(abs(texture(uCon, cu).r * 255. - uFocus), .5);
      float e = 0.;
      e = max(e, abs(inside - step(abs(texture(uCon, cu + vec2(o1.x, 0.)).r * 255. - uFocus), .5)));
      e = max(e, abs(inside - step(abs(texture(uCon, cu - vec2(o1.x, 0.)).r * 255. - uFocus), .5)));
      e = max(e, abs(inside - step(abs(texture(uCon, cu + vec2(0., o1.y)).r * 255. - uFocus), .5)));
      e = max(e, abs(inside - step(abs(texture(uCon, cu - vec2(0., o1.y)).r * 255. - uFocus), .5)));
      vec3 dimmed = uLamp > .5 ? c * .35 : c * .45 + haze * .3;
      c = mix(c, dimmed, uDim * (1. - inside));
      c = mix(c, uLamp > .5 ? vec3(.95, .8, .55) : vec3(.69, .12, .16), e * uDim * .85);
    }
    c = mix(c, haze, (1. - smoothstep(0., .1, alt)) * .55);  // haze low down, as over a real horizon
    o = vec4(c, 1.);
  }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw gl.getShaderInfoLog(o); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = n => gl.getUniformLocation(pr, n);
  const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });

  // ---- state ----
  let ready = false, lamp = 0, lampTarget = 0, tMs = Date.now(), live = true, anim = null, move = null, raf = 0, owner = null, ownerW = 0, ownerH = 0;
  const CONS = window.URANIA_CONS;
  const stars = U.stars.map(([ra, dec, v], i) => [ra * D2R, dec * D2R, v, CONS.star[i]]);
  const LINES = window.URANIA_LINES || {};
  const unitEq = ([ra, dec]) => { const r = ra * D2R, d = dec * D2R; return [Math.cos(d) * Math.cos(r), Math.cos(d) * Math.sin(r), Math.sin(d)]; };
  let hover = 0, hl = 0, conMap = null, conW = 0, conH = 0, focus = 0, dim = 0, cent = [], top = [];   // top: each constellation's northernmost point [ra, dec], the first part of it to rise   // focus: the constellation clicked (0 = none); dim: how far the rest has faded     // hover: constellation under the pointer (0 = none); hl: its glow, 0 to 1
  const POINTS = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
  pts.innerHTML = POINTS.map(([t]) => `<span class="pt">${t}</span>`).join('') + '<span class="pt">Overhead</span>';
  const ptEls = [...pts.children];

  const botEl = document.querySelector('.bottom');   // the open note stops above the button row, whatever its height
  const setBot = () => { const st = document.documentElement.style;
    st.setProperty('--bot', Math.ceil(innerHeight - botEl.querySelector('.controls').getBoundingClientRect().top + 8) + 'px');   // from the top of the button row down
    st.setProperty('--panel', Math.ceil(innerHeight - botEl.getBoundingClientRect().top) + 'px'); };   // the whole bottom panel, so the zoom buttons stay above it
  new ResizeObserver(setBot).observe(botEl); addEventListener('resize', setBot);
  function layout() {
    W = innerWidth; H = innerHeight; AH = H - document.querySelector('.bottom').offsetHeight + 40; CX = W / 2; CY = AH / 2; dpr = Math.min(devicePixelRatio || 1, 2);
    for (const c of [cv, sc]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform1f(u('uDpr'), dpr); gl.uniform2f(u('uC'), CX, H - CY); view.style.setProperty('--cy', CY + 'px');
    draw();
  }

  function draw() {
    if (!ready) return;
    setF(); const b = basis(), lst = lstRad(tMs);
    gl.uniform1f(u('uF'), F); gl.uniform1f(u('uK'), K); gl.uniform3fv(u('uFwd'), b.fwd); gl.uniform3fv(u('uRight'), b.right); gl.uniform3fv(u('uUp'), b.up);
    gl.uniform1f(u('uLst'), lst); gl.uniform1f(u('uLamp'), lamp); gl.uniform1f(u('uFocus'), focus); gl.uniform1f(u('uDim'), dim); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    // stick figures: the modern lines joining a constellation's stars, for the hovered one (fading with its glow)
    // and the clicked one (fading in with the dimming)
    const figs = [];
    if (focus) figs.push([focus, dim]);
    if (hover && hover !== focus) figs.push([hover, hl]);
    for (const [ci, strength] of figs) {
    const fig = LINES[CONS.names[ci - 1]];
    if (fig && strength > 0.01) {
      const dark = lamp > 0.5;
      cx.lineWidth = dark ? 1.4 : 2.2; cx.lineJoin = cx.lineCap = 'round';
      cx.strokeStyle = dark ? `rgba(255,222,165,${0.6 * strength})` : `rgba(60,30,18,${0.9 * strength})`;
      cx.beginPath();
      for (const line of fig) {
        let pen = false;
        for (let i = 0; i < line.length - 1; i++) {
          const A = unitEq(line[i]), B = unitEq(line[i + 1]);
          for (let t = i ? 1 : 0; t <= 8; t++) {             // eight steps per segment, so a long one follows the sky's curve
            const x = A[0] + (B[0] - A[0]) * t / 8, y = A[1] + (B[1] - A[1]) * t / 8, z = A[2] + (B[2] - A[2]) * t / 8;
            const [alt, az] = altaz(Math.atan2(y, x), Math.atan2(z, Math.hypot(x, y)), lst);
            const p = alt > -0.01 ? toScreen(alt, az, b) : null;
            if (!p) { pen = false; continue; }
            if (pen) cx.lineTo(p[0], p[1]); else { cx.moveTo(p[0], p[1]); pen = true; }
          }
        }
      }
      cx.stroke();
      cx.globalCompositeOperation = 'destination-out';      // a small gap round each star, as on a printed chart
      for (const line of fig) for (const q of line) {
        const [alt, az] = altaz(q[0] * D2R, q[1] * D2R, lst); if (alt < 0) continue;
        const p = toScreen(alt, az, b); if (p) { cx.beginPath(); cx.arc(p[0], p[1], 5, 0, 2 * Math.PI); cx.fill(); }
      }
      cx.globalCompositeOperation = 'source-over';
    }
    }
    // the pierced stars: all of them when held to the lamp; the hovered constellation's shine out in either view
    if (lamp > 0.01 || (hover && hl > 0.01)) {
      const dark = lamp > 0.5;
      cx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      const k = Math.min(1.8, Math.max(0.5, F / 300)), vmax = 4.4 + 1.1 * Math.min(1, F / 300);
      for (const [ra, dec, v, con] of stars) {
        const mine = hover && con === hover;
        if (v > (mine ? 6 : vmax + 0.9 * lamp)) continue;
        // brightness from the magnitude: light falls by 2.512x per magnitude, shown compressed (alpha ~ flux^0.42, size ~ flux^0.35)
        // so the faintest stars still show; only stars brighter than magnitude 1 reach full alpha, and size carries the rest
        const base = Math.min(1, Math.pow(10, -0.4 * (v - 1) * 0.42) * (1 + 0.9 * lamp));
        const a = mine ? Math.max(base * lamp, Math.pow(base, 0.7) * hl) : base * lamp * (1 - 0.55 * hl * (hover ? 1 : 0));
        if (a < 0.01) continue;
        const [alt, az] = altaz(ra, dec, lst); if (alt < 0) continue;
        const p = toScreen(alt, az, b); if (!p) continue;
        const [px, py] = p; if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
        const s = Math.max(0.6, 2.3 * Math.pow(10, -0.4 * (v - 2) * 0.35)) * (0.45 + 0.55 * k) * (mine ? 1 + 0.35 * hl : 1) * (1 + 0.35 * lamp), rr = s * (mine ? 3.2 : 3) * (1 - 0.3 * lamp);   // a tighter halo when held to the lamp, so each star reads as a point
        const g = cx.createRadialGradient(px, py, 0, px, py, rr);
        if (dark || !mine) { g.addColorStop(0, `rgba(255,248,226,${a})`); g.addColorStop(0.28 - 0.08 * lamp, `rgba(255,214,150,${a * (0.55 - 0.2 * lamp)})`); g.addColorStop(1, 'rgba(255,190,110,0)'); }
        else { g.addColorStop(0, `rgba(255,250,225,${a})`); g.addColorStop(0.3, `rgba(255,190,50,${a * 0.95})`); g.addColorStop(1, 'rgba(240,150,30,0)'); }   // on paper: a gold glow that shows against the cream
        cx.fillStyle = g; cx.beginPath(); cx.arc(px, py, rr, 0, 2 * Math.PI); cx.fill();
      }
      cx.globalCompositeOperation = 'source-over';
    }
    // compass points just below the horizon, and the zenith
    POINTS.forEach(([, deg], i) => place(ptEls[i], toScreen(-2.5 * D2R, deg * D2R, b)));
    place(ptEls[8], cam.fov > 150 * D2R && cam.pitch > 80 * D2R ? null : toScreen(Math.PI / 2, 0, b));
    say();
  }
  function place(el, p) {
    const on = p && p[0] > 10 && p[1] > 60 && p[0] < W - 10 && p[1] < AH - 10;
    el.style.display = on ? '' : 'none'; if (on) { el.style.left = p[0] + 'px'; el.style.top = p[1] + 'px'; }
  }

  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const BEARINGS = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east', 'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
  let lastSaid = '';
  function say() {
    const p = fmt.formatToParts(new Date(tMs)), g = t => (p.find(x => x.type === t) || {}).value;
    let s = `${g('weekday')} ${g('day')} ${g('month')} ${g('year')}, ${g('hour')}:${g('minute')}, London${live ? ' (now)' : ''}`;
    const up = Math.round(cam.pitch / D2R);
    const dir = BEARINGS[Math.round(((cam.yaw / D2R) % 360 + 360) % 360 / 22.5) % 16];
    const facing = up >= 85 ? 'Looking straight up' : up < 0 ? `Facing ${dir}, ${-up}° below the horizon` : `Facing ${dir}, ${up}° up`;
    const [sra, sdec] = sun(tMs), [salt] = altaz(sra, sdec, lstRad(tMs));
    const note = salt > -0.0145 ? ' The sun is up: these are the stars behind the daylight.' : salt > -12 * D2R ? ' Twilight: only the brightest would show yet.' : '';
    const html = s + `<span class="note">${facing}.${note}</span>`;
    if (html !== lastSaid) { readout.innerHTML = html; lastSaid = html; }
  }

  // ---- animation ----
  const ease = k => 0.5 - 0.5 * Math.cos(Math.PI * k);
  function loop(now) {
    raf = 0; let more = false;
    const dimTarget = focus ? 1 : 0;
    if (Math.abs(dimTarget - dim) > 0.001) { dim = reduce ? dimTarget : dim + (dimTarget - dim) * 0.1; if (Math.abs(dimTarget - dim) < 0.01) dim = dimTarget; more = true; }
    const hlTarget = hover ? 1 : 0;
    if (Math.abs(hlTarget - hl) > 0.001) { hl = reduce ? hlTarget : hl + (hlTarget - hl) * 0.15; if (Math.abs(hlTarget - hl) < 0.01) hl = hlTarget; more = true; }
    if (Math.abs(lampTarget - lamp) > 0.001) { lamp += (lampTarget - lamp) * 0.12; if (Math.abs(lampTarget - lamp) < 0.002) lamp = lampTarget; more = true; }
    if (anim) { const k = Math.min(1, (now - anim.t0) / anim.dur); tMs = anim.f(k); if (k >= 1) { anim.done && anim.done(); anim = null; } else more = true; }
    if (move) {
      const k = ease(Math.min(1, (now - move.t0) / move.dur));
      for (const key of ['yaw', 'pitch', 'fov']) cam[key] = move.a[key] + (move.b[key] - move.a[key]) * k;
      if (k >= 1) move = null; else more = true;
    }
    draw(); if (more) kick();
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  function goTo(b) {
    let dy = b.yaw - cam.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));        // the short way round
    const to = { yaw: cam.yaw + dy, pitch: b.pitch, fov: b.fov };
    if (reduce) { Object.assign(cam, to); draw(); return; }
    move = { t0: performance.now(), dur: 1600, a: { ...cam }, b: to }; kick();
  }
  setInterval(() => { if (live && !anim) { tMs = Date.now(); draw(); } }, 20000);

  // ---- buttons ----
  const FACE = { yaw: 180 * D2R, pitch: 28 * D2R, fov: 90 * D2R };
  const BACK = { yaw: 180 * D2R, pitch: 90 * D2R, fov: 185 * D2R };       // north at the top, east on the left: the chart
  upBtn.onclick = () => {
    const on = upBtn.getAttribute('aria-pressed') !== 'true';
    upBtn.setAttribute('aria-pressed', String(on));
    if (on) goTo(BACK); else goTo(FACE);   // second press: back to standing, looking at the horizon
  };
  const unpressUp = () => upBtn.setAttribute('aria-pressed', 'false');
  function londonMidnight(ms) {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(ms));
    const g = t => +p.find(x => x.type === t).value; return ms - ((g('hour') * 60 + g('minute')) * 60 + g('second')) * 1000;
  }
  const stopAnim = () => { anim = null; nightBtn.setAttribute('aria-pressed', 'false'); yearBtn.setAttribute('aria-pressed', 'false'); };
  const when = () => { const p = fmt.formatToParts(new Date(tMs)), g = t => (p.find(x => x.type === t) || {}).value; return `${g('weekday')} ${g('day')} ${g('month')}, ${g('hour')}:${g('minute')}`; };
  if (reduce) { nightBtn.textContent = 'An hour later'; yearBtn.textContent = 'A month later'; nightBtn.removeAttribute('aria-pressed'); yearBtn.removeAttribute('aria-pressed'); }
  nightBtn.onclick = () => {
    if (reduce) { live = false; tMs += 3600e3; draw(); announce(`The sky at ${when()}.`); return; }
    const was = nightBtn.getAttribute('aria-pressed') === 'true'; stopAnim();
    if (was) { announce('Stopped.'); return; }
    live = false; const day = londonMidnight(Date.now()), a = day + 17 * 3600e3, b = day + 31 * 3600e3;
    nightBtn.setAttribute('aria-pressed', 'true'); announce('Watching tonight, from 5pm to 7am.');
    anim = { t0: performance.now(), dur: 24000, f: k => a + (b - a) * ease(k), done: () => { nightBtn.setAttribute('aria-pressed', 'false'); announce(`Stopped at ${when()}.`); } };
    kick();
  };
  yearBtn.onclick = () => {                         // the same hour, 10pm, night after night for a year
    if (reduce) { live = false; tMs = londonMidnight(londonMidnight(tMs) + 12 * 3600e3 + 30 * 86400e3) + 22 * 3600e3; draw(); announce(`The sky at ${when()}.`); return; }   // a month on, at 10pm, as the animated version
    const was = yearBtn.getAttribute('aria-pressed') === 'true'; stopAnim();
    if (was) { announce('Stopped.'); return; }
    live = false; const noon = londonMidnight(Date.now()) + 12 * 3600e3;   // step from noon, then take that day's London 10pm, so the hour holds across the clock changes
    yearBtn.setAttribute('aria-pressed', 'true'); announce('Through the year, at 10pm each night.');
    anim = { t0: performance.now(), dur: 30000, f: k => londonMidnight(noon + Math.round(k * 365) * 86400e3) + 22 * 3600e3, done: () => { yearBtn.setAttribute('aria-pressed', 'false'); announce(`Stopped at ${when()}.`); } };
    kick();
  };
  nowBtn.onclick = () => { stopAnim(); live = true; tMs = Date.now(); draw(); announce(`Back to now: ${when()}.`); };
  lampBtn.onclick = () => {
    lampTarget = lampTarget > 0.5 ? 0 : 1; lampBtn.setAttribute('aria-pressed', String(lampTarget > 0.5));
    announce(lampTarget > 0.5 ? 'The cards go dark and the stars shine through.' : 'The cards in daylight.');
    if (reduce) lamp = lampTarget; kick();
  };

  // ---- looking around: drag, pinch, wheel, keys ----
  const clampCam = () => { cam.pitch = Math.max(P_MIN, Math.min(P_MAX, cam.pitch)); cam.fov = Math.max(FOV_MIN, Math.min(FOV_MAX, cam.fov)); };
  const ptrs = new Map(); let pinch = null, dragMoved = 0, multi = false;
  // the opening card (page name and a drag cue) goes once the sky is first moved
  const intro = document.getElementById('intro');
  document.addEventListener('keydown', e => { if (!e.ctrlKey && !e.metaKey && e.key !== 'Escape') document.body.classList.add('kbd'); });   // Esc alone is a mouse user letting go, not keyboard use
  document.addEventListener('pointerdown', () => document.body.classList.remove('kbd'));
  const dismissIntro = () => { if (intro && !intro.classList.contains('gone')) { intro.classList.add('gone'); intro.setAttribute('aria-hidden', 'true'); setTimeout(() => intro.hidden = true, 700); } };
  document.querySelector('.controls').addEventListener('click', e => { if (e.target.closest('button')) dismissIntro(); });
  view.addEventListener('pointerdown', e => {
    move = null; if (!ptrs.size) { dragMoved = 0; multi = false; }   // a new gesture starts only when no finger is already down
    ptrs.set(e.pointerId, [e.clientX, e.clientY]); view.setPointerCapture(e.pointerId); view.classList.add('dragging');
    if (ptrs.size > 1) multi = true;   // a gesture that ever had two fingers is a pinch, never a tap
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), fov: cam.fov }; }
  });
  view.addEventListener('pointermove', e => {
    const last = ptrs.get(e.pointerId);
    if (!last) { name(e.clientX, e.clientY); return; }
    const dx = e.clientX - last[0], dy = e.clientY - last[1]; ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2 && pinch) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      cam.fov = pinch.fov * pinch.d / Math.max(10, d);
    } else if (ptrs.size === 1) {
      cam.yaw -= dx / F; cam.pitch += dy / F; dragMoved += Math.abs(dx) + Math.abs(dy);
    }
    clampCam(); if (dragMoved > 4) { unpressUp(); dismissIntro(); } else if (pinch) dismissIntro(); draw();
  });
  const end = e => {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
    if (!ptrs.size) { view.classList.remove('dragging'); if (dragMoved < 4 && !multi && e.type === 'pointerup') { dismissIntro(); click(e.clientX, e.clientY); } }
  };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  // plain scrolling is left alone; only a trackpad pinch (which browsers send as a wheel event with ctrlKey) zooms
  view.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); move = null; cam.fov *= Math.exp(e.deltaY * 0.01); clampCam(); unpressUp(); dismissIntro(); draw(); }, { passive: false });
  const zoomBy = f => { move = null; cam.fov *= f; clampCam(); unpressUp(); dismissIntro(); draw(); };
  document.getElementById('zoomIn').addEventListener('click', () => zoomBy(1 / 1.3));
  document.getElementById('zoomOut').addEventListener('click', () => zoomBy(1.3));
  let keySay = 0, fromKeys = false;
  view.addEventListener('keydown', e => {
    const st = 5 * D2R;
    const act = { ArrowLeft: () => cam.yaw -= st, ArrowRight: () => cam.yaw += st, ArrowUp: () => cam.pitch += st, ArrowDown: () => cam.pitch -= st,
      '+': () => cam.fov /= 1.15, '=': () => cam.fov /= 1.15, '-': () => cam.fov *= 1.15, '_': () => cam.fov *= 1.15 }[e.key];
    if (act) { move = null; act(); clampCam(); unpressUp(); dismissIntro(); draw(); e.preventDefault(); if (!focus) name(CX, CY); clearTimeout(keySay); keySay = setTimeout(() => announce(readout.querySelector('.note').textContent + (hover ? ` ${CONS.names[hover - 1]} is in the middle.` : '')), 700); }
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); dismissIntro(); fromKeys = true; click(CX, CY); fromKeys = false; }
    if (e.key === 'Escape' && focus) unfocus();
  });

  // name the constellation and card under the pointer, and light that constellation's stars
  function setHover(c) { if (c !== hover) { hover = c; if (c) hl = Math.min(hl, 0.3); kick(); } }
  function at(px, py) {                             // -> { ci: constellation index (0 = none), card } under a screen point
    if (!owner || !conMap) return { ci: 0, card: null };
    const [alt, az] = fromScreen(px, py, basis());
    if (alt < 0) return { ci: 0, card: null };
    const [ra, dec] = radec(alt, az, lstRad(tMs));
    const ci = conMap[(Math.min(conH - 1, Math.floor((Math.PI / 2 - dec) / Math.PI * conH)) * conW + Math.min(conW - 1, Math.floor(ra / (2 * Math.PI) * conW))) * 4];
    const v = (Math.PI / 2 - dec) / (Math.PI / 2 - U.dmin * D2R);
    const ix = Math.min(ownerW - 1, Math.floor(ra / (2 * Math.PI) * ownerW)), iy = Math.min(ownerH - 1, Math.floor(v * ownerH));
    return { ci, card: v <= 1 ? U.cards[owner[(iy * ownerW + ix) * 4] - 1] || null : null };
  }
  // which of Hall's cards shows each constellation, by the card's title (period names where they differ). The plates overlap on
  // the sky, so the card under the pointer can be a neighbour's (part of Lynx is painted from the Camelopardalis card).
  const ALIAS = { 'Triangulum': 'Triangula', 'Piscis Austrinus': 'Piscis Australis', 'Leo': 'Leo Major', 'Ophiuchus': 'Serpentarius', 'Scutum': 'Scutum Sobiesky',
    'Sculptor': 'Officina Sculptoris', 'Caelum': 'Cela Sculptoris', 'Eridanus': 'Fluvius Eridanus', 'Sextans': 'Sextans Uraniæ', 'Scorpius': 'Scorpio', 'Carina': 'Argo Navis', 'Puppis': 'Argo Navis',
    'Vela': 'Argo Navis', 'Antlia': 'Antlia Pneumatica', 'Pyxis': 'Pyxis Nautica', 'Columba': 'Columba Noachi', 'Fornax': 'Fornax Chemica', 'Musca': null };
  const PLATE = { 'Telescopium': 24 };   // plate 8's 'Telescopium Herschilii' is Herschel's telescope, a different, obsolete figure
  const CARD_OF = CONS.names.map(n => {
    if (PLATE[n]) return U.cards.find(c => c.pl === PLATE[n]) || null;
    const a = n in ALIAS ? ALIAS[n] : n; if (!a) return null;
    const re = new RegExp('(^|[ ,])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[ ,])', 'i');
    return U.cards.find(c => re.test(c.t)) || null;
  });
  const cardOf = (ci, under) => (ci && CARD_OF[ci - 1]) || under;   // the card that names it, else the one under the pointer
  const cardLine = (ci, c) => { const con = ci ? CONS.names[ci - 1] : ''; return con + (c ? `${con ? ', on the card ' : ''}<a href="${c.url}">${c.t}</a>, plate ${c.pl}` : ''); };
  function name(px, py) {
    if (focus) return;                              // while one is picked, its name and glow stay put
    const { ci, card } = at(px, py); setHover(ci); cardEl.innerHTML = cardLine(ci, cardOf(ci, card));
  }

  // ---- clicking: the first click flies to a constellation, a second lifts its card out ----
  let focusCard = null;
  function click(px, py) {
    const hit = at(px, py), ci = hit.ci, card = cardOf(ci, hit.card);
    if (!ci) { unfocus(); if (fromKeys) announce('Nothing to pick in the middle of the view: turn towards the sky.'); return; }
    if (ci === focus) { lift(card || focusCard, px, py); return; }
    pick(ci, card);
  }
  // when it is next above the horizon, from London: the first ten-minute step in the coming day with its centre up
  const peak = ci => (90 - LAT) * D2R + top[ci][1];   // the highest its northern edge ever gets over London, in radians
  const BARELY = 5 * D2R;                             // below this at its highest, it 'barely rises'
  function rises(ci) {
    const [ra, dec] = top[ci];   // the first edge to clear the horizon, not the centre
    for (let m = 10; m <= 1440; m += 10) { const t = tMs + m * 60e3; if (altaz(ra, dec, lstRad(t))[0] > 0) return t; }
    return null;
  }
  const hhmm = ms => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  const dayOf = ms => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(ms));
  function riseNote(r) {                           // ' tomorrow', and whether the sun will be up then
    const [sra, sdec] = sun(r), lit = altaz(sra, sdec, lstRad(r))[0] > 0;
    return (dayOf(r) !== dayOf(tMs) ? ' tomorrow' : '') + (lit ? ', in daylight, so you won’t see it then' : '');
  }
  function pick(ci, card, moveFocus) {
    focus = ci; focusCard = card; hover = ci; hl = Math.max(hl, 0.3);
    const [ra, dec, rad] = cent[ci], [alt, az] = altaz(ra, dec, lstRad(tMs));
    const fov = Math.max(40 * D2R, Math.min(150 * D2R, rad * 2.8));
    // lying on your back the whole sky is already in view, so stay put unless it is below the horizon
    if (!(upBtn.getAttribute('aria-pressed') === 'true' && alt >= 0)) { goTo({ yaw: az, pitch: Math.max(P_MIN, Math.min(P_MAX, alt < 0 ? 8 * D2R : alt)), fov }); unpressUp(); }
    let below = '';
    const anyUp = altaz(top[ci][0], top[ci][1], lstRad(tMs))[0] > 0;
    const pk = peak(ci), barely = pk > 0 && pk < BARELY ? `It barely rises over London, never more than ${Math.max(1, Math.round(pk / D2R))}° above the horizon. ` : '';
    if (pk <= 0) below = 'It never rises above the horizon in London. ';
    else if (alt < 0 && !anyUp) { const r = rises(ci); below = (r ? `Below the horizon now; it rises at about ${hhmm(r)}${riseNote(r)}. ` : 'Below the horizon now. ') + barely; }
    else below = barely;
    cardEl.innerHTML = '';   // the note card says all this already
    showNote(ci, card);
    if (below) ncMean.insertAdjacentHTML('afterend', `<p class="below">${below.trim()}</p>`);
    announce(`${CONS.names[ci - 1]}. ${below}Its note is open.${card && (moveFocus || fromKeys) ? ' Press Enter to lift out the card.' : ''}`);
    if (moveFocus || fromKeys) ncName.focus({ preventScroll: true });
    kick();
  }
  function unfocus(quiet) { if (!focus) return; focus = 0; focusCard = null; setHover(0); cardEl.innerHTML = ''; ncard.hidden = true; if (!quiet) announce('Note closed.'); kick(); }

  // ---- the note card: the constellation's name, what it means, and what an 1830s book said about it: Burritt's schoolbook, or Rubie's atlas where Burritt is silent ----
  const NOTES = window.URANIA_NOTES || {}, QUOTES = window.URANIA_QUOTES || {}, BUR = window.URANIA_BURRITT || {};
  const ncard = document.getElementById('ncard'), ncName = document.getElementById('ncName'), ncMean = document.getElementById('ncMean'), ncBody = document.getElementById('ncBody'),
    ncHall = document.getElementById('ncHall'), ncImg = document.getElementById('ncImg'), ncHallT = document.getElementById('ncHallT');
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function showNote(ci, card) {
    const name = CONS.names[ci - 1], q = QUOTES[name], mean = (NOTES[name] || [])[0], src = q && (BUR[q.src || 'burritt'] || {});
    ncard.querySelectorAll('.below').forEach(e => e.remove());
    ncName.textContent = name; ncMean.textContent = mean || ''; ncMean.hidden = !mean;
    ncBody.innerHTML = q
      ? `<blockquote>“${(q.sic || []).reduce((h, w) => h.replace(esc(w), `${esc(w)} [<i>sic</i>]`), esc(q.quote))}”</blockquote><p class="cite">${src.cite}${q.page ? `, p. ${q.page}` : ''}${q.heading && q.heading.toLowerCase() !== name.toLowerCase() ? `, under “${esc(q.heading)}”` : ''}. <a href="${src.url}">Read it on the Internet Archive</a></p>`
      : `<p class="none">${esc((BUR.missingFor || {})[name] || BUR.missing || 'Burritt’s schoolbook has nothing to say about this one.')}</p>`;
    ncHall.hidden = !card;
    if (card) {
      ncImg.src = `cards/pl${String(card.pl).padStart(2, '0')}-s.jpg`;
      ncHallT.innerHTML = `Sidney Hall’s card, <i>${esc(card.t)}</i>, plate ${card.pl}. <u>Lift it out</u>`;
    }
    // replay the dealing-in animation each time a new constellation is picked
    ncard.hidden = true; void ncard.offsetWidth; ncard.hidden = false; document.getElementById('ncIn').scrollTop = 0;
  }
  ncHall.onclick = () => { const r = ncHall.getBoundingClientRect(); if (focusCard) lift(focusCard, r.left + r.width / 2, r.top + r.height / 2); };
  document.getElementById('ncClose').onclick = () => { unfocus(); view.focus({ preventScroll: true }); };
  ncard.addEventListener('keydown', e => { if (e.key === 'Escape') { unfocus(); view.focus({ preventScroll: true }); } if (e.key === 'Enter' && e.target === ncName && focusCard) ncHall.click(); });

  const liftStars = document.getElementById('liftStars'), CS = window.URANIA_CARDSTARS || {}; let liftKey = -1;
  const liftEl = document.getElementById('lift'), liftImg = document.getElementById('liftImg'), liftT = document.getElementById('liftT'), liftLamp = document.getElementById('liftLamp'), liftClose = document.getElementById('liftClose');
  function lift(c, px, py) {
    if (!c) return;
    liftImg.classList.toggle('lamp', lampTarget > 0.5); liftLamp.setAttribute('aria-pressed', String(lampTarget > 0.5));
    liftImg.removeAttribute('src'); liftImg.alt = `${c.t}: Sidney Hall’s card, plate ${c.pl} of Urania’s Mirror`;
    liftKey = U.cards.indexOf(c);
    liftEl.classList.add('loading'); liftImg.onload = () => { liftEl.classList.remove('loading'); drawCardStars(); };
    liftImg.src = `cards/pl${String(c.pl).padStart(2, '0')}.jpg`;
    liftT.innerHTML = `<b>${c.t}</b>, plate ${c.pl} of <i>Urania’s Mirror</i>, by Sidney Hall, London, 1825. <a href="${c.url}">On Wikimedia Commons</a>`;
    liftEl.style.setProperty('--ox', px + 'px'); liftEl.style.setProperty('--oy', py + 'px');
    liftReturn = document.activeElement; liftEl.hidden = false; setInert(true); liftClose.focus();
  }
  // the card held to the lamp: light through each pierced star (the engraved stars the card fit matched to the catalogue)
  function drawCardStars() {
    const cs = CS[liftKey], w = liftImg.clientWidth, h = liftImg.clientHeight; if (!cs || !w) return;
    const r = Math.min(devicePixelRatio || 1, 2); liftStars.width = Math.round(w * r); liftStars.height = Math.round(h * r);
    const x = liftStars.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); x.globalCompositeOperation = 'lighter';
    const k = w / 900;
    for (const [fx, fy, v] of cs.s) {
      const px = fx * w, py = fy * h, s = Math.max(1, 2.6 * Math.pow(10, -0.4 * (v - 2) * 0.35)) * k * 2.2, a = Math.min(1, Math.pow(10, -0.4 * (v - 1) * 0.42) * 1.4), rr = s * 3.6;
      const g = x.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, `rgba(255,250,232,${a})`); g.addColorStop(0.25, `rgba(255,214,150,${a * 0.6})`); g.addColorStop(1, 'rgba(255,190,110,0)');
      x.fillStyle = g; x.beginPath(); x.arc(px, py, rr, 0, 2 * Math.PI); x.fill();
    }
  }
  addEventListener('resize', () => { if (!liftEl.hidden) drawCardStars(); });
  let liftReturn = null;
  const behind = () => [view, intro, document.querySelector('.panel.bottom'), ncard, document.getElementById('about')].filter(Boolean);
  const setInert = on => behind().forEach(el => el.inert = on);
  const drop = () => { if (liftEl.hidden) return; liftEl.hidden = true; setInert(false); (liftReturn && liftReturn.isConnected && !liftReturn.closest('[hidden]') ? liftReturn : view).focus({ preventScroll: true }); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !liftEl.hidden) { e.preventDefault(); drop(); } });
  liftClose.onclick = drop;
  liftLamp.onclick = () => { const on = liftLamp.getAttribute('aria-pressed') !== 'true'; liftLamp.setAttribute('aria-pressed', String(on)); liftImg.classList.toggle('lamp', on); };
  liftEl.addEventListener('click', e => { if (!e.target.closest('img, button, a')) drop(); });   // anywhere but the card itself, a button or a link goes back to the sky
  view.addEventListener('pointerleave', () => { if (!ptrs.size) { setHover(0); cardEl.innerHTML = ''; } });

  // an ID map's exact bytes: read back through WebGL with colour conversion off, because Safari colour-manages
  // greyscale PNGs drawn to a 2D canvas, which shifts the IDs
  function idPixels(im) {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const px = new Uint8Array(im.width * im.height * 4); gl.readPixels(0, 0, im.width, im.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(t);
    return px;
  }
  Promise.all([load(U.sky), load(U.owner), load(CONS.map), load(CONS.mapFull)]).then(([sky, own, cm, cmFull]) => {
    const tc = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tc);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cmFull);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.uniform1i(u('uCon'), 1);
    conW = cm.width; conH = cm.height; conMap = idPixels(cm);
    // each constellation's centre and angular radius, from its area on the map
    const n = CONS.names.length + 1, sum = Array.from({ length: n }, () => [0, 0, 0]), vec = (ra, dec) => [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
    const pix = (x, y) => vec((x + .5) / conW * 2 * Math.PI, Math.PI / 2 - (y + .5) / conH * Math.PI);
    for (let y = 0; y < conH; y++) for (let x = 0; x < conW; x++) { const id = conMap[(y * conW + x) * 4]; if (!id) continue; const v = pix(x, y), w = v[2] ** 2 < 1 ? Math.sqrt(1 - v[2] ** 2) : 0; sum[id][0] += v[0] * w; sum[id][1] += v[1] * w; sum[id][2] += v[2] * w; }
    const unit = sum.map(s => { const l = Math.hypot(...s) || 1; return s.map(c => c / l); }), minDot = new Array(n).fill(1);
    for (let y = 0; y < conH; y += 2) for (let x = 0; x < conW; x += 2) { const id = conMap[(y * conW + x) * 4]; if (!id) continue; const v = pix(x, y), d = v[0] * unit[id][0] + v[1] * unit[id][1] + v[2] * unit[id][2]; if (d < minDot[id]) minDot[id] = d; }
    top = Array.from({ length: n }, () => [0, -9]);
    for (let y = 0; y < conH; y++) for (let x = 0; x < conW; x++) { const id = conMap[(y * conW + x) * 4]; if (!id) continue; const dec = Math.PI / 2 - (y + .5) / conH * Math.PI; if (dec > top[id][1]) top[id] = [(x + .5) / conW * 2 * Math.PI, dec]; }
    cent = unit.map((c, i) => [((Math.atan2(c[1], c[0]) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), Math.asin(Math.max(-1, Math.min(1, c[2]))), Math.acos(minDot[i])]);
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sky); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(u('uSky'), 0); gl.uniform1f(u('uPhi'), PHI); gl.uniform1f(u('uDmin'), U.dmin * D2R); gl.uniform1f(u('uTexW'), sky.width);
    ownerW = own.width; ownerH = own.height; owner = idPixels(own);
    ready = true; layout(); suggest();
    if (AH > W * 1.2) { cam.pitch = FACE.pitch = 42 * D2R; draw(); }   // a tall phone screen: tip the view up so less of it is ground
    view.focus({ preventScroll: true });
  }).catch(err => { readout.textContent = 'The sky could not be drawn in this browser.'; console.error(err); });
  addEventListener('resize', layout);
  // ---- find a constellation (in the About text): by name or by what it shows; picking one goes back up to the sky ----
  const findIn = document.getElementById('findIn'), findList = document.getElementById('findList');
  const ENTRIES = CONS.names.map((n, i) => ({ ci: i + 1, n, m: ((NOTES[n] || [])[0] || '') }));
  const upNow = ci => top[ci] && altaz(top[ci][0], top[ci][1], lstRad(Date.now()))[0] > 0;
  const FAMOUS = ['Orion', 'Ursa Major', 'Cassiopeia', 'Cygnus', 'Leo', 'Scorpius', 'Taurus', 'Lyra', 'Gemini', 'Pegasus'];
  function suggest() {                              // the placeholder names two well-known ones that are up now
    const up = FAMOUS.filter(n => upNow(CONS.names.indexOf(n) + 1)).slice(0, 2);
    if (up.length === 2) findIn.placeholder = `Try ${up[0]} or ${up[1]}`;
  }
  let matches = [], sel = -1;
  function rank(e, q) {                             // name first, then a whole word of what it shows ('bear'), then part of a name, then the start of a word
    const n = e.n.toLowerCase(), m = e.m.toLowerCase(), words = m.split(/[^a-zæœ']+/);
    return n.startsWith(q) ? 0 : (words.includes(q) || (q.includes(' ') && m.includes(q))) ? 1 : n.includes(q) ? 2 : words.some(w => w.startsWith(q)) ? 3 : 9;
  }
  const meanCase = m => m.replace(/^(The|A|An) /, w => w.toLowerCase());   // 'the great bear', but 'Berenice’s hair' keeps its capital
  const rowNote = ci => peak(ci) < BARELY ? (upNow(ci) ? 'just above the horizon' : 'barely rises') : upNow(ci) ? 'up now' : 'below the horizon';
  let saySoon = 0;
  function showMatches() {
    const q = findIn.value.trim().toLowerCase();
    if (!q) { matches = []; } else {
      matches = ENTRIES.filter(e => !top[e.ci] || peak(e.ci) > 0).map(   // never-risers are left out: London can't see them
        e => [rank(e, q), e]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].n.localeCompare(b[1].n)).slice(0, 7).map(([, e]) => e);
    }
    sel = matches.length ? 0 : -1;
    findList.innerHTML = matches.map((e, i) => `<li role="option" id="fo${i}" aria-selected="${i === sel}"><span>${e.n}${e.m ? `, <i>${meanCase(e.m)}</i>` : ''}</span><small>${rowNote(e.ci)}</small></li>`).join('')
      || (q ? `<li role="option" aria-disabled="true"><span>${(n => n ? `${n} never rises over London` : 'No constellation by that name')((ENTRIES.filter(e => rank(e, q) < 9).sort((a, b) => rank(a, q) - rank(b, q))[0] || {}).n)}</span></li>` : '');
    findList.hidden = !findList.innerHTML; findIn.setAttribute('aria-expanded', String(!findList.hidden));
    if (sel >= 0) findIn.setAttribute('aria-activedescendant', 'fo' + sel); else findIn.removeAttribute('aria-activedescendant');
    clearTimeout(saySoon);                          // after a pause in typing, say how many came up
    if (q) saySoon = setTimeout(() => announce(matches.length ? `${matches.length} ${matches.length === 1 ? 'suggestion' : 'suggestions'}; use the arrow keys to choose.` : findList.textContent), 600);
  }
  function mark(i) { sel = i; [...findList.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i))); findIn.setAttribute('aria-activedescendant', 'fo' + i); }
  function choose(e) {
    findIn.value = e.n; findList.hidden = true; findIn.setAttribute('aria-expanded', 'false');
    scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    dismissIntro(); unfocus(true); pick(e.ci, CARD_OF[e.ci - 1] || null, true);
  }
  findIn.addEventListener('focus', suggest);
  findIn.addEventListener('input', showMatches);
  findIn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' && matches.length) { e.preventDefault(); mark((sel + 1) % matches.length); }
    else if (e.key === 'ArrowUp' && matches.length) { e.preventDefault(); mark((sel - 1 + matches.length) % matches.length); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); choose(matches[sel]); }
    else if (e.key === 'Escape') { findList.hidden = true; findIn.setAttribute('aria-expanded', 'false'); }
  });
  findList.addEventListener('mousedown', e => e.preventDefault());   // keep focus in the box while clicking a suggestion
  findList.addEventListener('click', e => { const li = e.target.closest('li[id]'); if (li) choose(matches[+li.id.slice(2)]); });
  findIn.addEventListener('blur', () => { findList.hidden = true; findIn.setAttribute('aria-expanded', 'false'); });
})();
