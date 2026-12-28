import test from "node:test";
import assert from "node:assert/strict";
import { networksInScope, scopeOf } from "../../src/vue/panels/bacnetAssistant/networkScope";

const networks = [{ id: "a", name: "Batiment 1" }, { id: "b", name: "device local" }, { id: "c", name: "device local" }];

test("ouvert depuis l'organ : tous les réseaux", () => {
  assert.equal(scopeOf(null), null);
  assert.equal(scopeOf({}), null);
  assert.deepEqual(networksInScope(networks, null), networks);
});

test("ouvert depuis un sous-réseau : lui seul, même si un autre porte le même nom", () => {
  const scope = scopeOf({ id: "b", name: "device local", type: "BmsNetwork" });
  assert.deepEqual(networksInScope(networks, scope).map((n) => n.id), ["b"]);
});

test("sous-réseau introuvable : rien, jamais les autres réseaux", () => {
  assert.deepEqual(networksInScope(networks, scopeOf({ id: "zz", name: "Batiment 1" })), []);
});

test("id inconnu : recherche par nom", () => {
  assert.deepEqual(networksInScope(networks, scopeOf({ name: "Batiment 1" })).map((n) => n.id), ["a"]);
});
