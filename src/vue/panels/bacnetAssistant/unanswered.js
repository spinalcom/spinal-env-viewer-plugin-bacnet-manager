/*
 * IP d'une découverte unicast restées sans réponse, suivies par l'organ (attribut « unansweredTargets »
 * de son modèle, JSON) : lecture et présentation (sans dépendance : testable hors Studio).
 */
export const UNANSWERED_ATTR = "unansweredTargets";

const host = (address) => String(address || "").trim().split(":")[0];

export function parseUnanswered(json) {
	try {
		const list = JSON.parse(String(json || "[]"));
		return Array.isArray(list) ? list.filter((e) => e && typeof e.address === "string") : [];
	} catch (e) {
		return [];
	}
}

/**
 * Entrées annotées : `status` = "silent" (toujours muette), "answered" (répond, automate à créer),
 * "created" (un automate de cette adresse est déjà dans Spinal).
 */
export function describeUnanswered(list, devices = []) {
	const known = new Set(devices.map((d) => host(d.address)).filter(Boolean));
	return list
		.map((e) => ({ ...e, status: !e.answered ? "silent" : known.has(host(e.answered.address || e.address)) ? "created" : "answered" }))
		.sort((a, b) => ({ answered: 0, silent: 1, created: 2 })[a.status] - ({ answered: 0, silent: 1, created: 2 })[b.status] || String(a.address).localeCompare(String(b.address), "fr", { numeric: true }));
}

/** adresses qui viennent de répondre (absentes ou muettes dans la liste précédente) */
export function newlyAnswered(previous, next) {
	const before = new Map(previous.map((e) => [e.address, e]));
	return next.filter((e) => e.answered && !(before.get(e.address) && before.get(e.address).answered));
}

/**
 * Surveillance choisie par l'intégrateur : seules les IP `watched` sont resondées par l'organ ;
 * `probeNow` lui demande une sonde immédiate.
 */
export function withWatch(list, addresses, on) {
	const set = new Set(addresses);
	return list.map((e) => (set.has(e.address) ? { ...e, watched: !!on, probeNow: !!on && !e.answered } : e));
}

/** liste sans les adresses données (« oublier ») */
export function withoutAddresses(list, addresses) {
	const drop = new Set(addresses);
	return list.filter((e) => !drop.has(e.address));
}
