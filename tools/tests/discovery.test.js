import test from "node:test";
import assert from "node:assert/strict";
import { vendorLabel, vendorName } from "../../src/vue/panels/bacnetAssistant/vendors";

const store = {};
globalThis.window = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => (store[k] = String(v)) } };

test("constructeur : nom connu avec son identifiant, sinon « #id », vide sans identifiant", () => {
  assert.equal(vendorLabel(7), "Siemens (7)");
  assert.equal(vendorLabel("5"), "Johnson Controls (5)");
  assert.equal(vendorLabel(412), "#412");
  assert.equal(vendorLabel(null), "");
  assert.equal(vendorName(999), "");
});

test("réglages de découverte retenus par réseau, casse ignorée, champs inconnus écartés", async () => {
  const { savedDiscovery, saveDiscovery } = await import("../../src/vue/panels/bacnetAssistant/prefs");
  assert.equal(savedDiscovery("GTB A"), null);
  saveDiscovery("GTB A", { mode: "unicast", targets: "10.0.0.1", interface: "", port: 47808, apduTimeout: "3000", address: "", name: "x" });
  assert.deepEqual(savedDiscovery("gtb a "), { mode: "unicast", targets: "10.0.0.1", interface: "", port: "47808", apduTimeout: "3000", address: "" });
  saveDiscovery("", { mode: "broadcast" });
  assert.equal(savedDiscovery(""), null);
  for (let i = 0; i < 35; i++) saveDiscovery("R" + i, { mode: "broadcast" });
  assert.equal(savedDiscovery("GTB A"), null, "les plus anciens sont oubliés au-delà de 30 réseaux");
  assert.ok(savedDiscovery("R34"));
});
