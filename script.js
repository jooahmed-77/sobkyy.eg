(() => {
  'use strict';

  // ---------- Settings ----------
  const TEXT = 'sobkyy';        // the 3D word that appears in the muzzle flash
  const SOON = 'Soon';          // typed on the site after the intro
  const SKIP_IF_SEEN = true;    // play the intro once per browser session (add ?intro to the URL to replay it)
  const LOAD_TIMEOUT = 6000;    // ms to wait for the 3D libraries before showing the site anyway
  const SEEN_KEY = 'sobkyy-intro-seen';
  const LIBS = [
    'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js'
  ];

  const $ = (id) => document.getElementById(id);
  const intro = $('intro'), site = $('site'), canvas = $('introCanvas');
  const flashEl = $('flash'), bars = [$('barT'), $('barB')], soonEl = $('soon');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let finished = false, tl = null, raf = 0, renderer = null, scene = null;
  const cleanups = [];   // undone when the intro ends (listeners, tweens)

  const wasSeen = () => { try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; } };
  const markSeen = () => { try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* storage blocked */ } };

  function typeSoon() {
    let i = 0;
    const id = setInterval(() => {
      soonEl.textContent = SOON.slice(0, ++i);
      if (i >= SOON.length) clearInterval(id);
    }, 230);
  }

  // free GPU memory: geometries, materials, textures, then the WebGL context itself
  function disposeGL() {
    if (!renderer) return;
    if (scene) {
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        mats.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
      if (scene.environment) scene.environment.dispose();
    }
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null;
  }

  function finish() {
    if (finished) return;
    finished = true;
    markSeen();
    if (tl) tl.kill();
    cancelAnimationFrame(raf);
    cleanups.forEach((fn) => fn());
    intro.classList.add('hide');
    site.classList.add('show');
    if (!reduced) setTimeout(typeSoon, 700);
    setTimeout(() => { intro.remove(); disposeGL(); }, 1000);
  }

  // skip: button or Escape key
  $('skip').addEventListener('click', finish);
  const onKey = (e) => { if (e.key === 'Escape') finish(); };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  // the HTML keeps "Soon" as a no-JS fallback; with JS it gets typed instead
  if (!reduced) soonEl.textContent = '';

  const replay = new URLSearchParams(location.search).has('intro');
  if (reduced || (SKIP_IF_SEEN && wasSeen() && !replay)) {
    finish();
    return;
  }

  // Load the 3D libraries from here (not with <script> tags) so a slow or
  // blocked CDN can never leave the visitor on a black screen.
  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('failed to load ' + src));
    document.head.appendChild(s);
  });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('3D libraries timed out')), LOAD_TIMEOUT);
  });
  Promise.race([Promise.all(LIBS.map(loadScript)), timeout])
    .then(() => { clearTimeout(timer); start(); })
    .catch((err) => { console.warn('[intro]', err); finish(); });

  function start() {
    if (finished) return;
    if (!window.THREE || !window.gsap) throw new Error('3D libraries missing');
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    } catch (e) {
      finish();
      return;
    }

    // ---------- Renderer, scene, camera ----------
    const W = () => window.innerWidth;
    const H = () => window.innerHeight;
    const isMobile = W() < 700;
    const aspect0 = W() / H();
    const Z_T = 12;       // camera distance for the title shot
    const TY = 3.3;       // height of the 3D word
    const IX = 0.3;       // x position of the 3D word
    const zShot = aspect0 < 1 ? 9.5 : 5.8;   // gun close-up distance

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(W(), H(), false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0;          // fades in from black
    renderer.outputEncoding = THREE.sRGBEncoding;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    const camera = new THREE.PerspectiveCamera(50, W() / H(), 0.1, 200);
    const cam = { x: 3.2, y: 0.2, z: zShot + 2.5 };
    const look = { x: -1.2, y: -0.3, z: 0 };

    // ---------- Studio reflections (what makes the metal look real) ----------
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x020203);
    const panel = (w, h, c, x, y, z, rx, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      envScene.add(m);
    };
    panel(12, 1.6, new THREE.Color(6, 6, 6), 0, 6, 0, Math.PI / 2, 0);                 // top strip
    panel(1.6, 9, new THREE.Color(2.4, 3.2, 4.4), -6, 0, 0, 0, Math.PI / 2);          // cool left
    panel(1.6, 9, new THREE.Color(4.4, 2.4, 1.1), 6, 0, 1, 0, Math.PI / 2);           // warm right
    panel(10, 2, new THREE.Color(2, 2, 2), 0, 1, -6, 0, 0);                            // back
    panel(6, 3, new THREE.Color(0.7, 0.7, 0.8), 0, -1, 6, 0, 0);                       // front fill
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.03).texture;
    pm.dispose();

    const rimLight = new THREE.DirectionalLight(0x9fb8ff, 1.2);
    rimLight.position.set(-4, 5, -6);
    scene.add(rimLight);
    const keyLight = new THREE.DirectionalLight(0xffd0a0, 0.8);
    keyLight.position.set(5, 3, 5);
    scene.add(keyLight);
    const sweep = new THREE.PointLight(0xffffff, 0, 12, 2);   // light that glides across the metal
    sweep.position.set(-3, 1, 3);
    scene.add(sweep);
    const flashLight = new THREE.PointLight(0xff8a2a, 0, 30, 1.5);
    scene.add(flashLight);

    // ---------- The revolver ----------
    function woodTex() {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#3a2112';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 160; i++) {
        const y = Math.random() * 256;
        g.strokeStyle = i % 2 ? 'rgba(95,55,28,0.28)' : 'rgba(18,9,4,0.32)';
        g.lineWidth = 0.5 + Math.random() * 2.5;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 4);
        g.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.center.set(0.5, 0.5);
      t.rotation = 1.3;
      return t;
    }

    const steel = new THREE.MeshStandardMaterial({ color: 0xa9afba, metalness: 1, roughness: 0.22 });
    const blued = new THREE.MeshStandardMaterial({ color: 0x20242c, metalness: 1, roughness: 0.3 });
    const woodM = new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.5, metalness: 0.05 });
    const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const flute = new THREE.MeshStandardMaterial({ color: 0x050607, metalness: 1, roughness: 0.5 });

    const gunRoot = new THREE.Group();
    gunRoot.position.set(-1.8, -1.1, 0);
    gunRoot.rotation.y = -1.0;
    scene.add(gunRoot);
    const tilt = new THREE.Group();
    tilt.rotation.z = 0.8;                    // barrel points up and to the right
    gunRoot.add(tilt);

    const ext = (shape, depth, bev) => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 24
      });
      g.translate(0, 0, -depth / 2);
      return g;
    };
    const add = (geo, mat, x, y, z, parent) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      (parent || tilt).add(m);
      return m;
    };

    // receiver (the frame) with a window that shows the drum
    const rec = new THREE.Shape();
    rec.moveTo(0.5, 0.3); rec.lineTo(-0.42, 0.3); rec.lineTo(-0.6, 0.2);
    rec.lineTo(-0.6, -0.1); rec.lineTo(-0.25, -0.3); rec.lineTo(0.5, -0.3); rec.closePath();
    const win = new THREE.Path();
    win.moveTo(-0.3, -0.2); win.lineTo(0.42, -0.2); win.lineTo(0.42, 0.2); win.lineTo(-0.3, 0.2); win.closePath();
    rec.holes.push(win);
    add(ext(rec, 0.5, 0.025), steel, 0, 0, 0);

    // grip: steel backstrap + walnut panels
    const grip = new THREE.Shape();
    grip.moveTo(-0.6, 0.1);
    grip.bezierCurveTo(-0.8, -0.3, -1.0, -0.8, -1.1, -1.2);
    grip.lineTo(-0.62, -1.24);
    grip.bezierCurveTo(-0.55, -0.9, -0.45, -0.6, -0.3, -0.3);
    grip.lineTo(-0.3, 0.1);
    grip.closePath();
    add(ext(grip, 0.2, 0.02), steel, 0, 0, 0);
    const wood = add(ext(grip, 0.36, 0.03), woodM, -0.075, -0.0455, 0);
    wood.scale.set(0.9, 0.93, 1);

    // trigger guard + trigger
    const guard = add(new THREE.TorusGeometry(0.28, 0.03, 10, 32, Math.PI), steel, 0, -0.3, 0);
    guard.rotation.z = Math.PI;
    const trig = add(new THREE.BoxGeometry(0.04, 0.2, 0.05), steel, -0.02, -0.2, 0);
    trig.rotation.z = 0.3;

    // hammer (pivots so it can cock and fall)
    const hammer = new THREE.Group();
    hammer.position.set(-0.55, 0.2, 0);
    tilt.add(hammer);
    const hs = new THREE.Shape();
    hs.moveTo(0, 0); hs.lineTo(-0.1, 0.08); hs.lineTo(-0.28, 0.3); hs.lineTo(-0.2, 0.4);
    hs.lineTo(-0.04, 0.22); hs.lineTo(0.1, 0.1); hs.closePath();
    add(ext(hs, 0.1, 0.012), steel, 0, 0, 0, hammer);

    // revolving drum with 6 chambers and flutes (rotates when cocking)
    const drum = new THREE.Group();
    drum.position.set(0.06, 0, 0);
    tilt.add(drum);
    const dc = add(new THREE.CylinderGeometry(0.31, 0.31, 0.8, 64), blued, 0, 0, 0, drum);
    dc.rotation.z = Math.PI / 2;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const fr = add(new THREE.CircleGeometry(0.06, 24), black, 0.401, 0.19 * Math.cos(a), 0.19 * Math.sin(a), drum);
      fr.rotation.y = Math.PI / 2;
      const rr = add(new THREE.CircleGeometry(0.06, 24), black, -0.401, 0.19 * Math.cos(a), 0.19 * Math.sin(a), drum);
      rr.rotation.y = -Math.PI / 2;
      const a2 = a + Math.PI / 6;
      const fl = add(new THREE.BoxGeometry(0.55, 0.03, 0.12), flute, 0, 0.31 * Math.cos(a2), 0.31 * Math.sin(a2), drum);
      fl.rotation.x = a2;
    }

    // barrel, muzzle, front sight, ejector rod
    const barrel = add(new THREE.CylinderGeometry(0.1, 0.115, 2.2, 40), blued, 1.6, 0.19, 0);
    barrel.rotation.z = Math.PI / 2;
    const ring = add(new THREE.TorusGeometry(0.108, 0.018, 12, 40), blued, 2.69, 0.19, 0);
    ring.rotation.y = Math.PI / 2;
    const bore = add(new THREE.CircleGeometry(0.062, 24), black, 2.701, 0.19, 0);
    bore.rotation.y = Math.PI / 2;
    add(new THREE.BoxGeometry(0.05, 0.07, 0.03), blued, 2.6, 0.32, 0);
    const rod = add(new THREE.CylinderGeometry(0.045, 0.045, 1.45, 20), blued, 1.25, -0.05, 0);
    rod.rotation.z = Math.PI / 2;
    add(new THREE.SphereGeometry(0.05, 16, 12), blued, 1.98, -0.05, 0);

    // ---------- 3D word made of glowing cubes ----------
    const visH = 2 * Z_T * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const worldW = 8;   // the word is built at this width, then scaled to fit the screen
    const fitScale = () => Math.min(visH * camera.aspect * 0.86, worldW) / worldW;

    const cw = 900, ch = 260, step = 6;
    const tc = document.createElement('canvas');
    tc.width = cw; tc.height = ch;
    const tg = tc.getContext('2d', { willReadFrequently: true });
    const fontOf = (s) => `900 ${s}px 'Arial Black', Impact, Arial, sans-serif`;
    tg.font = fontOf(100);
    const fs = Math.min((100 * 860) / tg.measureText(TEXT).width, ch * 0.8);
    tg.font = fontOf(fs);
    tg.textAlign = 'center';
    tg.textBaseline = 'middle';
    tg.fillStyle = '#fff';
    tg.fillText(TEXT, cw / 2, ch / 2);
    const td = tg.getImageData(0, 0, cw, ch).data;

    const unit = worldW / cw;
    const cs = unit * step;
    const maxD = (worldW / 2) * 1.05;
    const data = [];
    for (let y = 0; y + 3 < ch; y += step) {
      for (let x = 0; x + 3 < cw; x += step) {
        if (td[((y + 3) * cw + (x + 3)) * 4 + 3] > 128) {
          const tx = (x + 3 - cw / 2) * unit, ty = -(y + 3 - ch / 2) * unit;
          data.push({
            tx, ty,
            dl: Math.min(1, Math.hypot(tx, ty) / maxD) * 0.7 + Math.random() * 0.3,
            rx: (Math.random() - 0.5) * 6, ry: (Math.random() - 0.5) * 6
          });
        }
      }
    }
    if (!data.length) { finish(); return; }

    const textMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xff6a00, emissiveIntensity: 1.6, metalness: 0.3, roughness: 0.35
    });
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(cs * 0.94, cs * 0.94, cs * 1.8), textMat, data.length);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    inst.position.set(IX, TY, 0);
    inst.scale.setScalar(fitScale());
    scene.add(inst);

    const origin = new THREE.Vector3();
    const o = new THREE.Object3D();
    const back = (p) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2);

    function placeText(r) {
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        const p = Math.min(1, Math.max(0, r * 1.7 - d.dl * 0.7));
        const e = 1 - Math.pow(1 - p, 3);
        o.position.set(
          origin.x + (d.tx - origin.x) * e,
          origin.y + (d.ty - origin.y) * e + Math.sin(e * Math.PI) * 0.8,
          origin.z * (1 - e)
        );
        o.rotation.set(d.rx * (1 - e), d.ry * (1 - e), 0);
        o.scale.setScalar(p <= 0 ? 0.0001 : Math.max(back(p), 0.0001));
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    }
    placeText(0);

    // ---------- Gunshot effects: flame, flash, sparks, smoke, shockwave ----------
    const radial = (stops, size) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      stops.forEach((s) => gr.addColorStop(s[0], s[1]));
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      return new THREE.CanvasTexture(c);
    };
    const spriteMat = (map, additive) => new THREE.SpriteMaterial({
      map, transparent: true, opacity: 0, depthWrite: false, fog: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });

    const flash = new THREE.Sprite(spriteMat(radial([
      [0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,225,150,0.95)'], [0.5, 'rgba(255,120,30,0.5)'], [1, 'rgba(255,80,0,0)']
    ], 128), true));
    flash.scale.set(0.3, 0.3, 1);
    scene.add(flash);

    // flame jet shooting out along the barrel
    const fc = document.createElement('canvas');
    fc.width = 256; fc.height = 128;
    const fg = fc.getContext('2d');
    fg.translate(0, 64);
    fg.scale(1, 0.35);
    const fgr = fg.createRadialGradient(36, 0, 0, 36, 0, 128);
    fgr.addColorStop(0, 'rgba(255,255,240,1)');
    fgr.addColorStop(0.25, 'rgba(255,190,90,0.9)');
    fgr.addColorStop(0.6, 'rgba(255,90,20,0.4)');
    fgr.addColorStop(1, 'rgba(255,60,0,0)');
    fg.fillStyle = fgr;
    fg.fillRect(0, -200, 256, 400);
    const cone = new THREE.Sprite(spriteMat(new THREE.CanvasTexture(fc), true));
    cone.center.set(0.12, 0.5);
    cone.scale.set(4.5, 1.6, 1);
    scene.add(cone);

    const smokeTex = radial([[0, 'rgba(170,170,180,0.6)'], [1, 'rgba(120,120,130,0)']], 128);
    const smoke = [];
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Sprite(spriteMat(smokeTex, false));
      scene.add(s);
      smoke.push(s);
    }

    const SN = 140;
    const sPos = new Float32Array(SN * 3);
    const sVel = [];
    for (let i = 0; i < SN; i++) sVel.push([0, 0, 0]);
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    const sparks = new THREE.Points(sGeo, new THREE.PointsMaterial({
      color: 0xffb347, size: 0.09, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sparks.frustumCulled = false;
    scene.add(sparks);

    const wave = new THREE.Mesh(
      new THREE.RingGeometry(0.985, 1, 96),
      new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    wave.scale.setScalar(0.1);
    scene.add(wave);

    // ---------- Timeline (about 8 seconds) ----------
    const rev = { v: 0 };
    const shake = { a: 0 };
    const fireP = new THREE.Vector3();
    const fireDir = new THREE.Vector3();
    const muzzle = new THREE.Vector3();
    const dirW = new THREE.Vector3(1, 0, 0);
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();
    let firing = false, sparkT = 0, lightFollow = true, fired = false;

    function fire() {
      fired = true;
      firing = true;
      fireP.copy(muzzle);
      fireDir.copy(dirW);
      for (let i = 0; i < SN; i++) {
        const sp = 3 + Math.random() * 9;
        sVel[i][0] = fireDir.x * sp + (Math.random() - 0.5) * 3;
        sVel[i][1] = fireDir.y * sp + (Math.random() - 0.5) * 3;
        sVel[i][2] = fireDir.z * sp + (Math.random() - 0.5) * 4;
      }
      smoke.forEach((s, i) => {
        s.position.copy(fireP).addScaledVector(fireDir, i * 0.12);
        s.scale.set(0.4, 0.4, 1);
        gsap.to(s.position, {
          x: s.position.x + fireDir.x * 1.2 + (Math.random() - 0.5) * 0.6,
          y: s.position.y + fireDir.y * 1.2 + 1.2, duration: 2.2, ease: 'power2.out'
        });
        gsap.to(s.scale, { x: 2.6, y: 2.6, duration: 2.2 });
        gsap.fromTo(s.material, { opacity: 0.45 }, { opacity: 0, duration: 2.2, ease: 'power1.in' });
      });
    }

    tl = gsap.timeline({ onComplete: finish });
    tl
      // Shot 1: the revolver appears out of the dark; a light glides over the metal
      .to(renderer, { toneMappingExposure: 1.05, duration: 1.6, ease: 'power1.in' }, 0)
      .to(gunRoot.rotation, { y: -0.3, duration: 3.3, ease: 'power1.inOut' }, 0)
      .to(cam, { x: 0.4, y: 0.3, z: zShot, duration: 3.3, ease: 'power1.inOut' }, 0)
      .to(look, { x: -1.0, y: -0.2, duration: 3.3, ease: 'power1.inOut' }, 0)
      .set(sweep, { intensity: 5 }, 0.6)
      .to(sweep.position, { x: 5, duration: 1.8, ease: 'power1.inOut' }, 0.6)
      .to(sweep, { intensity: 0, duration: 0.4 }, 2.0)
      // the hammer cocks and the drum turns
      .to(hammer.rotation, { z: 0.55, duration: 0.35, ease: 'power1.out' }, 2.3)
      .to(drum.rotation, { x: Math.PI / 3, duration: 0.35, ease: 'power1.out' }, 2.3)
      // BANG
      .call(fire, null, 3.4)
      .to(hammer.rotation, { z: 0, duration: 0.05, ease: 'power4.in' }, 3.4)
      .to(tilt.rotation, { z: 1.12, duration: 0.06, ease: 'power3.out' }, 3.4)
      .to(tilt.rotation, { z: 0.8, duration: 0.8, ease: 'elastic.out(1,0.4)' }, 3.46)
      .to(tilt.position, { x: -0.3, duration: 0.06, ease: 'power3.out' }, 3.4)
      .to(tilt.position, { x: 0, duration: 0.7, ease: 'power2.out' }, 3.46)
      .to(flash.material, { opacity: 1, duration: 0.02 }, 3.4)
      .fromTo(flash.scale, { x: 0.3, y: 0.3 }, { x: 7, y: 7, duration: 0.14, ease: 'power4.out', immediateRender: false }, 3.4)
      .to(flash.material, { opacity: 0, duration: 0.5, ease: 'power2.in' }, 3.45)
      .to(cone.material, { opacity: 1, duration: 0.02 }, 3.4)
      .to(cone.material, { opacity: 0, duration: 0.35, ease: 'power2.in' }, 3.42)
      .to(flashLight, { intensity: 14, duration: 0.04 }, 3.4)
      .to(flashLight, { intensity: 2.2, duration: 0.7, ease: 'power2.out' }, 3.45)
      .set(sparks.material, { opacity: 1 }, 3.4)
      .to(sparks.material, { opacity: 0, duration: 1.3, ease: 'power1.in' }, 3.45)
      .set(wave.material, { opacity: 0.9 }, 3.4)
      .to(wave.scale, { x: 12, y: 12, z: 12, duration: 0.9, ease: 'power2.out' }, 3.4)
      .to(wave.material, { opacity: 0, duration: 0.9 }, 3.4)
      .set(shake, { a: 0.35 }, 3.4)
      .to(shake, { a: 0, duration: 0.6, ease: 'power2.out' }, 3.4)
      .set(flashEl, { backgroundColor: '#ff9a3c', opacity: 0.6 }, 3.4)
      .to(flashEl, { opacity: 0, duration: 0.35 }, 3.42)
      .set(flashEl, { backgroundColor: '#ffffff' }, 6.0)
      // The name bursts out of the muzzle flash in 3D
      .to(rev, { v: 1, duration: 1.7, ease: 'power2.out' }, 3.45)
      // Shot 2: camera pulls up and back to frame the name
      .to(cam, { x: IX, y: TY - 0.2, z: Z_T, duration: 1.8, ease: 'power2.inOut' }, 3.5)
      .to(look, { x: IX, y: TY, z: 0, duration: 1.8, ease: 'power2.inOut' }, 3.5)
      .call(() => { lightFollow = false; }, null, 4.0)
      .to(flashLight.position, { x: IX, y: TY, z: 5, duration: 0.8 }, 4.0)
      .to(flashLight, { intensity: 1.2, duration: 1, ease: 'power1.out' }, 4.2)
      .to(textMat.emissive, { r: 0.3, g: 0.15, b: 0.05, duration: 1.5 }, 4.2)
      .to(textMat, { emissiveIntensity: 0.7, duration: 1.5 }, 4.2)
      // Shot 3: fly through the letters into white, then the site types "Soon"
      .to(bars, { height: 0, duration: 0.8, ease: 'power2.in' }, 5.9)
      .to(cam, { y: TY, z: -3, duration: 1.5, ease: 'power3.in' }, 6.2)
      .to(flashEl, { opacity: 1, duration: 0.6, ease: 'power2.in' }, 7.0);

    // ---------- Render loop ----------
    const par = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointer = (e) => {
      par.tx = (e.clientX / W() - 0.5) * 2;
      par.ty = (e.clientY / H() - 0.5) * 2;
    };
    const onResize = () => {
      camera.aspect = W() / H();
      camera.updateProjectionMatrix();
      renderer.setSize(W(), H(), false);
      inst.scale.setScalar(fitScale());   // keep the word fitting the screen
    };
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('resize', onResize);
    cleanups.push(
      () => window.removeEventListener('pointermove', onPointer),
      () => window.removeEventListener('resize', onResize),
      () => smoke.forEach((s) => gsap.killTweensOf([s.position, s.scale, s.material]))
    );

    const clock = new THREE.Clock();
    let lastRev = 0, bobT0 = -1;

    function loop() {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      // muzzle position and barrel direction follow the gun (including recoil)
      tilt.getWorldPosition(tmpA);
      tmpB.set(1, 0, 0);
      tilt.localToWorld(tmpB);
      dirW.copy(tmpB).sub(tmpA).normalize();
      tmpB.set(2.71, 0.19, 0);
      muzzle.copy(tilt.localToWorld(tmpB));

      if (rev.v < 0.01) {
        const k = inst.scale.x;   // the word is scaled to fit the screen
        origin.set((muzzle.x - IX) / k, (muzzle.y - TY) / k, muzzle.z / k);
      }
      if (lightFollow) flashLight.position.copy(muzzle);
      flash.position.copy(muzzle);
      cone.position.copy(muzzle);
      tmpB.copy(dirW).transformDirection(camera.matrixWorldInverse);
      cone.material.rotation = Math.atan2(tmpB.y, tmpB.x);

      if (!fired) gunRoot.position.y = -1.1 + Math.sin(t * 1.1) * 0.04;

      if (firing) {
        sparkT += dt;
        for (let i = 0; i < SN; i++) {
          const v = sVel[i];
          sPos[i * 3] = fireP.x + v[0] * sparkT;
          sPos[i * 3 + 1] = fireP.y + v[1] * sparkT - 3 * sparkT * sparkT;
          sPos[i * 3 + 2] = fireP.z + v[2] * sparkT;
        }
        sGeo.attributes.position.needsUpdate = true;
        wave.position.copy(fireP);
        wave.lookAt(camera.position);
      }

      if (Math.abs(rev.v - lastRev) > 0.0001) { placeText(rev.v); lastRev = rev.v; }
      if (rev.v >= 1) {
        if (bobT0 < 0) bobT0 = t;   // float starts from 0 so there is no jump
        inst.position.y = TY + Math.sin((t - bobT0) * 1.2) * 0.05;
      }

      par.x += (par.tx - par.x) * 0.05;
      par.y += (par.ty - par.y) * 0.05;
      camera.position.set(
        cam.x + par.x * 0.4 + (Math.random() - 0.5) * shake.a,
        cam.y - par.y * 0.25 + (Math.random() - 0.5) * shake.a,
        cam.z
      );
      camera.lookAt(look.x, look.y, Math.min(look.z, cam.z - 5));
      renderer.render(scene, camera);
    }
    loop();
  }
})();
