import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUnanswered, describeUnanswered, newlyAnswered, withoutAddresses, withWatch } from "../../src/vue/panels/bacnetAssistant/unanswered";
import { parseTargets } from "../../src/vue/panels/bacnetAssistant/targets";

const silent = { address: "10.0.0.9", network: "GTB", attempts: 3, answered: null };
const answered = { address: "10.0.0.5:47809", network: "GTB", attempts: 2, answered: { at: 1, deviceId: 5, name: "CTA", address: "10.0.0.5:47809" } };
const created = { address: "10.0.0.7", network: "GTB", attempts: 1, answered: { at: 1, deviceId: 7, name: "X", address: "10.0.0.7" } };

test("liste lue depuis le JSON de l'organ, illisible = vide", () => {
	assert.equal(parseUnanswered(JSON.stringify([silent, { nope: 1 }])).length, 1);
	assert.deepEqual(parseUnanswered("{oops"), []);
	assert.deepEqual(parseUnanswered(undefined), []);
});

test("statut : muette, a répondu, déjà créée (automate de même adresse dans Spinal)", () => {
	const d = describeUnanswered([silent, created, answered], [{ address: "10.0.0.7" }]);
	assert.deepEqual(d.map((e) => [e.address, e.status]), [["10.0.0.5:47809", "answered"], ["10.0.0.9", "silent"], ["10.0.0.7", "created"]]);
});

test("nouvelles réponses et oubli", () => {
	assert.deepEqual(newlyAnswered([silent, { ...answered, answered: null }], [silent, answered]).map((e) => e.address), ["10.0.0.5:47809"]);
	assert.deepEqual(newlyAnswered([answered], [answered]), []);
	assert.deepEqual(withoutAddresses([silent, answered], ["10.0.0.9"]).map((e) => e.address), ["10.0.0.5:47809"]);
});

test("cibles : les adresses issues d'une plage sont marquées (non suivies par l'organ)", () => {
	const { targets } = parseTargets("10.0.0.1\n10.0.1.10-11");
	assert.equal(targets[0].range, undefined);
	assert.ok(targets.slice(1).every((t) => t.range === true));
});

test("surveillance : activée à la demande, avec sonde immédiate ; arrêtée sans sonde", () => {
	const on = withWatch([silent, answered], ["10.0.0.9"], true);
	assert.equal(on[0].watched, true);
	assert.equal(on[0].probeNow, true);
	assert.equal(on[1].watched, undefined, "les autres IP ne changent pas");
	const off = withWatch(on, ["10.0.0.9"], false);
	assert.equal(off[0].watched, false);
	assert.equal(off[0].probeNow, false);
});
