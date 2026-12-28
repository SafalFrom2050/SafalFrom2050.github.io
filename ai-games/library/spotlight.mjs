import { $, feature, icon, node } from '../../js/catalog.js';

export function spotlight(preview) {
  const host = $('spotlight');
  const track = $('featured');
  const controls = $('slideControls');
  const markers = $('slides');
  const rotation = $('rotation');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const selected = {};
  let collections, view = 'slides', items = [];
  let timer, paused = false, touching = false;
  let index = 0;

  function restart() {
    clearTimeout(timer);
    if (items.length < 2 || host.hidden || document.hidden || $('appModal').open ||
        reduce.matches || paused || touching || track.contains(document.activeElement)) return;
    timer = setTimeout(() => go(index + 1, false), 6000);
  }

  function syncRotation() {
    rotation.hidden = reduce.matches || items.length < 2;
    rotation.setAttribute('aria-label', paused ? 'Resume slideshow' : 'Pause slideshow');
    rotation.innerHTML = paused ? icon('play') :
      '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" stroke-width="4"/></svg>';
    restart();
  }

  function mark(i, announce) {
    index = i;
    selected[view === 'slides' ? collections.label : view] = items[i].id;
    [...markers.children].forEach((dot, n) => dot.setAttribute('aria-pressed', String(n === i)));
    if (announce) $('slideStatus').textContent = items[i].title + ', ' + (i + 1) + ' of ' + items.length;
    restart();
  }

  function go(n, announce = true) {
    const i = (n + items.length) % items.length;
    track.scrollLeft = track.children[i].offsetLeft;
    mark(i, announce);
  }

  function show(key) {
    view = key;
    const group = collections[key];
    const label = key === 'slides' ? collections.label : 'Editor’s Picks';
    $('primaryView').textContent = collections.label;
    $('primaryView').setAttribute('aria-pressed', String(key === 'slides'));
    $('editorsView').setAttribute('aria-pressed', String(key === 'editors'));
    $('collections').hidden = !collections.slides.length || !collections.editors.length;
    $('collectionTitle').textContent = label;
    $('collectionTitle').classList.toggle('sr', !$('collections').hidden);
    controls.hidden = group.length < 2;
    if (items.length !== group.length || group.some((game, i) => game.id !== items[i].id)) {
      items = group;
      track.replaceChildren(...items.map((game, i) => {
        const slide = node('div', 'ai-slide');
        slide.setAttribute('role','group');
        slide.setAttribute('aria-roledescription','slide');
        slide.setAttribute('aria-label',(i + 1) + ' of ' + items.length);
        slide.append(feature(game, preview, i === 0));
        return slide;
      }));
      markers.replaceChildren(...items.map((game, i) => {
        const dot = node('button','dot');
        dot.type = 'button';
        dot.setAttribute('aria-label', 'Show ' + game.title);
        dot.onclick = () => go(i);
        return dot;
      }));
    }
    const previous = selected[key === 'slides' ? label : key];
    go(Math.max(0, items.findIndex(game => game.id === previous)), false);
    syncRotation();
  }

  $('primaryView').onclick = () => show('slides');
  $('editorsView').onclick = () => show('editors');
  $('previousSlide').onclick = () => go(index - 1);
  $('nextSlide').onclick = () => go(index + 1);
  rotation.onclick = () => { paused = !paused; syncRotation(); };
  function onKeyDown(event) {
    restart();
    if (event.altKey || event.metaKey || event.ctrlKey || items.length < 2 ||
        !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    go(index + (event.key === 'ArrowRight' ? 1 : -1));
    if (markers.contains(event.target)) markers.children[index].focus({preventScroll:true});
    if (track.contains(event.target)) track.children[index].firstElementChild.focus({preventScroll:true});
  }
  // Swipes use native horizontal scrolling, so a drag never opens a preview.
  track.addEventListener('scroll', () => {
    if (!track.clientWidth) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (items[i] && i !== index) mark(i, true);
    else restart();
  }, {passive:true});
  for (const target of [host, controls]) {
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('pointerdown', () => { touching = true; restart(); });
    target.addEventListener('focusin', restart);
    target.addEventListener('focusout', () => queueMicrotask(restart));
  }
  for (const type of ['pointerup','pointercancel']) {
    window.addEventListener(type, () => {
      if (touching) { touching = false; restart(); }
    });
  }
  document.addEventListener('app:modal-opened', restart);
  document.addEventListener('app:modal-closed', restart);
  document.addEventListener('visibilitychange', restart);
  reduce.addEventListener('change', syncRotation);

  return groups => {
    collections = groups;
    host.hidden = !groups?.slides.length && !groups?.editors.length;
    if (host.hidden) {
      controls.hidden = true;
      return restart();
    }
    show(groups[view].length ? view : groups.slides.length ? 'slides' : 'editors');
  };
}
