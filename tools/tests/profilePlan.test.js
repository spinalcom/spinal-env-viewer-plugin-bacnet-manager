import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProfilePlan, intervalKey, intervalLabel, intervalOptions, usesFamilies, NO_FAMILY_INTERVALS } from "../../src/vue/panels/bacnetAssistant/profilePlan";

const point = (typeId, instance, name = `P${typeId}_${instance}`) => ({ typeId, instance, name });

test("intervalKey normalise COV, NaN, 0 et les millisecondes", () => {
	assert.equal(intervalKey("cov"), "COV");
	assert.equal(intervalKey(NaN), "COV");
	assert.equal(intervalKey("nan"), "COV");
	assert.equal(intervalKey(0), "0");
	assert.equal(intervalKey(-5), "0");
	assert.equal(intervalKey(""), "0");
	assert.equal(intervalKey(60000), "60000");
	assert.equal(intervalKey("45000"), "45000");
});

test("profil sans famille : rien n'est supervisé sauf les réglages point par point", () => {
	const plan = buildProfilePlan([point(0, 1), point(0, 2), point(3, 1)], {
		intervals: NO_FAMILY_INTERVALS,
		overrides: { "0_1": "COV", "3_1": 30000 },
	});
	assert.equal(plan.total, 3);
	assert.equal(plan.supervised, 2);
	assert.deepEqual(plan.intervals, [
		{ value: "COV", count: 1 },
		{ value: "30000", count: 1 },
	]);
	const items = plan.groups.flatMap((g) => g.items).map((i) => `${i.typeId}_${i.instance}=${i.interval}/${i.override || "-"}`);
	assert.deepEqual(items, ["0_1=COV/COV", "0_2=0/-", "3_1=30000/30000"]);
});

test("un réglage « family » ou vide suit l'intervalle de la famille", () => {
	const plan = buildProfilePlan([point(0, 1), point(0, 2)], { intervals: { inputs: 60000 }, overrides: { "0_1": "family", "0_2": "" } });
	assert.deepEqual(plan.groups[0].items.map((i) => [i.interval, i.override]), [["60000", ""], ["60000", ""]]);
});

test("types non gérés, instances invalides et doublons sont écartés", () => {
	const plan = buildProfilePlan([point(0, 1), point(0, 1), point(999, 1), point(0, -1), point(null, 2)], { intervals: NO_FAMILY_INTERVALS });
	assert.equal(plan.total, 1);
	assert.deepEqual(plan.ignored.map((i) => i.reason).sort(), ["instance invalide", "type non géré", "type non géré"]);
	assert.equal(plan.groups[0].items[0].idx, 0, "IDX = instance - 1 (convention du plugin device profile)");
});

test("libellés et options de fréquence, valeur personnalisée comprise", () => {
	assert.equal(intervalLabel(60000), "1 min");
	assert.equal(intervalLabel("COV"), "COV");
	assert.equal(intervalLabel(45000), "45 s");
	assert.equal(intervalLabel(7200000), "2 h");
	assert.equal(intervalLabel(1500), "1500 ms");
	const options = intervalOptions(45000);
	assert.equal(options[options.length - 1].label, "45 s (personnalisé)");
	assert.equal(intervalOptions(60000).length, intervalOptions().length, "une fréquence proposée n'est pas ajoutée deux fois");
});

test("usesFamilies : seulement un profil automatique avec au moins une famille supervisée", () => {
	assert.equal(usesFamilies({ auto: true, intervals: NO_FAMILY_INTERVALS }), false);
	assert.equal(usesFamilies({ auto: true, intervals: { inputs: 60000 } }), true);
	assert.equal(usesFamilies({ auto: false, intervals: { inputs: 60000 } }), false);
	assert.equal(usesFamilies(null), false);
});
