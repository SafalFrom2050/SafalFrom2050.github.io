window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}

gtag('consent', 'default', {
    'analytics_storage': 'denied',
    'ad_storage': 'denied',
    'ad_user_data': 'denied',
    'ad_personalization': 'denied'
});

window.loadGoogleAnalytics = function () {
    if (document.getElementById('googleAnalyticsScript')) return;

    gtag('consent', 'update', {
        'analytics_storage': 'granted',
        'ad_storage': 'granted',
        'ad_user_data': 'granted',
        'ad_personalization': 'granted'
    });

    var analyticsScript = document.createElement('script');
    analyticsScript.id = 'googleAnalyticsScript';
    analyticsScript.async = true;
    analyticsScript.src = 'https://www.googletagmanager.com/gtag/js?id=G-LZJ70L7WQQ';
    document.head.appendChild(analyticsScript);

    gtag('js', new Date());
    gtag('config', 'G-LZJ70L7WQQ');
};

try {
    if (localStorage.getItem('cookieConsent') === 'all') window.loadGoogleAnalytics();
} catch { /* Storage is optional. */ }
