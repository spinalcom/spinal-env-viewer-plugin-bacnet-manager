import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMissing, missingTitle } from "../../src/vue/panels/bacnetAssistant/missingPoints";

test("rien à signaler : attribut absent, vide, abîmé ou liste vide", () => {
	for (const raw of [undefined, "", "{abîmé", "null", JSON.stringify({ at: 1, total: 0, items: [] })]) assert.equal(parseMissing(raw), null);
});

test("objets non créés : libellé, motif et total au-delà de la liste", () => {
	const m = parseMissing(JSON.stringify({ at: 5, total: 300, items: [{ type: 3, instance: 748, reason: "noName" }, { type: 2, instance: 1, reason: "nouveau" }] }));
	assert.equal(m.items[0].object, "BI748");
	assert.match(m.items[0].reason, /nom/);
	assert.equal(m.items[1].reason, "raison inconnue");
	assert.equal(missingTitle(m), "300 variables de l'automate non créées");
	assert.equal(missingTitle({ total: 1 }), "1 variable de l'automate non créée");
});
