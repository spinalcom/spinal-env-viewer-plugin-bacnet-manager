import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTargets, excelToTargetLines } from "../../src/vue/panels/bacnetAssistant/targets";

test("adresse, port, deviceId et BBMD", () => {
	const { targets, errors } = parseTargets("192.168.1.10\n192.168.1.11:47809 1001\nbbmd 10.0.0.1  # commentaire");
	assert.deepEqual(errors, []);
	assert.deepEqual(targets, [
		{ address: "192.168.1.10", deviceId: "", process: "unicast" },
		{ address: "192.168.1.11:47809", deviceId: "1001", process: "unicast" },
		{ address: "10.0.0.1", deviceId: "", process: "bbmd" },
	]);
});

test("plage et sous-réseau", () => {
	assert.equal(parseTargets("10.0.0.1-5").targets.length, 5);
	const subnet = parseTargets("10.0.5.0/30").targets.map((t) => t.address);
	assert.deepEqual(subnet, ["10.0.5.1", "10.0.5.2"], "adresses hôtes seulement");
	assert.match(parseTargets("10.0.0.1-5 1001").errors[0], /deviceId ignoré/);
});

test("erreurs de saisie", () => {
	const { targets, errors } = parseTargets("10.0.0.1 abc\n10.0.0.1:port\n10.0.0.9-2\n10.0.0.0/8\n300.1.1.1");
	assert.equal(targets.length, 0);
	assert.equal(errors.length, 5);
});

test("plafond de 1024 cibles", () => {
	const { targets, errors } = parseTargets("10.1.0.0/16");
	assert.equal(targets.length, 1024);
	assert.match(errors[0], /Trop de cibles/);
});

test("import Excel : colonnes reconnues malgré casse et accents, feuilles sans adresse ignorées", () => {
	const r = excelToTargetLines({
		Automates: [
			{ "Adresse IP": "10.0.0.5", "Device ID": 1001, Port: 47809 },
			{ "Adresse IP": { text: "10.0.0.6" }, "Device ID": "", Mode: "BBMD" },
			{ "Adresse IP": "" },
		],
		Notes: [{ Commentaire: "rien" }],
	});
	assert.deepEqual(r.lines, ["10.0.0.5:47809 1001", "10.0.0.6 bbmd"]);
	assert.deepEqual(r.used, ["Automates (2)"]);
	assert.deepEqual(r.ignored, ["Notes"]);
});
