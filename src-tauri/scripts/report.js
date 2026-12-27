// The game page sends the deck, every second, what game-state.js reads from the game socket (gold, nick,
// connection, official streamers) and whether it is on the login screen.
(() => {
  if (window.top !== window || window.__deckReport) return;
  Object.defineProperty(window, '__deckReport', { value: true });

  const loginScreen = () => {
    const p = document.querySelector('#portal'), l = document.querySelector('#login');
    return !!p && !!l && !p.classList.contains('hidden') && !l.classList.contains('hidden');
  };

  setInterval(() => {
    const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
    if (typeof invoke !== 'function') return;
    let s = null;
    try {
      s = window.__deckGameState ? window.__deckGameState.summary() : null;
    } catch { }
    const report = {
      gold: s && s.connected ? s.gold : null,
      nick: (s && s.nick) || null,
      connected: !!(s && s.connected),
      login: loginScreen(),
      url: location.href,
      official: (() => { try { return window.__deckGameState.official(); } catch { return null; } })(),
      game: (() => { try { return window.__deckStatus.summary(); } catch { return null; } })(),
    };
    invoke('account_report', { report }).catch(() => { });
  }, 1000);
})();
