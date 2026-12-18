/*
 * Génération automatique d'un profil d'automate à partir de ses objets lus (endpoints du graphe).
 *
 * Partie « pure » (sans graphe, testable) : à partir des points d'un automate et des réglages choisis,
 * calcule le plan du profil — groupes d'objets BACnet, items (type + IDX) et intervalles de supervision.
 * L'écriture dans le graphe est faite par profileWriter.js.
 *
 * Structure attendue par l'organ (ProfileManager) et par le plugin « device profile » :
 *   contexte deviceProfileContext ─hasDevice→ deviceProfile ─hasParts→ device (= le profil lié à l'automate)
 *     device ─hasBacnetValues→ BacnetValues ─has<Groupe>s→ groupe ─has<Groupe>→ item (attributs « default » : IDX, NAME, type, typeId)
 *     device ─hasGlobalSupervision→ Supervision ─hasGlobalMeasures→ Measures ─hasIntervalTimeNode→ intervalle
 *       (attributs « Supervision » : Monitoring, IntervalTime) ─hasIntervalTime→ items supervisés à cet intervalle
 * L'organ convertit le type d'un item (« analogInput ») en type BACnet (OBJECT_ANALOG_INPUT) et lit l'instance IDX + 1.
 */

/** Types d'objets BACnet gérés dans un profil : noms de nœuds compatibles avec l'organ et le plugin device profile */
export const PROFILE_OBJECT_TYPES = {
	0: { group: "Analog Input", groupType: "analogInputs", groupRel: "hasAnalogInputs", itemType: "analogInput", itemRel: "hasAnalogInput", category: "inputs" },
	1: { group: "Analog Output", groupType: "analogOutputs", groupRel: "hasAnalogOutputs", itemType: "analogOutput", itemRel: "hasAnalogOutput", category: "outputs" },
	2: { group: "Analog Values", groupType: "analogValues", groupRel: "hasAnalogValues", itemType: "analogValue", itemRel: "hasAnalogValue", category: "values" },
	3: { group: "Binary Input", groupType: "binaryInputs", groupRel: "hasBinaryInputs", itemType: "binaryInput", itemRel: "hasBinaryInput", category: "inputs" },
	4: { group: "Binary Output", groupType: "binaryOutputs", groupRel: "hasBinaryOutputs", itemType: "binaryOutput", itemRel: "hasBinaryOutput", category: "outputs" },
	5: { group: "Binary Values", groupType: "binaryValues", groupRel: "hasBinaryValues", itemType: "binaryValue", itemRel: "hasBinaryValue", category: "values" },
	12: { group: "Loop", groupType: "loopValues", groupRel: "hasLoopValues", itemType: "loopValue", itemRel: "hasLoopValue", category: "others" },
	13: { group: "Multi State Input", groupType: "multiStateInputs", groupRel: "hasMultiStateInputs", itemType: "multiStateInput", itemRel: "hasMultiStateInput", category: "inputs" },
	14: { group: "Multi State Output", groupType: "multiStateOutputs", groupRel: "hasMultiStateOutputs", itemType: "multiStateOutput", itemRel: "hasMultiStateOutput", category: "outputs" },
	19: { group: "Multi-State Value", groupType: "multiStateValues", groupRel: "hasMultiStateValues", itemType: "multiStateValue", itemRel: "hasMultiStateValue", category: "values" },
	// « bitstringValue » (et non « bitStringValue ») : l'organ en déduit OBJECT_BITSTRING_VALUE
	39: { group: "Bit_String", groupType: "bitStringValues", groupRel: "hasBitStringValues", itemType: "bitstringValue", itemRel: "hasBitStringValue", category: "others" },
	40: { group: "CharacterString Value", groupType: "characterstringValues", groupRel: "hasCharacterstringValues", itemType: "characterstringValue", itemRel: "hasCharacterstringValue", category: "others" },
	45: { group: "Integer Value", groupType: "integerValues", groupRel: "hasIntegerValues", itemType: "integerValue", itemRel: "hasIntegerValue", category: "values" },
	46: { group: "Large Analog Value", groupType: "largeAnalogValues", groupRel: "hasLargeAnalogValues", itemType: "largeAnalogValue", itemRel: "hasLargeAnalogValue", category: "values" },
	48: { group: "Positive Integer Value", groupType: "positiveIntegerValues", groupRel: "hasPositiveIntegerValues", itemType: "positiveIntegerValue", itemRel: "hasPositiveIntegerValue", category: "values" },
	54: { group: "Lighting Output", groupType: "lightingOutputs", groupRel: "hasLightingOutputs", itemType: "lightingOutput", itemRel: "hasLightingOutput", category: "outputs" },
	55: { group: "Binary Lighting output", groupType: "binaryLightingOutputs", groupRel: "hasBinaryLightingOutputs", itemType: "binaryLightingOutput", itemRel: "hasBinaryLightingOutput", category: "outputs" },
};

