/*
 * Modèles de profil par famille d'automates : fréquences proposées d'après le nom des points (mêmes règles que celles
 * du site, la première qui correspond l'emporte ; un point sans règle n'est pas supervisé).
 * Sans dépendance au Studio : testable.
 */
import { ruleIntervalFor } from "./supervisionRules";

const rule = (interval, ...patterns) => ({ names: patterns, regex: true, categories: [], interval: String(interval) });
const MIN = 60000;

export const PROFILE_TEMPLATES = [
	{
		id: "swegon-gold",
		label: "CTA Swegon GOLD",
		help: "Alarmes, températures, débits, pressions, ventilateurs, récupérateur et batteries à 1 min ; consignes et filtres à 5 min ; énergies à 15 min ; compteurs d'heures à 1 h. Les options (MIRU, Xzone, SMART Link, AYC, humidification…) restent non supervisées : ajoutez celles qui sont installées.",
		vendorId: 300,
		// points présents sur toutes les GOLD : le constructeur seul ne suffit pas, il a d'autres gammes
		signature: ["SA Temperature", "SA Air flow", "EA Air flow", "A-alarm active", "IQlogic software version"],
		rules: [
			// scrutées et non abonnées (COV) : plus de 500 alarmes par centrale
			rule(MIN, "^Alarm \\d+:\\d+ ", "^[AB]-alarm active$"),
			rule(15 * MIN, "^Info \\d+:\\d+ "),
			rule(MIN, "^(SA|EA) Temperature$", "^EA Regulation temperature$", "^Outdoor (regulation )?temperature\\s*$", "^Room (air )?temperature$", "^(SA|EA) Temp regulator$"),
			rule(MIN, "^(SA|EA) Air flow( regulator)?$", "^(SA|EA) Duct pressure( regulator)?$", "^(SA|EA) Fan (level|speed|power)$", "^SFP$"),
			rule(MIN, "^(CO2|VOC) level$", "^(SA|EA) humidity level$", "^Room air humidity$"),
			rule(MIN, "^(Pre-heat|Re-?heat|Cool) output level$", "^RHX operation level$", "^RHX/PHX/CHX efficiency$"),
			rule(MIN, "^((Low|High) speed )?operation active$", "^Damper operation active$", "^Operation level$", "^HX defrost active$"),
			rule(5 * MIN, "^(SA|EA) (Pre-|AHU |End-)filter pressure (level|alarm limit)$", "^(Re-heat anti frost temp/overheat input|Cool water temperature)$"),
			rule(5 * MIN, "^(SA|EA/Room) temperature set point$", "^SA (min|max) temp set point$", "^(SA|EA) (low|high) speed (air flow|pressure) set point$"),
			rule(5 * MIN, "^(SA|EA) Fan regulation mode$", "^Temperature regulation mode$", "^(Communication|Schedule) operation level$"),
			rule(15 * MIN, "^(SA|EA) Fan (kWh|MWh)$", "^(Heat|Cool) energy (consumption|recovery) (kWh|MWh)$", "^Heat exchange motor energy consumption (kWh|MWh)$"),
			rule(60 * MIN, "^(SA|EA) Fan operation time$", "^RHX operation time$"),
		],
	},
];

/** modèle adapté à l'automate (constructeur et points caractéristiques), ou null */
export function templateFor(device, points) {
	return (
		PROFILE_TEMPLATES.find((t) => {
			if (!device || Number(device.vendorId) !== t.vendorId) return false;
			const names = new Set((points || []).map((p) => String(p.name || "").trim()));
			return t.signature.every((n) => names.has(n));
		}) || null
	);
}

/** fréquence (clé d'intervalle) proposée par le modèle pour un point { name, category } */
export function templateIntervalFor(template, point) {
	return ruleIntervalFor(template.rules, point);
}
