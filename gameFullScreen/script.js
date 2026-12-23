'use strict';

// Retain the legacy Realtime Database route for older shared links.
async function startGame() {
  const id = new URLSearchParams(location.search).get('id');
  const loader = document.getElementById('loaderContainer');
  try {
    if (!/^[\w-]+$/.test(id || '')) throw new Error('Missing ID');
    firebase.initializeApp({
      apiKey: 'AIzaSyCa21G1mEhrJKmoPLRZ8hbJikyI4lGdY5Y',
      authDomain: 'dif-instantgames.firebaseapp.com',
      databaseURL: 'https://dif-instantgames.firebaseio.com/',
      storageBucket: 'dif-instantgames.appspot.com'
    });
    const data = await Promise.race([
      firebase.database().ref('/Game Collection/all/' + id).once('value'),
      new Promise((_, reject) => setTimeout(reject, 15000))
    ]);
    const game = data.val();
    const url = new URL(game.url);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid URL');
    const frame = document.createElement('iframe');
    frame.src = url.href;
    frame.title = game.name || 'Classic game';
    document.title = frame.title + ' | Alt Games Portal';
    frame.allowFullscreen = true;
    frame.id = 'gameFrame';
    document.getElementById('gameView').append(frame);
    document.getElementById('floatingControls').style.display = 'block';
    loader.hidden = true;
  } catch {
    const retry = document.createElement('button');
    retry.textContent = 'Try again';
    retry.onclick = () => location.reload();
    loader.replaceChildren('Game unavailable', retry);
  }
}
const params = new URLSearchParams(location.search);
let wakeLock;
async function requestWakeLock() {
    if (!('wakeLock' in navigator) || wakeLock) return;
    try {
        const lock = await navigator.wakeLock.request('screen');
        wakeLock = lock;
        lock.addEventListener('release', () => {
            if (wakeLock === lock) wakeLock = null;
        });
    } catch (_) {
        // Wake lock is optional and can be denied in power-saving mode.
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && document.fullscreenElement) requestWakeLock();
});
document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && wakeLock) {
        wakeLock.release().catch(() => {});
        wakeLock = null;
    }
});

async function goFullScreen() {
    const frame = document.getElementById('gameFrame');
    if (!frame) return;
    try {
        if (frame.requestFullscreen) {
            await frame.requestFullscreen();
        } else if (frame.webkitEnterFullscreen) {
            frame.webkitEnterFullscreen();
        } else {
            return;
        }
        requestWakeLock();
        const portrait = params.get('isPortrait');
        if (portrait !== '1' && portrait !== 'true' && screen.orientation?.lock) {
            await screen.orientation.lock('landscape');
        }
    } catch (_) {
        // Fullscreen/orientation support varies by browser; the game stays usable.
    }
}

document.getElementById('full-screen-btn')?.addEventListener('click', goFullScreen);
startGame();
