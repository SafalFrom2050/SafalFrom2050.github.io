(() => {
  const banner = document.createElement('aside');
  banner.id = 'cookieConsent';
  banner.setAttribute('aria-label', 'Privacy choices');
  banner.innerHTML = `
    <p>Allow optional analytics to help improve the portal? <a href="/privacy/">Privacy policy</a></p>
    <div class="cookie-buttons">
      <button class="cookie-btn" id="rejectAllCookies">Reject</button>
      <button class="cookie-btn primary" id="acceptAllCookies">Accept all</button>
    </div>
    <button class="circle" id="closeCookieConsent" aria-label="Close privacy choices">
      <svg class="glyph" aria-hidden="true"><use href="/assets/icons.svg#close"/></svg>
    </button>`;
  const preferences = document.createElement('button');
  preferences.id = 'cookiePreferences';
  preferences.textContent = 'Privacy choices';
  window.addEventListener('DOMContentLoaded', () => {
    (document.querySelector('footer nav, footer') || document.body).append(preferences);
  }, {once:true});
  document.body.append(banner);
  let consent;
  try { consent = localStorage.getItem('cookieConsent'); } catch {}
  const update = () => {
    const setting = consent === 'all' ? 'granted' : 'denied';
    window.gtag?.('consent', 'update', {
      analytics_storage:setting, ad_storage:setting, ad_user_data:setting, ad_personalization:setting
    });
  };
  if (consent) update();
  banner.hidden = Boolean(consent);
  let reopened = false;
  function dismiss(value) {
    if (value) {
      consent = value;
      try { localStorage.setItem('cookieConsent', value); } catch {}
      update();
      if (value === 'all') window.loadGoogleAnalytics?.();
    }
    banner.hidden = true;
    if (reopened) preferences.focus();
    document.dispatchEvent(new Event('app:consent-settled'));
  }
  const reject = banner.querySelector('#rejectAllCookies');
  reject.onclick = () => dismiss('essential');
  banner.querySelector('#acceptAllCookies').onclick = () => dismiss('all');
  banner.querySelector('#closeCookieConsent').onclick = () => dismiss();
  preferences.onclick = () => {
    reopened = true;
    banner.hidden = false;
    reject.focus();
  };
})();