/**
 * Clé normalisée d'un intervalle de supervision : "COV", "0" (non supervisé) ou les millisecondes en texte.
 * « nan » vaut COV, comme dans l'organ (SpinalMonitoring).
 */
export function intervalKey(value) {
	const text = String(value === undefined || value === null ? "" : value).trim().toLowerCase();
	if (text === "cov" || text === "nan") return "COV";
	const n = Number(text);
	return Number.isFinite(n) && n > 0 ? String(n) : "0";
}

/** Familles proposées dans l'interface, avec leur intervalle de supervision par défaut (ms, 0 = non supervisé, "COV") */
export const PROFILE_CATEGORIES = [
	{ id: "inputs", label: "Entrées (AI, BI, MI)", interval: 60000 },
	{ id: "outputs", label: "Sorties (AO, BO, MO)", interval: 60000 },
	{ id: "values", label: "Valeurs (AV, BV, MV, entiers…)", interval: 300000 },
	{ id: "others", label: "Autres (boucles, chaînes…)", interval: 0 },
];

export const PROFILE_INTERVALS = [
	{ value: 0, label: "Non supervisé" },
	{ value: "COV", label: "COV (sur changement)" },
	{ value: 10000, label: "10 s" },
	{ value: 30000, label: "30 s" },
	{ value: 60000, label: "1 min" },
	{ value: 300000, label: "5 min" },
	{ value: 900000, label: "15 min" },
	{ value: 3600000, label: "1 h" },
];

export function defaultProfileName(device) {
	const base = (device && device.name) || (device ? `Automate ${device.deviceId}` : "Automate");
	return `${base} – profil`;
}

/**
 * Plan du profil.
 * @param points   points de l'automate : { typeId, instance, name }
 * @param settings { intervals: { inputs, outputs, values, others } } en ms,
 *                 overrides : { `${typeId}_${instance}`: "family" | "COV" | 0 | ms } réglage point par point (facultatif)
 * @returns {{ groups, intervals, total, supervised, ignored }}
 *   groups    : [{ typeId, ...PROFILE_OBJECT_TYPES[typeId], items: [{ name, typeId, instance, idx, interval, override }] }]
 *               (override : clé d'intervalle réglée point par point, "" = intervalle de la famille)
 *   intervals : [{ value, count }] (intervalles utilisés, hors « non supervisé »)
 *   ignored   : points non repris (type non géré ou instance invalide) : [{ name, typeId, instance, reason }]
 */
