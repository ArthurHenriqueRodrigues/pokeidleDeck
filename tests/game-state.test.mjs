// game-state.js against a fake game socket: it must read the account state and never write to the socket.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SOURCE = fs.readFileSync(new URL("../src-tauri/scripts/game-state.js", import.meta.url), "utf8");

function game() {
  const sent = [];
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.listeners = [];
    }
    addEventListener(type, listener) {
      if (type === "message") this.listeners.push(listener);
    }
    send(data) {
      sent.push(data);
    }
    emit(message) {
      for (const listener of this.listeners) listener({ data: JSON.stringify(message) });
    }
  }
  const page = { WebSocket: FakeSocket, location: { href: "https://pokeidle.io/app", host: "pokeidle.io" }, URL };
  page.window = page;
  page.top = page;
  vm.createContext(page);
  vm.runInContext(SOURCE, page);
  const socket = new page.WebSocket("wss://pokeidle.io/ws");
  return { state: page.__deckGameState, socket, sent };
}

test("summary before the welcome: not connected, no gold", () => {
  const { state } = game();
  assert.deepEqual({ ...state.summary() }, { connected: false, nick: null, gold: null });
  assert.equal(state.official(), null);
});

test("welcome and deltas update gold and nick", () => {
  const { state, socket } = game();
  socket.emit({ t: "welcome", estado: { gold: 1000, nick: "ash", items: { 1: 5 } } });
  assert.deepEqual({ ...state.summary() }, { connected: true, nick: "ash", gold: 1000 });
  socket.emit({ t: "estado", estado: { gold: 1500 } });
  assert.equal(state.summary().gold, 1500);
  assert.equal(state.summary().nick, "ash");
  socket.emit({ t: "estado", estado: { cheio: true, gold: 7 } });
  assert.deepEqual({ ...state.summary() }, { connected: true, nick: null, gold: 7 });
});

test("official streamers come from the bonus panel", () => {
  const { state, socket } = game();
  socket.emit({
    t: "welcome",
    estado: { twitch: { oficiais: [{ login: "canal", nome: "Canal", aoVivo: true, ativo: true, espectadores: 12 }] } },
  });
  const official = JSON.parse(JSON.stringify(state.official()));
  assert.deepEqual(official, { twitch: [{ channel: "canal", name: "Canal", live: true, active: true, viewers: 12 }] });
});

test("never sends anything on the game socket", () => {
  const { state, socket, sent } = game();
  socket.emit({ t: "welcome", estado: { gold: 1, nick: "a", automation: { potionIds: [1] } } });
  socket.emit({ t: "batalha", ev: [{ k: "compra", qtd: 1 }] });
  state.summary();
  state.official();
  assert.deepEqual(sent, []);
  assert.ok(!/\.send\(/.test(SOURCE), "game-state.js must not call send");
});
