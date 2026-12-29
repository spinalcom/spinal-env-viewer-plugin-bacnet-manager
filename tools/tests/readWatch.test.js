import { test } from "node:test";
import assert from "node:assert/strict";
import { createReadWatch } from "../../src/vue/panels/bacnetAssistant/readWatch";

function clock() {
	let t = 1_000_000;
	return { now: () => t, advance: (ms) => (t += ms) };
}

/** minuterie régulière de 5 s pendant `ms` ; renvoie le premier motif d'abandon */
function run(watch, c, ms, state, onTick) {
	for (let elapsed = 0; elapsed < ms; elapsed += 5000) {
		c.advance(5000);
		if (onTick) onTick(elapsed);
		const r = watch.tick(state);
		if (r) return r;
	}
	return "";
}

test("battements de cœur reçus : jamais d'abandon", () => {
	const c = clock();
	const w = createReadWatch({ now: c.now });
	assert.equal(run(w, c, 20 * 60e3, { hasHeartbeat: true }, (e) => e % 30000 === 0 && w.changed(`hb${e}`)), "");
});

test("plus aucune nouvelle de l'organ : abandon après 150 s", () => {
	const c = clock();
	const w = createReadWatch({ now: c.now });
	w.changed("hb0");
	assert.equal(run(w, c, 140e3, { hasHeartbeat: true }), "");
	assert.equal(run(w, c, 20e3, { hasHeartbeat: true }), "heartbeat");
});

test("onglet ralenti par le navigateur : pas d'abandon sur des nouvelles en retard", () => {
	const c = clock();
	const w = createReadWatch({ now: c.now });
	w.changed("hb0");
	// la minuterie ne tourne plus pendant 4 min (onglet en arrière-plan), les battements sont en file d'attente
	c.advance(4 * 60e3);
	assert.equal(w.tick({ hasHeartbeat: true }), "", "première minuterie après le ralentissement");
	// les battements en retard arrivent, puis tout repart normalement
	w.changed("hb-late");
	assert.equal(run(w, c, 60e3, { hasHeartbeat: true }), "");
});

test("ancien organ : délais en attente et en cours ; durée maximale", () => {
	let c = clock();
	let w = createReadWatch({ now: c.now });
	assert.equal(run(w, c, 4 * 60e3, { hasHeartbeat: false, waiting: true }), "wait");
	c = clock();
	w = createReadWatch({ now: c.now });
	assert.equal(run(w, c, 4 * 60e3, { hasHeartbeat: false, waiting: false }), "");
	assert.equal(run(w, c, 2 * 60e3, { hasHeartbeat: false, waiting: false }), "running");
	c = clock();
	w = createReadWatch({ now: c.now, maxMs: 60e3 });
	assert.equal(run(w, c, 70e3, { hasHeartbeat: true }, (e) => w.changed(`hb${e}`)), "max");
});