export function buildProfilePlan(points, settings = {}) {
	const intervals = Object.assign({}, ...PROFILE_CATEGORIES.map((c) => ({ [c.id]: c.interval })), settings.intervals || {});
	const overrides = settings.overrides || {};
	const byType = new Map();
	const seen = new Set();
	const ignored = [];

	for (const point of points || []) {
		const typeId = point.typeId === null || point.typeId === undefined || point.typeId === "" ? NaN : Number(point.typeId);
		const instance = Number(point.instance);
		const def = PROFILE_OBJECT_TYPES[typeId];
		if (!def) {
			ignored.push({ name: point.name, typeId: point.typeId, instance: point.instance, reason: "type non géré" });
			continue;
		}
		if (!Number.isInteger(instance) || instance < 0) {
			ignored.push({ name: point.name, typeId, instance: point.instance, reason: "instance invalide" });
			continue;
		}
		const key = `${typeId}_${instance}`;
		if (seen.has(key)) continue; // un même objet présent deux fois dans le graphe
		seen.add(key);

		if (!byType.has(typeId)) byType.set(typeId, Object.assign({ typeId, items: [] }, def));
		const own = overrides[key];
		const override = own === undefined || own === null || own === "" || own === "family" ? "" : intervalKey(own);
		const interval = override || intervalKey(intervals[def.category]);
		byType.get(typeId).items.push({
			name: point.name || `${def.itemType}${instance}`,
			typeId,
			instance,
			idx: instance - 1, // convention du plugin device profile : l'organ lit l'instance IDX + 1
			interval,
			override,
		});
	}

	const groups = Array.from(byType.values()).sort((a, b) => a.typeId - b.typeId);
	groups.forEach((g) => g.items.sort((a, b) => a.instance - b.instance));

	const counts = new Map();
	for (const g of groups) for (const item of g.items) if (item.interval !== "0") counts.set(item.interval, (counts.get(item.interval) || 0) + 1);
	const order = (key) => (key === "COV" ? -1 : Number(key));
	const usedIntervals = Array.from(counts.entries())
		.map(([value, count]) => ({ value, count }))
		.sort((a, b) => order(a.value) - order(b.value));

	const total = groups.reduce((n, g) => n + g.items.length, 0);
	const supervised = usedIntervals.reduce((n, i) => n + i.count, 0);
	return { groups, intervals: usedIntervals, total, supervised, ignored };
}

/** Nombre d'objets repris par famille, et d'objets non repris (pour l'interface) */
export function countByCategory(points) {
	const plan = buildProfilePlan(points);
	const result = { inputs: 0, outputs: 0, values: 0, others: 0, unsupported: plan.ignored.length };
	for (const g of plan.groups) result[g.category] += g.items.length;
	return result;
}

const CATEGORY_BY_ITEM_TYPE = new Map(Object.values(PROFILE_OBJECT_TYPES).map((d) => [d.itemType.toLowerCase(), d.category]));

/** Famille d'un item de profil d'après son type de nœud (« analogInput » → inputs), ou undefined */
export function categoryOfItemType(type) {
	return CATEGORY_BY_ITEM_TYPE.get(String(type || "").toLowerCase());
}

const TYPE_BY_ITEM_TYPE = new Map(Object.entries(PROFILE_OBJECT_TYPES).map(([id, d]) => [d.itemType.toLowerCase(), Number(id)]));
TYPE_BY_ITEM_TYPE.set("bitstringvalue", 39); // profils historiques : « bitStringValue »

/** Type BACnet d'un item de profil d'après son type de nœud (« analogInput » → 0), ou undefined */
export function typeIdOfItemType(type) {
	return TYPE_BY_ITEM_TYPE.get(String(type || "").toLowerCase());
}

/**
 * Le profil utilise-t-il des fréquences par famille ? Non pour un profil fait à la main, ni pour un profil
 * créé dans l'éditeur (fréquence choisie point par point, familles toutes « non supervisé »).
 */
export function usesFamilies(profile) {
	return !!(profile && profile.auto && profile.intervals && Object.values(profile.intervals).some((v) => intervalKey(v) !== "0"));
}

/** Familles toutes « non supervisé » : profil sans notion de famille */
export const NO_FAMILY_INTERVALS = { inputs: 0, outputs: 0, values: 0, others: 0 };

/** Libellé d'un intervalle (clé ou valeur) */
export function intervalLabel(value) {
	const key = intervalKey(value);
	const known = PROFILE_INTERVALS.find((i) => intervalKey(i.value) === key);
	if (known) return key === "COV" ? "COV" : known.label;
	const ms = Number(key);
	if (ms >= 3600000 && ms % 3600000 === 0) return ms / 3600000 + " h";
	if (ms >= 60000 && ms % 60000 === 0) return ms / 60000 + " min";
	if (ms >= 1000 && ms % 1000 === 0) return ms / 1000 + " s";
	return ms + " ms";
}

/** Options d'une liste de fréquences : les fréquences proposées, plus `current` s'il est personnalisé */
export function intervalOptions(current) {
	const list = PROFILE_INTERVALS.map((i) => ({ value: intervalKey(i.value), label: i.label }));
	const key = current === undefined || current === null || current === "family" ? "" : intervalKey(current);
	if (key && !list.some((o) => o.value === key)) list.push({ value: key, label: intervalLabel(key) + " (personnalisé)" });
	return list;
}
