import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtPoint, fmtValue, unitShort, healthOf, ago, sparkPath } from "../../src/vue/panels/bacnetAssistant/format";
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
