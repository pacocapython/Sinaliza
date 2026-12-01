// Boneca 2D "Lia": desenho em SVG com braços articulados e animação por quadros-chave.
// Ângulos em graus. Em um braço apontando para baixo, rotate(θ) leva a ponta para (-sen θ, cos θ).
// O braço do lado direito da tela usa ângulos negativos para abrir para fora e para cima.
const SVG_NS = 'http://www.w3.org/2000/svg';

const COLORS = { skin: '#e0ac84', hair: '#2b2118', shirt: '#0b5fa5', sleeve: '#084a82', eye: '#1b1b1b' };

function svgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  children.flat().forEach((child) => child && node.append(child));
  return node;
}

export const REST_POSE = { rs: -6, re: -4, rh: 'fist', ls: -6, le: -4, lh: 'fist' };

// Animações de DEMONSTRAÇÃO. Não foram revisadas por intérpretes de Libras.
// Cada quadro: t = instante em ms; pose = valores que mudam a partir dali.
const BACK_TO_REST = { rs: -6, re: -4, rh: 'fist' };
export const SIGN_MOTIONS = {
  tchau: [
    { t: 450, pose: { rs: -150, re: 0, rh: 'open' } },
    { t: 750, pose: { re: 28 } },
    { t: 1050, pose: { re: -28 } },
    { t: 1350, pose: { re: 28 } },
    { t: 1650, pose: { re: -28 } },
    { t: 1950, pose: { re: 0 } },
    { t: 2450, pose: BACK_TO_REST }
  ],
  oi: [
    { t: 450, pose: { rs: -165, re: -35, rh: 'open' } },
    { t: 700, pose: { re: -55 } },
    { t: 950, pose: { re: -35 } },
    { t: 1200, pose: { re: -55 } },
    { t: 1450, pose: { re: -35 } },
    { t: 1950, pose: BACK_TO_REST }
  ],
  sim: [
    { t: 450, pose: { rs: 25, re: 150, rh: 'fist' } },
    { t: 700, pose: { rs: 40 } },
    { t: 950, pose: { rs: 25 } },
    { t: 1200, pose: { rs: 40 } },
    { t: 1450, pose: { rs: 25 } },
    { t: 1950, pose: BACK_TO_REST }
  ],
  nao: [
    { t: 450, pose: { rs: 25, re: 150, rh: 'index' } },
    { t: 700, pose: { re: 125 } },
    { t: 950, pose: { re: 175 } },
    { t: 1200, pose: { re: 125 } },
    { t: 1450, pose: { re: 175 } },
    { t: 1700, pose: { re: 150 } },
    { t: 2200, pose: BACK_TO_REST }
  ]
};

function buildHand(prefix) {
  const skin = { fill: COLORS.skin };
  const finger = { stroke: COLORS.skin, 'stroke-width': 3.6, 'stroke-linecap': 'round' };
  const open = svgEl(
    'g',
    { 'data-hand': `${prefix}-open` },
    svgEl('ellipse', { cx: 0, cy: 8, rx: 7.5, ry: 8, ...skin }),
    ...[-5.2, -1.8, 1.8, 5.2].map((x) => svgEl('line', { x1: x, y1: 14, x2: x, y2: 25, ...finger }))
  );
  const fist = svgEl('g', { 'data-hand': `${prefix}-fist` }, svgEl('circle', { cx: 0, cy: 8, r: 8.5, ...skin }));
  const index = svgEl(
    'g',
    { 'data-hand': `${prefix}-index` },
    svgEl('circle', { cx: 0, cy: 8, r: 8.5, ...skin }),
    svgEl('line', { x1: 0, y1: 13, x2: 0, y2: 31, ...finger, 'stroke-width': 4.2 })
  );
  return [open, fist, index];
}

function buildArm(prefix, shoulderTransform) {
  const arm = svgEl('g', { transform: shoulderTransform });
  const upper = svgEl('g', { 'data-part': `${prefix}-upper` });
  const fore = svgEl('g', { 'data-part': `${prefix}-fore`, transform: 'translate(0 45)' });
  upper.append(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 45, stroke: COLORS.sleeve, 'stroke-width': 15, 'stroke-linecap': 'round' }));
  fore.append(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 38, stroke: COLORS.sleeve, 'stroke-width': 13, 'stroke-linecap': 'round' }));
  const hand = svgEl('g', { transform: 'translate(0 38)' }, ...buildHand(prefix));
  fore.append(hand);
  upper.append(fore);
  arm.append(upper);
  return arm;
}

/** Ícone só do rosto, para o botão flutuante. */
export function createFaceIcon() {
  return svgEl(
    'svg',
    { viewBox: '40 20 120 110', width: 56, height: 56, 'aria-hidden': 'true', focusable: 'false' },
    svgEl('circle', { cx: 100, cy: 75, r: 52, fill: COLORS.shirt }),
    svgEl('circle', { cx: 100, cy: 72, r: 36, fill: COLORS.skin }),
    svgEl('path', { d: 'M64 68c0-24 16-38 36-38s36 14 36 38c-8-14-20-20-36-20s-28 6-36 20z', fill: COLORS.hair }),
    svgEl('circle', { cx: 86, cy: 74, r: 3.8, fill: COLORS.eye }),
    svgEl('circle', { cx: 114, cy: 74, r: 3.8, fill: COLORS.eye }),
    svgEl('path', { d: 'M88 90q12 9 24 0', fill: 'none', stroke: COLORS.eye, 'stroke-width': 3, 'stroke-linecap': 'round' })
  );
}

