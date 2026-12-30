import test from "node:test";
import assert from "node:assert/strict";
import { canForceWrite, explainPropertyError } from "../../src/vue/panels/bacnetAssistant/bacnetTypes";

test("pilotage sur demande : entrées seulement (pas boucle ni chaîne de bits)", () => {
	assert.deepEqual([0, 3, 13].map(canForceWrite), [true, true, true]);
	assert.deepEqual([12, 39, 1].map(canForceWrite), [false, false, false]);
});

test("erreurs BACnet en clair, texte d'origine conservé, autres messages inchangés", () => {
	assert.match(explainPropertyError("BacnetError - Class:2 - Code:32"), /pas de tableau de priorités — BacnetError/);
	assert.match(explainPropertyError("Failed: BacnetError - Class:2 - Code:40"), /lecture seule/);
	assert.equal(explainPropertyError("BacnetError - Class:1 - Code:32"), "BacnetError - Class:1 - Code:32");
	assert.equal(explainPropertyError("ERR_TIMEOUT"), "ERR_TIMEOUT");
});
