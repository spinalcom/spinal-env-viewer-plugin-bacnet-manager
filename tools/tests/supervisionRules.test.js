import test from "node:test";
import assert from "node:assert/strict";
import { parseRules, serializeRules, ruleIntervalFor, splitNames, regexError, SUGGESTED_RULES } from "../../src/vue/panels/bacnetAssistant/supervisionRules";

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

test("regex : casse et accents ignorés, virgules gardées, motif invalide = aucun point", () => {
	const R = ruleIntervalFor;
	const at = (names, name) => R([{ names, regex: true, interval: "COV" }], { category: "inputs", name });
	assert.equal(at(["^(SA|EA)_.*Press$"], "sa_DuctPress"), "COV");
	assert.equal(at(["^(SA|EA)_.*Press$"], "PTH_SA_DuctPress"), "0");
	assert.equal(at(["défaut\\s\\d{1,2}$"], "DEFAUT 12"), "COV");
	assert.equal(at(["^\\D+$"], "Pompe"), "COV", "\\D garde son sens");
	assert.equal(at(["^\\D+$"], "P1"), "0");
	assert.equal(at(["("], "Pompe ("), "0", "invalide : ne correspond à rien");
	assert.equal(at([""], "Pompe"), "COV", "vide : tous les noms");
	assert.equal(R([{ names: ["^P"], interval: "COV" }], { category: "inputs", name: "Pompe" }), "0", "sans regex : texte littéral");
});

test("regex : enregistrement et relecture, erreur affichable", () => {
	const text = serializeRules([{ names: ["^T_\\d{1,3}$"], regex: true, categories: [], interval: "60000" }]);
	assert.deepEqual(JSON.parse(text), [{ names: ["^T_\\d{1,3}$"], categories: [], interval: "60000", regex: true }]);
	assert.deepEqual(parseRules(text), JSON.parse(text));
	assert.ok(!("regex" in JSON.parse(serializeRules([{ names: ["a"], regex: false, interval: "0" }]))[0]));
	assert.equal(regexError("^ok$"), "");
	assert.ok(regexError("("));
});