/** Cria a boneca dentro de `container` e devolve os controles. */
export function createAvatar(container, { reducedMotion = () => false } = {}) {
  const pose = { ...REST_POSE };

  const torso = svgEl('rect', { x: 58, y: 108, width: 84, height: 100, rx: 28, fill: COLORS.shirt });
  const rightArm = buildArm('r', 'translate(138 128)');
  const leftArm = buildArm('l', 'translate(62 128) scale(-1 1)');
  const eyeL = svgEl('circle', { cx: 86, cy: 70, r: 3.8, fill: COLORS.eye });
  const eyeR = svgEl('circle', { cx: 114, cy: 70, r: 3.8, fill: COLORS.eye });
  const mouth = svgEl('ellipse', { cx: 100, cy: 89, rx: 8, ry: 2.2, fill: '#7a2e2e' });
  const head = svgEl(
    'g',
    { 'data-part': 'head' },
    svgEl('rect', { x: 90, y: 100, width: 20, height: 14, fill: COLORS.skin }),
    svgEl('circle', { cx: 100, cy: 68, r: 36, fill: COLORS.skin }),
    svgEl('path', { d: 'M64 64c0-24 16-38 36-38s36 14 36 38c-8-14-20-20-36-20s-28 6-36 20z', fill: COLORS.hair }),
    eyeL,
    eyeR,
    mouth
  );

  const svg = svgEl(
    'svg',
    { viewBox: '0 0 200 210', class: 'lia-svg', 'aria-hidden': 'true', focusable: 'false' },
    svgEl('g', { class: 'lia-body' }, torso, head, leftArm, rightArm)
  );
  container.replaceChildren(svg);

  const parts = {
    rUpper: svg.querySelector('[data-part="r-upper"]'),
    rFore: svg.querySelector('[data-part="r-fore"]'),
    lUpper: svg.querySelector('[data-part="l-upper"]'),
    lFore: svg.querySelector('[data-part="l-fore"]')
  };
  const hands = [...svg.querySelectorAll('[data-hand]')];

  function apply() {
    parts.rUpper.setAttribute('transform', `rotate(${pose.rs})`);
    parts.rFore.setAttribute('transform', `translate(0 45) rotate(${pose.re})`);
    parts.lUpper.setAttribute('transform', `rotate(${pose.ls})`);
    parts.lFore.setAttribute('transform', `translate(0 45) rotate(${pose.le})`);
    for (const hand of hands) {
      const [side, shape] = hand.dataset.hand.split('-');
      hand.style.display = pose[`${side}h`] === shape ? '' : 'none';
    }
  }
  apply();

  let token = 0;
  let talkTimer = null;

  /** Executa os quadros-chave. Resolve true se terminou, false se foi interrompido. */
  function play(frames) {
    const id = ++token;
    const full = [{ t: 0, pose: { ...pose } }];
    let current = { ...pose };
    for (const frame of frames) {
      current = { ...current, ...frame.pose };
      full.push({ t: frame.t, pose: { ...current } });
    }
    const end = full[full.length - 1].t;
    const start = performance.now();
    return new Promise((resolve) => {
      function tick(now) {
        if (id !== token) return resolve(false);
        const t = Math.min(now - start, end);
        let i = 0;
        while (i < full.length - 2 && full[i + 1].t <= t) i++;
        const a = full[i];
        const b = full[i + 1];
        const span = b.t - a.t || 1;
        const k = Math.max(0, Math.min(1, (t - a.t) / span));
        const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        for (const key of Object.keys(pose)) {
          const from = a.pose[key];
          const to = b.pose[key];
          pose[key] = typeof from === 'number' ? from + (to - from) * ease : k >= 1 ? to : from;
        }
        apply();
        if (t >= end) return resolve(true);
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  function stop() {
    token++;
    Object.assign(pose, REST_POSE);
    apply();
  }

  function setTalking(on) {
    clearInterval(talkTimer);
    talkTimer = null;
    mouth.setAttribute('ry', '2.2');
    if (!on) return;
    let open = false;
    talkTimer = setInterval(() => {
      open = !open;
      mouth.setAttribute('ry', open ? '6' : '2.2');
    }, 140);
  }

  // Piscar de olhos (desligado com "reduzir animações")
  setInterval(() => {
    if (reducedMotion()) return;
    for (const eye of [eyeL, eyeR]) eye.setAttribute('ry', '0.6');
    setTimeout(() => {
      for (const eye of [eyeL, eyeR]) eye.removeAttribute('ry');
    }, 120);
  }, 4200);

  return { play, stop, setTalking, hasMotion: (id) => Object.hasOwn(SIGN_MOTIONS, id), motion: (id) => SIGN_MOTIONS[id] };
}
