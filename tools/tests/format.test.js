import { test } from "node:test";
import assert from "node:assert/strict";
import { panelTitle, fmtPoint, fmtValue, unitShort, valueParts, healthOf, ago, sparkPath } from "../../src/vue/panels/bacnetAssistant/format";
import { objectType, SENSOR_TYPES, OBJECT_TYPES } from "../../src/vue/panels/bacnetAssistant/bacnetTypes";

test("types BACnet connus et inconnus", () => {
	assert.equal(objectType(0).short, "AI");
	assert.equal(objectType(99).short, "T99");
	assert.equal(objectType(null).short, "?");
	for (const t of SENSOR_TYPES) assert.ok(OBJECT_TYPES[t], `type ${t} décrit`);
});

test("valeurs : nombres arrondis, binaires en Actif / Inactif", () => {
	assert.equal(fmtValue(21.456, "degrees-celsius").replace(/\s/g, " "), "21,46 " + unitShort("degrees-celsius"));
	assert.equal(fmtPoint({ typeId: 3, value: 1 }), "Actif");
	assert.equal(fmtPoint({ typeId: 4, value: "inactive" }), "Inactif");
	assert.equal(fmtPoint({ typeId: 3, value: "" }), fmtValue(""));
});

test("santé des indicateurs de communication", () => {
	assert.equal(healthOf("OK"), "ok");
	assert.equal(healthOf(true), "ok");
	assert.equal(healthOf("KO"), "crit");
	assert.equal(healthOf(0), "crit");
	assert.equal(healthOf("degraded"), "warn");
	assert.equal(healthOf(""), "unknown");
});

test("ago et sparkPath", () => {
	assert.equal(ago(0), "—");
	assert.equal(ago(Date.now() - 12000), "12 s");
	assert.equal(ago(Date.now() - 180000), "3 min");
	assert.equal(sparkPath([{ v: 1 }]), "", "au moins deux valeurs");
	assert.match(sparkPath([{ v: 1 }, { v: 2 }, { v: "x" }]), /^M[\d.]+,[\d.]+L[\d.]+,[\d.]+$/);
});

test("correspondance des codes de communication publiés par l'organ", async () => {
	const { commStatus, commHealth, commFieldOf, agoSince } = await import("../../src/vue/panels/bacnetAssistant/format");
	assert.equal(commStatus("bacnet", 1).label, "en ligne");
	assert.equal(commStatus("bacnet", 2).tone, "warn");
	assert.equal(commStatus("bacnet", "0").tone, "crit");
	assert.equal(commStatus("bacnet", -1).label, "arrêtée");
	assert.equal(commStatus("bacnet", -2).tone, "unknown");
	assert.equal(commStatus("ping", -1).label, "en attente");
	assert.equal(commStatus("bacnet", "degraded").code, 2);
	assert.equal(commStatus("bacnet", "KO").tone, "crit");
	assert.equal(commStatus("bacnet", ""), null);
	assert.equal(commHealth({ bacnetStatus: 2 }), "warn");
	assert.equal(commHealth({ pingStatus: 0 }), "crit");
	assert.equal(commHealth({}), "unknown");
	assert.equal(commFieldOf("bacnet_indicator_read_success_rate", "Bacnet Success rate (last request)"), "successRate");
	assert.equal(commFieldOf(undefined, "Bacnet Success rate (last request)"), "successRate");
	assert.equal(commFieldOf(undefined, "Bacnet Last successful response"), "bacnetLast");
	assert.equal(commFieldOf(undefined, "Last ping"), "pingLast");
	assert.equal(commFieldOf(undefined, "Ping status"), "pingStatus");
	assert.match(agoSince(new Date(Date.now() - 120e3).toISOString()), /il y a 2 min/);
	assert.equal(agoSince(""), "");
});

test("unités BACnet : noms avec « _ », « - » ou espaces raccourcis", () => {
	assert.equal(unitShort("liters_per_second"), "l/s");
	assert.equal(unitShort("liters per_second"), "l/s");
	assert.equal(unitShort("PARTS_PER_MILLION"), "ppm");
	assert.equal(unitShort("no_units"), "");
	assert.equal(unitShort("unité maison"), "unité maison");
});

test("valeur et unité séparées pour l'affichage", () => {
	assert.deepEqual({ ...valueParts({ typeId: 0, unit: "liters_per_second", value: 1639.2 }), text: "" }, { text: "", unit: "l/s", kind: "num" });
	assert.equal(valueParts({ typeId: 3, value: 1 }).kind, "on");
	assert.equal(valueParts({ typeId: 3, value: 0 }).text, "Inactif");
	assert.equal(valueParts({ typeId: 0, value: "" }).kind, "empty");
});

test("titre du panneau : organ, puis sous-réseau d'ouverture", () => {
	assert.equal(panelTitle("", ""), "Assistant d'intégration BACnet");
	assert.equal(panelTitle("spinal-organ-bacnet"), "Assistant d'intégration BACnet — spinal-organ-bacnet");
	assert.equal(panelTitle("spinal-organ-bacnet", "Chaufferie"), "Assistant d'intégration BACnet — spinal-organ-bacnet › Chaufferie");
});
