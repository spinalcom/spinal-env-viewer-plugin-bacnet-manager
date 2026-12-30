/* Types d'objets BACnet utilisés par l'assistant (sans dépendance : testable hors Studio). */
export const OBJECT_TYPES = {
	0: { short: "AI", kind: "analog", label: "Analog Input" },
	1: { short: "AO", kind: "analog", label: "Analog Output", cmd: true },
	2: { short: "AV", kind: "analog", label: "Analog Value", cmd: true },
	3: { short: "BI", kind: "binary", label: "Binary Input" },
	4: { short: "BO", kind: "binary", label: "Binary Output", cmd: true },
	5: { short: "BV", kind: "binary", label: "Binary Value", cmd: true },
	12: { short: "LOOP", kind: "analog", label: "Loop" },
	13: { short: "MI", kind: "multistate", label: "Multi-state Input" },
	14: { short: "MO", kind: "multistate", label: "Multi-state Output", cmd: true },
	19: { short: "MV", kind: "multistate", label: "Multi-state Value", cmd: true },
	39: { short: "BS", kind: "other", label: "Bitstring Value" },
	54: { short: "BLO", kind: "binary", label: "Binary Lighting Output", cmd: true },
};
export const objectType = (typeId) => OBJECT_TYPES[typeId] || { short: typeId == null ? "?" : "T" + typeId, kind: "other", label: "Type " + typeId };

/**
 * Objet hors de la liste des commandables, mais dont la valeur peut quand même être écrite sur demande
 * (entrée AI / BI / MI hors service ou ouverte en écriture par l'automate).
 */
export const canForceWrite = (typeId) => [0, 3, 13].includes(Number(typeId));

/** Erreur d'écriture ou de lecture de priorités, en clair (codes de la classe « property ») */
export function explainPropertyError(message) {
	const text = String(message || "");
	const m = /Class:2\b.*?Code:(\d+)/.exec(text);
	const why = m && { 9: "écriture refusée (type de valeur non accepté)", 32: "cet objet n'a pas de tableau de priorités", 37: "valeur hors plage", 40: "cet objet n'est pas modifiable (lecture seule)" }[m[1]];
	return why ? `${why} — ${text}` : text;
}

/** Types proposés pour la lecture des objets (même liste que le dialogue « Get BACnet values ») */
export const SENSOR_TYPES = [0, 1, 2, 3, 4, 5, 54, 13, 14, 19, 39, 12];
