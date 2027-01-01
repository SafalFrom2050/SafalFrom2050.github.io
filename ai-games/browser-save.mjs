// Only games with a reviewed save format can request a slot.
// The shell chooses both the slot and the quota. Nothing here is an account ID.
const limits = new Map([
  ['gw7TEG3FwHeL9UfPDfOt', 65536],   // Skywake
  ['hcutqrYYDhJDmCvGlgLU', 65536],   // Pocket Kaiju
  ['VAIiWJDXlnauOyoJEDf1', 65536],   // Blackwater
  ['kB8vPhk1m5VxkAyQlzQH', 1048576], // Gravity Rushdown, including replay ghosts
  ['lDbCE44NU8flA1BEWp30', 65536],   // Tiny World
  ['OWwfxDdB9THjaTaM8hXG', 524288],  // Sundial GT, including up to 11 postcard thumbnails
]);
const checkpointLimits = new Map([
  ['yR3bYkbUp2RB4xpqKpQb', 1048576],  // Voltbreak, including replay ghosts
  ['1vl5IdOZ39nc77UJvMEE', 65536],  // Abysslight
  ['DvULMItGteWqvFp2pHXw', 65536],  // Ironbloom
  ['fOlIpulVvK24N2oDJXdY', 65536],  // Emberwild
  ['tbjUILYp0Ds0f44yITHQ', 65536],  // Orbit Blitz
  ['GUSB3w7nySYECmc7au5P', 262144], // Stormback, campaign and Quick Ride
  ['tNgpyFT6iPXrW5cBvZlG', 65536], // Overtide, including a personal ghost
]);
for (const [id, limit] of checkpointLimits) limits.set(id, limit);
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

// An Android browser can acknowledge localStorage and still lose the last
// few writes if its process is killed. Keep one browser-local checkpoint per
// game. Only repair a missing or older value that we actually saw before
// writing this checkpoint. Never replace an unrelated or newer record.
let database;
function checkpointDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('alt-games:checkpoints:v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('games');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = null; };
      db.onclose = () => { database = null; };
      resolve(db);
    };
  }).catch(() => { database = null; return null; });
  return database;
}

async function signature(text) {
  if (text === null) return 'empty';
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

async function checkpoint(key, current, limit) {
  const db = await checkpointDatabase();
  if (!db) return;
  const saved = await new Promise((resolve, reject) => {
    const get = db.transaction('games').objectStore('games').get(key);
    get.onsuccess = () => resolve(get.result);
    get.onerror = () => reject(get.error);
  });
  let previous = [], value = current;
  if (validRecord(saved?.value, limit) && Array.isArray(saved.previous) &&
      saved.previous.length <= 32 && saved.previous.every(s => typeof s === 'string' && s.length <= 44)) {
    if (saved.value === current ||
        ((current === null || validRecord(current, limit)) && saved.previous.includes(await signature(current)))) {
      previous = saved.previous;
      value = saved.value;
    }
  }
  return {
    value,
    async save(before, after, storage) {
      const tag = await signature(before);
      previous = [tag, ...previous.filter(v => v !== tag)].slice(0, 32);
      if (storage.getItem(key) !== after) return;
      await new Promise((resolve, reject) => {
        const tx = db.transaction('games', 'readwrite', { durability: 'strict' });
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        tx.objectStore('games').put({ value: after, previous }, key);
      });
    }
  };
}

async function open(event) {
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
  function status(message, warning = false) {
    label.toggleAttribute('data-warning', warning);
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
  let recovery, blocked = 'Session only';
  if (writable && session.recover) {
    // Private browsing, blocked IndexedDB or a slow database must not hold
    // up the game. The main localStorage path still works independently.
    let timer;
    try {
      recovery = await Promise.race([
        checkpoint(key, last, limit),
        new Promise(resolve => { timer = setTimeout(resolve, 750); })
      ]);
    } catch { /* Recovery is optional. */ }
    finally { clearTimeout(timer); }
    if (!active()) return;
    try {
      const now = storage.getItem(key);
      if (now !== last) {
        last = now;
        recovery = null;
      } else if (recovery && recovery.value !== last) {
        // If the primary store has since filled up, the player can still
        // resume the checkpoint in memory without overwriting either copy.
        last = recovery.value;
        storage.setItem(key, last);
      }
    } catch (error) {
      writable = false;
      if (error?.name === 'QuotaExceededError') blocked = 'Storage full';
    }
  }
  const value = validRecord(last, limit) ? last : null;
  status(!writable ? blocked : value ? 'Progress restored' : 'Saves in this browser', !writable);
  port.postMessage({ type: 'ready', value, limit, writable });
  let pending = Promise.resolve();
  port.onmessage = ({ data }) => {
    if (!active()) return dispose();
    if (data === 'flushed') { pending.then(() => session.done?.()); return; }
    if (!writable || !validRecord(data, limit)) return;
    try {
      // A background tab must not replace a newer save or undo a manual clear.
      if (storage.getItem(key) !== last) {
        writable = false;
        status('Save changed · Reopen', true);
        port.postMessage({ type: 'unavailable' });
        return;
      }
      if (data !== last) {
        const before = last;
        storage.setItem(key, data);
        last = data;
        if (recovery) {
          pending = pending.then(() => recovery.save(before, data, storage)).catch(() => {});
        }
      }
      status('Saved in this browser');
      port.postMessage({ type: 'saved' });
    } catch (error) {
      const full = error?.name === 'QuotaExceededError';
      status(full ? 'Storage full' : 'Session only', true);
      port.postMessage({ type: full ? 'full' : 'unavailable', previousSize: last?.length || 0 });
      if (!full) writable = false;
    }
  };
}

// Call only after publishedPlayUrl has validated an ordinary release.
export function offerBrowserSave(frame, id, scored) {
  if (!limits.has(id)) return;
  sessions.set(frame, { key: 'alt-games:progress:v1:' + id, limit: limits.get(id), url: frame.src, scored, recover: checkpointLimits.has(id) });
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
