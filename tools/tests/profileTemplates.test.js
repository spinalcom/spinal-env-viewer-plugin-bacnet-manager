import test from "node:test";
import assert from "node:assert/strict";
import { PROFILE_TEMPLATES, templateFor, templateIntervalFor } from "../../src/vue/panels/bacnetAssistant/profileTemplates";
import { regexError } from "../../src/vue/panels/bacnetAssistant/supervisionRules";

const gold = PROFILE_TEMPLATES.find((t) => t.id === "swegon-gold");

test("modèles : expressions valides, proposés seulement aux automates concernés", () => {
	for (const t of PROFILE_TEMPLATES) for (const r of t.rules) for (const n of r.names) assert.ok(!regexError(n), n);
	const points = gold.signature.map((name) => ({ name }));
	assert.equal(templateFor({ vendorId: 300 }, points), gold);
	assert.equal(templateFor({ vendorId: "300" }, points), gold);
	assert.equal(templateFor({ vendorId: 5 }, points), null);
	assert.equal(templateFor({ vendorId: 300 }, points.slice(1)), null, "autre gamme du constructeur");
	assert.equal(templateFor(null, []), null);
});

test("Swegon GOLD : fréquences par nom, options et réglages non supervisés", () => {
	const at = (name) => templateIntervalFor(gold, { name, category: "inputs" });
	assert.equal(at("Alarm 6:5 SA fan"), "60000");
	assert.equal(at("SA Temperature"), "60000");
	assert.equal(at("EA Duct pressure"), "60000");
	assert.equal(at("SA temperature set point"), "300000");
	assert.equal(at("SA Fan kWh"), "900000");
	assert.equal(at("EA Fan operation time"), "3600000");
	for (const name of ["MIRU 1 Temperature", "Xzone SA Temperature", "Alarm reset", "Active alarm group 6"]) assert.equal(at(name), "0", name);
});
