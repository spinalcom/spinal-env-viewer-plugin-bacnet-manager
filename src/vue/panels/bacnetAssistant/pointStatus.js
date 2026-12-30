/*
 * État réel d'un point (Status_Flags, Reliability) et libellés de ses états (State_Text, Active_Text, Inactive_Text).
 * Sans dépendance au Studio : testable.
 */
export const POINT_STATUS_FEATURE = "pointStatus";
/** attribut du nœud d'un point : JSON valeur → libellé, ex. {"0":"Arrêt","1":"Marche"} */
export const STATE_LABELS_ATTR = "stateLabels";
/** objets par demande : les commandes des utilisateurs passent entre deux demandes */
export const STATUS_CHUNK = 50;

export const STATUS_FLAGS = [
	{ id: "inAlarm", label: "en alarme", plural: "en alarme", tone: "crit", help: "L'automate signale une alarme sur cet objet" },
	{ id: "fault", label: "en défaut", plural: "en défaut", tone: "crit", help: "Valeur non fiable : capteur, câblage ou configuration" },
	{ id: "overridden", label: "forcé localement", plural: "forcés localement", tone: "warn", help: "Forcé sur l'automate (commutateur, module) : une commande BACnet n'a pas d'effet" },
	{ id: "outOfService", label: "hors service", plural: "hors service", tone: "warn", help: "Out_Of_Service : la valeur n'est plus liée à l'équipement" },
];

const RELIABILITY = {
	1: "capteur absent", 2: "au-dessus de la plage", 3: "au-dessous de la plage", 4: "boucle ouverte", 5: "boucle en court-circuit", 6: "sortie absente",
	7: "non fiable (autre)", 8: "erreur de process", 9: "défaut multi-états", 10: "erreur de configuration", 12: "défaut de communication", 13: "déclenché",
};
export function reliabilityLabel(code) {
	if (code === undefined || code === null || Number(code) === 0) return "";
	return RELIABILITY[code] || `code de fiabilité ${code}`;
}

/** anomalies d'un état lu : [{ id, label, tone, help }], vide si tout est normal (ou état non lu) */
export function anomaliesOf(status) {
	if (!status) return [];
	const list = STATUS_FLAGS.filter((f) => status.flags && status.flags[f.id]);
	const why = reliabilityLabel(status.reliability);
	// certains automates ne lèvent pas le drapeau « défaut » mais donnent la raison
	if (why && !list.some((f) => f.id === "fault")) return [{ ...STATUS_FLAGS[1], help: why }, ...list];
	return why ? list.map((f) => (f.id === "fault" ? { ...f, help: why } : f)) : list;
}

/* des centaines de points partagent les mêmes libellés : un seul objet figé par texte */
const parsed = new Map();
export function parseLabels(json) {
	if (!json || typeof json !== "string") return null;
	if (parsed.has(json)) return parsed.get(json);
	let labels = null;
	try {
		const value = JSON.parse(json);
		if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length) labels = Object.freeze(value);
	} catch (e) {
		labels = null;
	}
	parsed.set(json, labels);
	return labels;
}

/** état sous forme de clé : true / "active" → 1 */
export function stateKey(value) {
	if (value === true || String(value).toLowerCase() === "active") return "1";
	if (value === false || String(value).toLowerCase() === "inactive") return "0";
	return String(value);
}
export function stateLabel(labels, value) {
	return (labels && labels[stateKey(value)]) || "";
}
/** choix proposés pour le pilotage : [{ value, label }] triés par valeur */
export function stateOptions(labels) {
	return Object.keys(labels || {})
		.map(Number)
		.filter(Number.isInteger)
		.sort((a, b) => a - b)
		.map((value) => ({ value: String(value), label: labels[value] }));
}

/** synthèse d'un automate : nombre de points par anomalie et lignes à afficher */
export function summarizeStatus(points, statuses) {
	const counts = Object.fromEntries(STATUS_FLAGS.map((f) => [f.id, 0]));
	const rows = [];
	let read = 0;
	points.forEach((p, i) => {
		const status = statuses[i];
		if (!status || status.error) return;
		read++;
		const anomalies = anomaliesOf(status);
		anomalies.forEach((a) => counts[a.id]++);
		if (anomalies.length) rows.push({ pointId: p.id, typeId: p.typeId, instance: p.instance, name: p.name, value: p.value, flags: anomalies.map((a) => a.id), why: anomalies.map((a) => a.label + (a.id === "fault" && a.help !== STATUS_FLAGS[1].help ? ` (${a.help})` : "")).join(", ") });
	});
	return { total: points.length, read, counts, rows };
}
