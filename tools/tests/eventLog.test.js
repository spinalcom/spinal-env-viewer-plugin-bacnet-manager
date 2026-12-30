import test from "node:test";
import assert from "node:assert/strict";
import { describeEvents, durationText } from "../../src/vue/panels/bacnetAssistant/eventLog";
import { serviceAccess } from "../../src/vue/panels/bacnetAssistant/format";

test("journal des événements : récents en premier, nom actuel de l'automate, durée, types inconnus ignorés", () => {
	const at = 1e12;
	const rows = describeEvents(
		[
			{ at, kind: "alarmOn", deviceId: 208, deviceName: "Ancien nom", type: 3, instance: 748, pointName: "Alarm 6:5 SA fan" },
			{ at: at + 65 * 60000, kind: "alarmOff", deviceId: 208, type: 3, instance: 748, pointName: "Alarm 6:5 SA fan", since: at },
			{ at: at + 1, kind: "futur", deviceId: 208 },
			{ at: at + 2, kind: "deviceLost", deviceId: 9, deviceName: "Supprimé", error: "ERR_TIMEOUT" },
		],
		[{ deviceId: "208", name: "CTA_Agora" }]
	);
	assert.deepEqual(rows.map((r) => [r.kind, r.device, r.object, r.duration]), [["deviceLost", "Supprimé", "", ""], ["alarmOff", "CTA_Agora", "BI748", "1 h 5 min"], ["alarmOn", "CTA_Agora", "BI748", ""]]);
	assert.equal(new Set(rows.map((r) => r.key)).size, 3);
	assert.deepEqual([durationText(10), durationText(26 * 3600e3), durationText(NaN), durationText(-1)], ["moins d'une minute", "1 j 2 h", "", ""]);
});

test("accès au service : ton et conseil selon le mode de la clé", () => {
	const access = (auth) => serviceAccess({ ok: true, auth });
	assert.equal(serviceAccess({ ok: false }), null);
	assert.match(access(undefined).label, /non protégé/);
	assert.equal(access({ mode: "required", unauthenticated: [] }).tone, "ok");
	assert.equal(access({ mode: "off", unauthenticated: [] }).tone, "crit");
	assert.match(access({ mode: "warn", unauthenticated: [] }).help, /required/);
	const missing = access({ mode: "warn", unauthenticated: ["a", "a", "b"] });
	assert.deepEqual(missing.programs, ["a", "b"]);
	assert.ok(missing.tone === "warn" && !/required/.test(missing.help));
});
