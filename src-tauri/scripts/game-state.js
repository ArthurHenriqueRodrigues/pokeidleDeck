// Read-only view of the game socket: the account state lives inside the game's module, out of the page's
// reach, so this script listens to the same socket and rebuilds the few keys the deck shows (gold, nick,
// the official streamers). It never sends anything on the socket: the game's Terms forbid external
// automation.
(() => {
  if (window.top !== window || window.__deckGameState) return;

  const KEYS = ['gold', 'nick', 'twitch', 'kick'];
  const WANTED = new Set(['welcome', 'estado']);

  let socket = null;
  let account = null;

  // The game's socket is the one opened to the site itself (`wss://pokeidle.io`). The Proxy keeps the
  // class, prototype and instanceof intact for anyone else that wraps WebSocket later.
  const Native = window.WebSocket;
  if (typeof Native === 'function') {
    window.WebSocket = new Proxy(Native, {
      construct(target, args, newTarget) {
        const ws = Reflect.construct(target, args, newTarget);
        try {
          if (new URL(String(args[0]), location.href).host === location.host) attach(ws);
        } catch { }
        return ws;
      },
    });
  }

  function attach(ws) {
    socket = ws;
    account = null;
    ws.addEventListener('message', (e) => {
      if (ws === socket) receive(e.data);
    });
  }

  function receive(data) {
    if (typeof data !== 'string') return;
    const head = /^\{"t":"([^"]*)"/.exec(data);
    if (head && !WANTED.has(head[1])) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (m.t === 'welcome') merge(m.estado, true);
    else if (m.t === 'estado') merge(m.estado, false);
  }

  // `estado` only carries the keys that changed (as in the game's `shared/estado-delta.mjs`); a missing key
  // means "unchanged" and `cheio` (welcome, reconnect) starts over.
  function merge(state, full) {
    if (!state || typeof state !== 'object') return;
    if (full || state.cheio || !account) account = {};
    for (const key of KEYS) if (key in state) account[key] = state[key];
  }

  function summary() {
    const connected = socket?.readyState === 1 && !!account;
    return {
      connected,
      nick: account?.nick ?? null,
      gold: connected ? Number(account.gold) || 0 : null,
    };
  }

  /** The official streamers from the game's bonus panel (Twitch and Kick); a site the game did not send is left out. */
  function official() {
    if (!account) return null;
    const list = (site, key) => {
      const all = account[site]?.oficiais;
      return Array.isArray(all) ? all.map((o) => ({ channel: String(o?.[key] ?? ''), name: o?.nome ?? null,
        live: !!o?.aoVivo, active: !!o?.ativo, viewers: Number(o?.espectadores) || 0 })) : undefined;
    };
    return { twitch: list('twitch', 'login'), kick: list('kick', 'slug') };
  }

  Object.defineProperty(window, '__deckGameState', { value: Object.freeze({ summary, official }) });
})();
