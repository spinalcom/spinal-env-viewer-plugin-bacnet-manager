/*
 * Objets annoncés par un automate mais absents du graphe : l'organ (3.8.0) les note sur le nœud de l'automate
 * après chaque lecture (`info.missingPoints`, JSON { at, total, items: [{ type, instance, reason }] }).
 */
import { objectType } from "./bacnetTypes";

export const MISSING_REASONS = {
	unread: "l'automate n'a pas répondu pour cet objet",
	noName: "nom vide ou illisible sur l'automate",
	notCreated: "création refusée dans le graphe (voir le journal de l'organ)",
};

/** null si rien ne manque (ou organ plus ancien) */
export function parseMissing(raw) {
	let parsed = null;
	try {
		parsed = typeof raw === "string" && raw ? JSON.parse(raw) : null;
	} catch (e) {
		return null;
	}
	if (!parsed || !Array.isArray(parsed.items) || !parsed.items.length) return null;
	const items = parsed.items.map(({ type, instance, reason }) => ({
		key: `${type}:${instance}`,
		object: objectType(type).short + instance,
		typeLabel: objectType(type).label,
		reason: MISSING_REASONS[reason] || "raison inconnue",
	}));
	return { at: Number(parsed.at) || 0, total: Math.max(Number(parsed.total) || 0, items.length), items };
}

export function missingTitle(missing) {
	const n = missing.total;
	return `${n} variable${n > 1 ? "s" : ""} de l'automate non créée${n > 1 ? "s" : ""}`;
}
