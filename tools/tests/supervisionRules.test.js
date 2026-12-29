import test from "node:test";
import assert from "node:assert/strict";
import { parseRules, serializeRules, ruleIntervalFor, splitNames, SUGGESTED_RULES } from "../../src/vue/panels/bacnetAssistant/supervisionRules";

test("première règle qui correspond, nom sans casse ni accents, sinon non supervisé (même logique que l'organ)", () => {
  const rules = [
    { names: ["alarme", "défaut"], interval: "COV" },
    { categories: ["inputs"], interval: 60000 },
    { categories: ["outputs"], names: ["vanne"], interval: 300000 },
  ];
  assert.equal(ruleIntervalFor(rules, { category: "inputs", name: "DEFAUT pompe" }), "COV");
  assert.equal(ruleIntervalFor(rules, { category: "inputs", name: "T_Soufflage" }), "60000");
  assert.equal(ruleIntervalFor(rules, { category: "outputs", name: "Vanne chaude" }), "300000");
  assert.equal(ruleIntervalFor(rules, { category: "outputs", name: "Ventilateur" }), "0");
  assert.equal(ruleIntervalFor([], { category: "inputs", name: "x" }), "0");
});

test("enregistrement : textes et familles vides retirés, intervalle normalisé ; aucune règle = texte vide", () => {
  const text = serializeRules([{ names: [" alarme ", ""], categories: ["", "inputs"], interval: "cov" }]);
  assert.deepEqual(JSON.parse(text), [{ names: ["alarme"], categories: ["inputs"], interval: "COV" }]);
  assert.equal(serializeRules([]), "");
  assert.deepEqual(parseRules(""), []);
  assert.deepEqual(parseRules("{pas du json"), []);
  assert.deepEqual(parseRules(text), JSON.parse(text));
  assert.deepEqual(splitNames("alarme, défaut ; ; DEF"), ["alarme", "défaut", "DEF"]);
  assert.equal(ruleIntervalFor(SUGGESTED_RULES, { category: "outputs", name: "Commande" }), "COV");
});
