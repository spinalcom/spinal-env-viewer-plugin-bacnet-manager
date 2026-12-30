import test from "node:test";
import assert from "node:assert/strict";
import { activeAlarms, alarmIsOn, alarmSince, isAlarmPoint, isSummaryAlarm } from "../../src/vue/panels/bacnetAssistant/alarms";
import { analyseCommissioning } from "../../src/vue/panels/bacnetAssistant/commissioning";

const pt = (typeId, name, value = 0, extra = {}) => ({ id: `${typeId}-${name}`, typeId, instance: 1, name, value, ...extra });

test("points d'alarme : binaires dont le nom parle d'alarme, ni acquittements ni réglages", () => {
	for (const p of [pt(3, "Alarm 6:5 SA fan"), pt(3, "Défaut_Filtre"), pt(3, "DEFAUT pompe"), pt(5, "Alarme gel"), pt(3, "A-alarm active"), pt(3, "", 0, { description: "Défaut ventilateur" })]) assert.ok(isAlarmPoint(p), p.name);
	for (const p of [pt(0, "Alarm limit"), pt(4, "Alarme sonore"), pt(5, "Alarm reset"), pt(3, "Acquit_Défaut"), pt(5, "Internal fire alarm function"), pt(3, "Operation active"), pt(3, "Definition")]) assert.ok(!isAlarmPoint(p), p.name);
	assert.ok(isSummaryAlarm(pt(3, "Active alarm group 6")) && isSummaryAlarm(pt(3, "A-alarm active")));
	assert.ok(!isSummaryAlarm(pt(3, "Alarm 6:5 SA fan")));
});

test("active : état 1, quelle que soit l'écriture ; inversée si l'automate appelle « Normal » l'état 1", () => {
	for (const v of [1, "1", true]) assert.ok(alarmIsOn(pt(3, "Alarm", v)), String(v));
	for (const v of [0, "0", false, "", null, undefined]) assert.ok(!alarmIsOn(pt(3, "Alarm", v)), String(v));
	const inverted = { labels: { 0: "Défaut", 1: "Normal" } };
	assert.ok(alarmIsOn(pt(3, "Alarm", 0, inverted)) && !alarmIsOn(pt(3, "Alarm", 1, inverted)));
	assert.ok(!alarmIsOn(pt(3, "Alarm", "", inverted)), "sans valeur : pas une alarme");
});

test("synthèses non comptées deux fois, mais gardées si elles sont seules", () => {
	const group = pt(3, "Active alarm group 6", 1);
	const detail = pt(3, "Alarm 6:5 SA fan", 1);
	assert.deepEqual(activeAlarms([group, detail, pt(3, "Alarm 7:1 x", 0)]), [detail]);
	assert.deepEqual(activeAlarms([group]), [group]);
});

test("début de l'alarme d'après l'historique", () => {
	const p = pt(3, "Alarm", 1);
	assert.deepEqual(alarmSince(p, [{ t: 1, v: 1 }, { t: 2, v: 0 }, { t: 3, v: 1 }, { t: 4, v: 1 }]), { t: 3, exact: true });
	assert.deepEqual(alarmSince(p, [{ t: 1, v: 1 }, { t: 2, v: 1 }]), { t: 1, exact: false });
	assert.equal(alarmSince(p, [{ t: 1, v: 1 }, { t: 2, v: 0 }]), null);
	assert.equal(alarmSince(p, []), null);
});

test("commissioning : alarme active sans Status_Flags et réseau qui perd les grandes réponses", () => {
	const d = { id: "n1", deviceId: 1, name: "CTA", address: "10.0.0.1" };
	const run = (value, reducedPackets) => analyseCommissioning({ devices: [d], points: { n1: [pt(3, "Alarm 6:5 SA fan", value)] }, monitoring: {}, communication: {}, writes: [], reducedPackets });
	const bad = run(1, [{ address: "10.0.0.1", maxBytes: 1024 }]);
	assert.ok(bad.findings.some((f) => f.level === "warn" && /1 alarme\(s\) active\(s\) : BI1 Alarm 6:5/.test(f.message) && f.pointId));
	assert.ok(bad.findings.some((f) => /1024 octets/.test(f.message) && /MTU/.test(f.action)));
	const good = run(0, [{ address: "10.0.0.2", maxBytes: 1024 }]);
	assert.ok(!good.findings.some((f) => /alarme|1024/.test(f.message)));
	assert.ok(good.checklist.some((c) => c.label === "Aucune alarme active" && c.ok));
});
