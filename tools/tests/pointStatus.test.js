import { test } from "node:test";
import assert from "node:assert/strict";
import { anomaliesOf, parseLabels, reliabilityLabel, stateLabel, stateOptions, summarizeStatus } from "../../src/vue/panels/bacnetAssistant/pointStatus";
import { fmtPoint, valueParts } from "../../src/vue/panels/bacnetAssistant/format";
import { analyseCommissioning } from "../../src/vue/panels/bacnetAssistant/commissioning";

const ok = { inAlarm: false, fault: false, overridden: false, outOfService: false };

test("anomalies : drapeaux levés, raison du défaut", () => {
	assert.deepEqual(anomaliesOf(null), []);
	assert.deepEqual(anomaliesOf({ flags: ok, reliability: 0 }), []);
	assert.deepEqual(anomaliesOf({ flags: { ...ok, overridden: true } }).map((a) => a.id), ["overridden"]);
	const fault = anomaliesOf({ flags: { ...ok, fault: true }, reliability: 1 });
	assert.equal(fault[0].help, "capteur absent");
	assert.equal(anomaliesOf({ flags: ok, reliability: 12 })[0].id, "fault", "raison sans drapeau");
	assert.equal(reliabilityLabel(99), "code de fiabilité 99");
});

test("libellés : lecture tolérante, booléens et « active »", () => {
	assert.equal(parseLabels(""), null);
	assert.equal(parseLabels("{oups"), null);
	assert.equal(parseLabels("[1]"), null);
	const labels = parseLabels('{"0":"Arrêt","1":"Marche"}');
	assert.equal(parseLabels('{"0":"Arrêt","1":"Marche"}'), labels, "même objet pour le même texte");
	assert.equal(stateLabel(labels, true), "Marche");
	assert.equal(stateLabel(labels, "inactive"), "Arrêt");
	assert.equal(stateLabel(labels, 7), "");
	assert.deepEqual(stateOptions({ 10: "J", 2: "B" }), [{ value: "2", label: "B" }, { value: "10", label: "J" }]);
});

test("affichage : libellé de l'état, numéro conservé pour un multi-états", () => {
	assert.equal(fmtPoint({ typeId: 4, value: 1, labels: { 0: "Arrêt", 1: "Marche" } }), "Marche");
	assert.equal(fmtPoint({ typeId: 4, value: 1 }), "Actif");
	assert.equal(fmtPoint({ typeId: 19, value: 2, labels: { 2: "Confort" } }), "Confort (2)");
	assert.equal(valueParts({ typeId: 19, value: 2, labels: { 2: "Confort" } }).text, "Confort");
	assert.equal(valueParts({ typeId: 19, value: 5, labels: { 2: "Confort" } }).kind, "num", "état sans libellé");
	assert.equal(valueParts({ typeId: 19, value: "", labels: { 2: "Confort" } }).kind, "empty");
});

test("synthèse et constats de commissioning", () => {
	const d = { id: "n1", deviceId: 1, name: "CTA", address: "10.0.0.1" };
	const pts = [0, 1, 2].map((i) => ({ id: `p${i}`, typeId: 0, instance: i, name: `T${i}`, unit: "degrees_celsius", value: 20 }));
	const status = summarizeStatus(pts, [{ flags: { ...ok, fault: true }, reliability: 1 }, { flags: ok }, { error: "timeout" }]);
	assert.equal(status.read, 2);
	assert.equal(status.counts.fault, 1);
	assert.match(status.rows[0].why, /en défaut \(capteur absent\)/);
	const r = analyseCommissioning({ devices: [d], points: { n1: pts }, monitoring: { n1: { profile: "A", monitored: true, timeSeries: "all" } }, communication: { n1: { bacnetStatus: 1 } }, tests: { n1: { status } } });
	const f = r.findings.find((x) => /en défaut/.test(x.message));
	assert.equal(f.pointId, "p0");
	assert.ok(r.checklist.some((c) => /en alarme/.test(c.label) && !c.ok));
	assert.equal(r.perDevice[0].status.read, 2);
});
