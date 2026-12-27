// O twitch-quality.js só mexe na qualidade do player da Twitch, e nunca derruba a página.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const SOURCE = fs.readFileSync(new URL("../src-tauri/scripts/twitch-quality.js", import.meta.url), "utf8");

function open(hostname, saved = {}) {
  const store = new Map(Object.entries(saved));
  vm.runInNewContext(SOURCE, { location: { hostname }, localStorage: { setItem: (k, v) => store.set(k, v) } });
  return Object.fromEntries(store);
}

test("O player da Twitch abre em 160p, mesmo com outra qualidade guardada", () => {
  const saved = { "video-quality": '{"default":"chunked"}' };
  assert.deepEqual(open("player.twitch.tv", saved), { "video-quality": '{"default":"160p30"}' });
});

test("Fora do player da Twitch não grava nada", () => {
  for (const hostname of ["player.kick.com", "www.twitch.tv", ""]) assert.deepEqual(open(hostname), {});
});

test("Sem armazenamento, a página segue", () => {
  const page = { location: { hostname: "player.twitch.tv" }, get localStorage() { throw new Error("bloqueado"); } };
  assert.doesNotThrow(() => vm.runInNewContext(SOURCE, page));
});
