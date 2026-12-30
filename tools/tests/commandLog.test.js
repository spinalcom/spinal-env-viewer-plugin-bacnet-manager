import { test } from "node:test";
import assert from "node:assert/strict";
import { describeLog, logOfPoint, parseList, timedOfPoint } from "../../src/vue/panels/bacnetAssistant/commandLog";
import { forcedPoints } from "../../src/vue/panels/bacnetAssistant/commissioning";

const entries = [
	{ at: 1, action: "write", deviceId: 1, type: 2, instance: 1, value: 0, priority: 8, ok: true, user: "paul", pointName: "Consigne", deviceName: "Ancien nom" },
	{ at: 2, action: "timed", deviceId: 9, type: 4, instance: 3, value: 1, priority: 8, until: 50, ok: false, error: "refus" },
];

test("journal : le plus récent d'abord, nom actuel de l'automate", () => {
	const log = describeLog(entries, [{ deviceId: 1, name: "CTA-01" }]);
	assert.deepEqual(log.map((e) => e.at), [2, 1]);
	assert.equal(log[1].device, "CTA-01");
	assert.equal(log[1].object, "AV1");
	assert.equal(log[1].value, 0, "la valeur 0 reste affichée");
	assert.equal(log[0].action, "temporaire");
	assert.equal(log[0].ok, false);
	assert.equal(logOfPoint(log, { deviceId: 1 }, { typeId: 2, instance: 1 }).length, 1);
	assert.equal(logOfPoint(log, { deviceId: 1 }, { typeId: 2, instance: 2 }).length, 0);
});

test("listes illisibles ignorées", () => {
	assert.deepEqual(parseList("{"), []);
	assert.deepEqual(parseList('{"a":1}'), []);
	assert.deepEqual(parseList("[null,{}]"), [{}]);
});

test("commandes temporaires d'un point, par priorité", () => {
	const timed = [{ deviceId: 1, objectId: { type: 2, instance: 1 }, priority: 8, releaseAt: 99 }];
	assert.equal(timedOfPoint(timed, { deviceId: 1 }, { typeId: 2, instance: 1 })[8].releaseAt, 99);
	assert.deepEqual(timedOfPoint(timed, { deviceId: 2 }, { typeId: 2, instance: 1 }), {});
});

test("une commande temporaire échue ne compte plus comme point forcé", () => {
	const w = { pointId: "p", value: 1, result: "success" };
	assert.equal(forcedPoints([{ ...w, until: Date.now() - 1000 }]).length, 0);
	assert.equal(forcedPoints([{ ...w, until: Date.now() + 60000 }]).length, 1);
	assert.equal(forcedPoints([w]).length, 1);
});
