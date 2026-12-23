'use strict';

const params = new URLSearchParams(window.location.search);
let wakeLock = null;

function playableUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch (_) {
        return null;
    }
}

function hideLoader(showControls = false) {
    document.getElementById('loaderContainer').style.display = 'none';
    document.getElementById('floatingControls').style.display = showControls ? 'block' : 'none';
}

function showError() {
    const container = document.getElementById('gameView');
    container.replaceChildren();
    const message = document.createElement('div');
    message.style.cssText = 'height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:white;padding:24px;box-sizing:border-box';
    const title = document.createElement('h2');
    title.textContent = 'Game unavailable';
    const description = document.createElement('p');
    description.textContent = 'The game could not be loaded. Check your connection and try again.';
    const retry = document.createElement('button');
    retry.textContent = 'Try again';
    retry.onclick = () => window.location.reload();
    message.append(title, description, retry);
    container.append(message);
    hideLoader();
}

function gameView(value, name) {
    const url = playableUrl(value);
    if (!url) throw new Error('Unsupported game URL');
    const frame = document.createElement('iframe');
    frame.id = 'gameFrame';
    frame.title = name || 'Classic game';
    document.title = frame.title + ' | Alt Games Portal';
    frame.allowFullscreen = true;
    frame.setAttribute('allow', 'fullscreen; autoplay; gamepad');
    frame.src = url;
    document.getElementById('gameView').replaceChildren(frame);
    // Let the game's own loading UI appear immediately; no minimum splash delay.
    hideLoader(true);
}

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load game services'));
        document.head.append(script);
    });
}

async function loadGameById(id) {
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Missing game ID');
    const sdk = 'https://www.gstatic.com/firebasejs/10.8.1/';
    await loadScript(sdk + 'firebase-app-compat.js');
    await Promise.all([
        loadScript(sdk + 'firebase-firestore-compat.js'),
        loadScript(sdk + 'firebase-app-check-compat.js'),
    ]);
    firebase.initializeApp({
        apiKey: 'AIzaSyCa21G1mEhrJKmoPLRZ8hbJikyI4lGdY5Y',
        authDomain: 'dif-instantgames.firebaseapp.com',
        databaseURL: 'https://dif-instantgames.firebaseio.com/',
        projectId: 'dif-instantgames',
        storageBucket: 'dif-instantgames.appspot.com',
        appId: '1:555879374010:web:405a0d17f2b1b20e85b683',
    });
    firebase.appCheck().activate(
        new firebase.appCheck.ReCaptchaEnterpriseProvider('6LerGoMsAAAAAHNLdx75KLqssqSTGG4RJRIB0BUs'),
        true,
    );
    const doc = await firebase.firestore().collection('games').doc(id).get();
    if (!doc.exists) throw new Error('Game not found');
    return doc.data();
}

async function startGame() {
    const directUrl = playableUrl(params.get('url'));
    if (directUrl) {
        gameView(directUrl, params.get('name'));
        return;
    }
    // Keep old app versions and shared ID-only URLs working, including App Check.
    let timeout;
    try {
        const game = await Promise.race([
            loadGameById(params.get('id')),
            new Promise((_, reject) => {
                timeout = setTimeout(() => reject(new Error('Game lookup timed out')), 15000);
            }),
        ]);
        gameView(game.url, game.name);
    } catch (error) {
        console.error('Classic game startup failed:', error);
        showError();
    } finally {
        clearTimeout(timeout);
    }
}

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
