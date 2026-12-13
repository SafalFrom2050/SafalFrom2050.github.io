// A single character, moved into the native sheet while the dock is open.
const demo = document.querySelector('.sky-demo');
const actor = demo.querySelector('.actor');
const picture = actor.querySelector('img');
const shape = actor.querySelector('path');
const controls = demo.querySelector('.poses');
const replay = demo.querySelector('.replay');
const status = demo.querySelector('.pose-status');
const sheet = document.querySelector('#skyloopDockSheet');
const dock = document.querySelector('#skyloopDockFab');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const poses = {
  idle: ['Wave', 3000, 'Skyloop waves hello.'],
  planning: ['Plan', 4000, 'Skyloop checks the blueprint.'],
  building: ['Build', 6000, 'Skyloop stacks two blocks.'],
  workingHard: ['Code', 4000, 'Skyloop types the game code.'],
  paintingAssets: ['Paint', 3000, 'Skyloop paints the artwork.'],
  debugging: ['Test', 4000, 'Skyloop looks for bugs.']
};
let pose = 'idle';
let active, timer, frame, paths, url;
let visible = false, greeted = false;
const allowsMotion = () => motion.matches && !navigator.connection?.saveData;
const still = () => `/assets/skyloop/${pose}.webp`;

function stop() {
  active?.abort();
  active = null;
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  if (picture.getAttribute('src') !== still()) picture.src = still();
  if (url) URL.revokeObjectURL(url);
  url = null;
  actor.classList.remove('performing');
  actor.style.setProperty('--stage', `url(/assets/shapes/stage-${pose}.svg)`);
  replay.hidden = !allowsMotion();
  replay.querySelector('use').setAttribute('href', '/assets/icons.svg#replay');
  replay.setAttribute('aria-label', 'Replay animation');
}

function animateStage({from, to}, start) {
  const numbers = /-?\d+(?:\.\d+)?/g;
  const a = from.match(numbers).map(Number);
  const b = to.match(numbers).map(Number);
  const parts = from.split(numbers);
  if (a.length !== b.length) return;
  actor.classList.add('performing');
  function draw(now) {
    const p = (1 - Math.cos(Math.PI * (now - start) / 4200)) / 2;
    let d = parts[0];
    for (let i = 0; i < a.length; i++) d += (a[i] + (b[i] - a[i]) * p).toFixed(2) + parts[i+1];
    shape.setAttribute('d', d);
    shape.setAttribute('transform', `rotate(${22 * p} 500 500)`);
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
}

async function perform() {
  stop();
  if (!allowsMotion() || document.hidden || (!visible && !sheet?.open)) return;
  const controller = active = new AbortController();
  replay.setAttribute('aria-label', 'Stop animation');
  replay.querySelector('use').setAttribute('href', '/assets/icons.svg#stop');
  timer = setTimeout(stop, 9000);
  try {
    paths ??= fetch('/assets/shapes/stage-paths.json').then(r => r.json()).catch(() => null);
    const response = await fetch(`/assets/skyloop/${pose}-once.webp`, { signal: controller.signal });
    if (!response.ok) throw new Error();
    const [blob, stages] = await Promise.all([response.blob(), paths]);
    if (controller.signal.aborted) return;
    const ready = new Image();
    ready.src = url = URL.createObjectURL(blob);
    await ready.decode();
    if (controller.signal.aborted) return;
    clearTimeout(timer);
    picture.src = url;
    if (stages?.[pose]) animateStage(stages[pose], performance.now());
    timer = setTimeout(stop, poses[pose][1]);
  } catch { if (!controller.signal.aborted) stop(); }
}

function choose(key) {
  pose = key;
  for (const btn of controls.children) btn.setAttribute('aria-pressed', String(btn.dataset.key === pose));
  status.textContent = poses[pose][2];
  perform();
}

for (const [key, [label]] of Object.entries(poses)) {
  const button = document.createElement('button');
  button.textContent = label;
  button.dataset.key = key;
  button.setAttribute('aria-pressed', String(pose === key));
  button.addEventListener('click', () => choose(key));
  controls.append(button);
}
stop();
replay.addEventListener('click', () => active ? stop() : perform());
motion.addEventListener('change', stop);
navigator.connection?.addEventListener('change', stop);
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
// Some embedded browsers keep the page "visible" after focus moves to another tab.
window.addEventListener('blur', stop);
document.addEventListener('freeze', stop);
document.addEventListener('app:modal-opened', stop);
window.addEventListener('pagehide', stop);
const home = demo.parentElement;
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  if (dock && !sheet.open) dock.hidden = visible || entry.boundingClientRect.bottom > 0;
  if (!visible) stop();
  else if (!greeted) {
    greeted = true;
    perform();
  }
}, { threshold: 0.01 }).observe(actor);

dock?.addEventListener('click', () => {
  sheet.querySelector('.demo-slot').append(demo);
  sheet.showModal();
  dock.setAttribute('aria-expanded', 'true');
  choose('idle');
});
sheet?.addEventListener('close', () => {
  stop();
  home.append(demo);
  dock.setAttribute('aria-expanded', 'false');
});
