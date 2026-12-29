// Only games with a reviewed save format can request a slot.
// The shell chooses both the slot and the quota. Nothing here is an account ID.
const limits = new Map([
  ['gw7TEG3FwHeL9UfPDfOt', 65536],   // Skywake
  ['hcutqrYYDhJDmCvGlgLU', 65536],   // Pocket Kaiju
  ['VAIiWJDXlnauOyoJEDf1', 65536],   // Blackwater
  ['kB8vPhk1m5VxkAyQlzQH', 1048576], // Gravity Rushdown, including replay ghosts
  ['lDbCE44NU8flA1BEWp30', 65536],   // Tiny World
  ['OWwfxDdB9THjaTaM8hXG', 524288],  // Sundial GT, including up to 11 postcard thumbnails
  ['yR3bYkbUp2RB4xpqKpQb', 1048576],  // Voltbreak, including replay ghosts
  ['1vl5IdOZ39nc77UJvMEE', 65536],  // Abysslight
  ['DvULMItGteWqvFp2pHXw', 65536],  // Ironbloom
  ['fOlIpulVvK24N2oDJXdY', 65536],  // Emberwild
  ['tbjUILYp0Ds0f44yITHQ', 65536],  // Orbit Blitz
]);
const sessions = new WeakMap();
const request = 'alt-games:progress:v1';

function validRecord(text, limit) {
  if (typeof text !== 'string' || !text.length || text.length > limit) return false;
  try {
    const value = JSON.parse(text);
    return !!value && typeof value === 'object' && !Array.isArray(value);
  } catch { return false; }
}

function ownsWindow(frame, source) {
  const session = sessions.get(frame);
  const outer = frame.contentWindow;
  if (!session || !outer) return false;
  // A guest leaderboard owns exactly one sandboxed game. Match its actual
  // child WindowProxy without granting either frame same-origin access.
  return session.scored ? outer.length === 1 && outer[0] === source : outer === source;
}

function open(event) {
  // Opaque sandboxes all report "null". Require the exact live iframe that
  // createGameFrame registered, and answer solely on the port it supplied.
  if (!event.isTrusted || event.data !== request || event.origin !== 'null' ||
      !event.source || event.ports.length !== 1) return;
  const frame = [...document.querySelectorAll('iframe')].find(node => ownsWindow(node, event.source));
  const session = sessions.get(frame);
  if (!session || session.port || frame.src !== session.url ||
      frame.hasAttribute('srcdoc') || frame.sandbox.contains('allow-same-origin')) return;

  const { key, limit } = session;
  const port = session.port = event.ports[0];
  const host = frame.parentElement;
  const controls = host.previousElementSibling;
  const label = document.createElement('span');
  label.className = 'browser-save';
  label.setAttribute('role', 'status');
  if (controls?.matches('.controls')) controls.firstElementChild?.after(label);
  function status(message) {
    if (label.textContent !== message) label.textContent = message;
  }

  let storage, last = null, writable = true;
  try {
    storage = window.localStorage;
    last = storage.getItem(key);
    if (last === null) {
      // Some browsers allow reads but reject every write, even for a new slot.
      const probe = key + ':probe';
      storage.setItem(probe, '1');
      storage.removeItem(probe);
    }
  } catch { writable = false; }
  const value = validRecord(last, limit) ? last : null;
  status(!writable ? 'Session only' : value ? 'Progress restored' : 'Saves in this browser');
  port.postMessage({ type: 'ready', value, limit, writable });

  const active = () => frame.isConnected && frame.parentElement === host &&
    !frame.hasAttribute('srcdoc') && !frame.sandbox.contains('allow-same-origin') &&
    frame.src === session.url && ownsWindow(frame, event.source);
  function dispose() {
    session.done?.();
    port.close();
    observer.disconnect();
    sessions.delete(frame);
    label.remove();
  }
  const observer = new MutationObserver(() => { if (!active()) dispose(); });
  observer.observe(host, { childList: true });
  observer.observe(frame, { attributes: true, attributeFilter: ['src', 'srcdoc', 'sandbox'] });
  port.onmessage = ({ data }) => {
    if (!active()) return dispose();
    if (data === 'flushed') { session.done?.(); return; }
    if (!writable || !validRecord(data, limit)) return;
    try {
      // A background tab must not replace a newer save or undo a manual clear.
      if (storage.getItem(key) !== last) {
        writable = false;
        status('Save changed · Reopen');
        port.postMessage({ type: 'unavailable' });
        return;
      }
      if (data !== last) storage.setItem(key, data);
      last = data;
      status('Saved in this browser');
      port.postMessage({ type: 'saved' });
    } catch (error) {
      const full = error?.name === 'QuotaExceededError';
      status(full ? 'Storage full' : 'Session only');
      port.postMessage({ type: full ? 'full' : 'unavailable', previousSize: last?.length || 0 });
      if (!full) writable = false;
    }
  };
}

// Call only after publishedPlayUrl has validated an ordinary release.
export function offerBrowserSave(frame, id, scored) {
  if (!limits.has(id)) return;
  sessions.set(frame, { key: 'alt-games:progress:v1:' + id, limit: limits.get(id), url: frame.src, scored });
  window.addEventListener('message', open);
}

// Important milestones are sent immediately. A deliberate close also gives
// the game a chance to snapshot the current position between checkpoints.
export function flushBrowserSave(frame) {
  const session = sessions.get(frame);
  if (!session?.port) return;
  if (!session.flushing) {
    session.flushing = new Promise(resolve => {
      const timeout = setTimeout(finish, 300);
      function finish() {
        clearTimeout(timeout);
        session.done = null;
        session.flushing = null;
        resolve();
      }
      session.done = finish;
      session.port.postMessage('checkpoint');
    });
  }
  return session.flushing;
}
