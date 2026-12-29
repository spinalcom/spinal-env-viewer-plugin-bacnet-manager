import { test } from "node:test";
import assert from "node:assert/strict";
import { analyseCommissioning, suspiciousValue, forcedPoints, CRIT_SCORE_CAP } from "../../src/vue/panels/bacnetAssistant/commissioning";

const dev = (id, deviceId, extra = {}) => ({ id, deviceId, name: `CTA-${deviceId}`, address: `10.0.0.${deviceId}`, ...extra });
const pt = (typeId, instance, value, extra = {}) => ({ id: `p${typeId}-${instance}`, typeId, instance, name: `P${typeId}_${instance}`, unit: "degrees_celsius", value, ...extra });
const okComm = { bacnetStatus: 1 };
const supervised = { profile: "CTA", monitored: true, timeSeries: "24h" };

function perfect() {
	const d = dev("n1", 1);
	return {
		devices: [d],
		points: { n1: [pt(0, 1, 21.5), pt(1, 1, 50, { unit: "percent" })] },
		monitoring: { n1: supervised },
		communication: { n1: okComm },
		writes: [{ t: 2, pointId: "p1-1", deviceId: 1, value: "relâchée", priority: 8, result: "success" }, { t: 1, pointId: "p1-1", deviceId: 1, value: 60, priority: 8, result: "success" }],
	};
}

test("installation conforme : 100/100, aucun constat", () => {
	const r = analyseCommissioning(perfect());
	assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
	assert.equal(r.score, 100);
	assert.ok(r.checklist.every((c) => c.ok), JSON.stringify(r.checklist.filter((c) => !c.ok)));
	assert.equal(r.domains.reduce((a, d) => a + d.weight, 0), 100);
});

test("valeurs suspectes : code de défaut, hors plage déclarée, température improbable", () => {
	assert.equal(suspiciousValue(pt(0, 1, -3276.8)), "valeur de défaut");
	assert.equal(suspiciousValue(pt(0, 1, 120, { unit: "percent", min: 0, max: 100 })), "hors plage déclarée");
	assert.equal(suspiciousValue(pt(0, 1, 850)), "température improbable");
	assert.equal(suspiciousValue(pt(0, 1, 21)), "");
	assert.equal(suspiciousValue(pt(3, 1, 1)), "", "binaire : jamais suspect");
	const input = perfect();
	input.points.n1.push(pt(0, 2, 9999));
	const r = analyseCommissioning(input);
	assert.ok(r.findings.some((f) => /1 valeur\(s\) suspecte\(s\) : AI2/.test(f.message) && f.action));
	assert.ok(r.score < 100);
});

test("point laissé forcé après un test : constat et contrôle en échec", () => {
	assert.equal(forcedPoints([{ pointId: "a", value: 60, result: "success" }, { pointId: "a", value: "relâchée", result: "success" }]).length, 1, "le plus récent d'abord");
	const input = perfect();
	input.writes = [{ t: 3, pointId: "p1-1", deviceId: 1, device: "CTA-1", object: "AO1", point: "Vanne", value: 60, priority: 8, result: "success" }];
	const r = analyseCommissioning(input);
	assert.ok(r.findings.some((f) => /AO1 Vanne toujours forcé à « 60 » en P8/.test(f.message)));
	assert.equal(r.checklist.find((c) => /forcé/.test(c.label)).ok, false);
});

test("critique : score plafonné, constats triés, action conseillée", () => {
	const input = perfect();
	input.devices.push(dev("n2", 1, { name: "CTA-bis", address: "10.0.0.9" }));
	input.points.n2 = input.points.n1;
	input.monitoring.n2 = supervised;
	input.communication.n2 = okComm;
	const r = analyseCommissioning(input);
	assert.equal(r.findings[0].level, "crit");
	assert.match(r.findings[0].message, /Device ID 1 utilisé par 2/);
	assert.ok(r.findings[0].action);
	assert.equal(r.findings[0].nodeId, "n1");
	assert.ok(r.score <= CRIT_SCORE_CAP && r.capped);
});

test("noms de points en double et points analogiques sans unité", () => {
	const input = perfect();
	input.points.n1.push(pt(0, 3, 20, { name: "P0_1", unit: "" }));
	const r = analyseCommissioning(input);
	assert.ok(r.findings.some((f) => /1 nom\(s\) de point en double/.test(f.message)));
	assert.ok(r.findings.some((f) => /1 point\(s\) analogique\(s\) sans unité/.test(f.message)));
});

test("automate pilotable jamais testé : contrôle des commandes en échec", () => {
	const input = perfect();
	input.writes = [];
	const r = analyseCommissioning(input);
	const c = r.checklist.find((x) => /Commandes testées/.test(x.label));
	assert.equal(c.ok, false);
	assert.match(c.label, /0\/1/);
	assert.equal(r.domains.find((d) => d.id === "commands").ratio, 0);
});

import { pickLiveSample, pickCommandSample, summarizeLive, summarizePilot, liveHealth } from "../../src/vue/panels/bacnetAssistant/liveTests";

test("échantillons variés : types alternés, seulement les pilotables pour l'écriture", () => {
	const pts = [pt(0, 1, 1), pt(0, 2, 1), pt(0, 3, 1), pt(1, 1, 1), pt(3, 1, 1), pt(4, 1, 1), pt(4, 2, 1)];
	assert.deepEqual(pickLiveSample(pts, 4).map((p) => p.typeId), [0, 1, 3, 4]);
	assert.deepEqual(pickCommandSample(pts, 3).map((p) => p.id), ["p1-1", "p4-1", "p4-2"]);
});

test("analyse complète : automate muet en lecture directe = critique, écriture refusée et P16 non relâchée signalées", () => {
	const input = perfect();
	input.communication = {}; // indicateurs absents : la lecture directe décide
	const sample = input.points.n1;
	input.tests = {
		n1: {
			live: summarizeLive(sample, [{ error: "timeout", ms: 3000 }, { skipped: true, error: "non lu" }]),
			pilot: summarizePilot([sample[1]], [{ status: "failed", reason: "écriture refusée : WRITE_ACCESS_DENIED", released: false }]),
		},
	};
	assert.equal(liveHealth(input.tests.n1.live), "crit");
	const r = analyseCommissioning(input);
	assert.ok(r.findings.some((f) => f.level === "crit" && /Aucune réponse en lecture directe/.test(f.message)));
	assert.ok(r.findings.some((f) => f.level === "crit" && /priorité 16 non relâchée/.test(f.message) && f.pointId === "p1-1"));
	assert.equal(r.domains.find((d) => d.id === "comm").ratio, 0);
	assert.ok(r.checklist.some((c) => /Lecture directe sans erreur \(0\/1/.test(c.label) && !c.ok));
	assert.equal(r.perDevice[0].live.total, 2);
	assert.ok(r.fullTests);
});

test("analyse complète réussie : la lecture directe confirme la communication et le test d'écriture compte comme commande testée", () => {
	const input = perfect();
	input.communication = {};
	input.writes = [];
	const sample = input.points.n1;
	input.tests = { n1: { live: summarizeLive(sample, [{ value: 21.4, ms: 40 }, { value: 50, ms: 35 }]), pilot: summarizePilot([sample[1]], [{ status: "ok", reason: "écriture acceptée et relue", value: 50, released: true }]) } };
	const r = analyseCommissioning(input);
	assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
	assert.equal(r.score, 100);
	assert.ok(r.checklist.every((c) => c.ok));
});
