/*
 * Règles de supervision du site : fréquence donnée aux nouveaux points des profils automatiques.
 * Enregistrées sur le contexte des profils (`info.supervisionRules`, JSON) et lues par l'organ.
 * La première règle qui correspond l'emporte ; aucune : non supervisé.
 * Même logique que `src/modules/supervisionRules.ts` de spinal-organ-bacnet.
 */
import { intervalKey } from "./profilePlan";

export const RULES_INFO_KEY = "supervisionRules";

/** règles proposées quand aucune n'est encore définie */
export const SUGGESTED_RULES = [
	{ names: ["alarme", "défaut"], categories: [], interval: "COV" },
	{ names: [], categories: ["inputs"], interval: "60000" },
	{ names: [], categories: ["outputs"], interval: "COV" },
];

function normalize(text) {
	return String(text == null ? "" : text)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim();
}

/** Règles lues depuis le texte JSON ; [] si aucune règle n'est définie (ou texte illisible). */
export function parseRules(text) {
	if (typeof text !== "string" || !text.trim()) return [];
	try {
		const rules = JSON.parse(text);
		return Array.isArray(rules) ? rules.filter((r) => r && typeof r === "object" && r.interval !== undefined).map(cleanRule) : [];
	} catch (e) {
		return [];
	}
}

/** Règle normalisée : textes et familles sans vide, intervalle en clé ("COV", "0" ou ms) */
export function cleanRule(rule) {
	return {
		names: (rule.names || []).map((n) => String(n).trim()).filter(Boolean),
		categories: (rule.categories || []).filter(Boolean),
		interval: intervalKey(rule.interval),
	};
}

export function serializeRules(rules) {
	const clean = (rules || []).map(cleanRule);
	return clean.length ? JSON.stringify(clean) : "";
}

/** Clé d'intervalle de la première règle qui correspond au point ({ category, name }), sinon "0". */
export function ruleIntervalFor(rules, point) {
	const name = normalize(point.name);
	for (const rule of rules || []) {
		const categories = (rule.categories || []).filter(Boolean);
		if (categories.length && !categories.includes(point.category)) continue;
		const names = (rule.names || []).map(normalize).filter(Boolean);
		if (names.length && !names.some((n) => name.includes(n))) continue;
		return intervalKey(rule.interval);
	}
	return "0";
}

/** « textes » saisis séparés par des virgules ou des points-virgules */
export function splitNames(text) {
	return String(text || "")
		.split(/[,;]/)
		.map((t) => t.trim())
		.filter(Boolean);
}
