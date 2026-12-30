import { test } from "node:test";
import assert from "node:assert/strict";
import { matcher, newSearch, searchError } from "../../src/vue/panels/bacnetAssistant/search";

const text = (t) => matcher({ text: t, regex: false });
const regex = (t) => matcher({ text: t, regex: true });

test("recherche vide : tout correspond", () => {
	assert.equal(matcher(newSearch())("x"), true);
	assert.equal(regex("  ")(""), true);
});

test("texte : casse et accents ignorés, caractères spéciaux pris tels quels", () => {
	assert.equal(text("defaut")("Défaut ventilateur"), true);
	assert.equal(text("cta_1 670")("CTA_1", 6701), true);
	assert.equal(text("a.c")("abc"), false);
	assert.equal(text("undefined")(undefined, null, "x"), false);
});

test("regex : essayée champ par champ, casse et accents ignorés", () => {
	assert.equal(regex("^(SA|EA)_.*press$")("AI12", "SA_Fan_Pressure"), false);
	assert.equal(regex("^(SA|EA)_.*press$")("AI12", "EA_Fan_Press", "groupe"), true);
	assert.equal(regex("défaut|alarme")("DEFAUT filtre"), true);
	assert.equal(regex("^67000[1-3]$")("CTA", 670002), true);
	assert.equal(regex("\\D")("123"), false);
	assert.equal(regex("^$")(null, undefined, ""), false);
});

test("regex invalide : rien ne correspond, et l'erreur est donnée", () => {
	assert.equal(regex("(")("("), false);
	assert.ok(searchError({ text: "(", regex: true }));
	assert.equal(searchError({ text: "(", regex: false }), "");
	assert.equal(searchError({ text: "a|b", regex: true }), "");
});
