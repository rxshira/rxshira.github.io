// Google tag (gtag.js): calls are queued now (the page_view keeps its real time); the library
// (~180 KB) is fetched on the first interaction, or once the page has been idle a few seconds
// after load. Kept as a file (not inline) so the Content-Security-Policy needs no hashes.
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-1DSQFH73SW');
(function () {
  var done = false, events = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
  var inject = function () {
    if (done) return;
    done = true;
    events.forEach(function (e) { removeEventListener(e, inject, true); });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=G-1DSQFH73SW';
    document.head.appendChild(s);
  };
  events.forEach(function (e) { addEventListener(e, inject, { capture: true, passive: true, once: true }); });
  addEventListener('load', function () {
    setTimeout(function () {
      if ('requestIdleCallback' in window) requestIdleCallback(inject, { timeout: 2000 });
      else inject();
    }, 3500);
  });
})();
