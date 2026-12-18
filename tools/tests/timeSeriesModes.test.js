import { test } from "node:test";
import assert from "node:assert/strict";
import { Model } from "spinal-core-connectorjs";
import { setListenerTimeSeries, getTimeSeriesMode } from "../../src/js/timeSeriesModes";

// saveTimeSeries est créé booléen (false) par SpinalListenerModel
const listener = () => {
	const m = new Model();
	m.add_attr({ saveTimeSeries: false });
	return m;
};
const mode = (l) => getTimeSeriesMode(l.saveTimeSeries.get());

test("« Sur changement » sur un automate dont l'historique est booléen", () => {
	const l = listener();
	setListenerTimeSeries(l, "onChange");
	assert.equal(l.saveTimeSeries.get(), "onChange");
	assert.equal(mode(l), "onChange");
});

test("passages successifs entre les trois modes", () => {
	const l = listener();
	for (const m of ["all", "onChange", "none", "onChange", "all", "none"]) {
		setListenerTimeSeries(l, m);
		assert.equal(mode(l), m, m);
	}
});

test("attribut absent : créé ; modèle absent ou -1 : ignoré", () => {
	const l = new Model();
	setListenerTimeSeries(l, "onChange");
	assert.equal(mode(l), "onChange");
	setListenerTimeSeries(undefined, "all");
	setListenerTimeSeries(-1, "all");
});
