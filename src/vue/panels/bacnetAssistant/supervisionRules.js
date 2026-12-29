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

function stripAccents(text) {
	return String(text == null ? "" : text)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.trim();
}

function normalize(text) {
	return stripAccents(text).toLowerCase();
}

const compiled = new Map(); // motif -> { regex, error }

/** Expression compilée (sans casse ni accents) ; invalide : regex null et message d'erreur */
function compileRegex(pattern) {
	let entry = compiled.get(pattern);
	if (!entry) {
		try {
			// pas de toLowerCase sur le motif : \D, \S, \W changeraient de sens
			entry = { regex: new RegExp(stripAccents(pattern), "i"), error: "" };
		} catch (e) {
			entry = { regex: null, error: e.message || String(e) };
		}
		compiled.set(pattern, entry);
	}
	return entry;
}

/** message d'erreur d'une expression régulière, "" si elle est valide (ou vide) */
export function regexError(pattern) {
	return String(pattern || "").trim() ? compileRegex(pattern).error : "";
}

/** Le nom correspond-il à la règle ? (aucun texte : tous les noms ; expression invalide : aucun) */
function nameMatches(rule, pointName) {
	const names = (rule.names || []).filter((n) => String(n == null ? "" : n).trim());
	if (!names.length) return true;
	if (rule.regex) {
		const name = stripAccents(pointName);
		return names.some((n) => {
			const { regex } = compileRegex(n);
			return !!regex && regex.test(name);
		});
	}
	const name = normalize(pointName);
	return names.map(normalize).some((n) => !!n && name.includes(n));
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
	const names = (rule.names || []).map((n) => String(n).trim()).filter(Boolean);
	const clean = { names, categories: (rule.categories || []).filter(Boolean), interval: intervalKey(rule.interval) };
	// un organ qui ne connaît pas `regex` cherche le motif comme un texte : il ne supervise pas tout par erreur
	if (rule.regex && names.length) clean.regex = true;
	return clean;
}

export function serializeRules(rules) {
	const clean = (rules || []).map(cleanRule);
	return clean.length ? JSON.stringify(clean) : "";
}

/** Clé d'intervalle de la première règle qui correspond au point ({ category, name }), sinon "0". */
export function ruleIntervalFor(rules, point) {
	for (const rule of rules || []) {
		const categories = (rule.categories || []).filter(Boolean);
		if (categories.length && !categories.includes(point.category)) continue;
		if (!nameMatches(rule, point.name)) continue;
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
