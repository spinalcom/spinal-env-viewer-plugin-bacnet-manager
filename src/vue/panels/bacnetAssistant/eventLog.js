/*
 * Journal des événements tenu par l'organ dans son modèle (attribut JSON) : alarmes apparues ou disparues,
 * automates perdus ou revenus. Sans dépendance au Studio : testable.
 */
import { objectType } from "./bacnetTypes";

export const EVENT_LOG_ATTR = "eventLog";
export const EVENT_LOG_FEATURE = "eventLog";

export const EVENT_KINDS = {
	alarmOn: { label: "alarme apparue", tone: "crit", group: "alarm" },
	alarmOff: { label: "alarme disparue", tone: "ok", group: "alarm" },
	deviceLost: { label: "automate perdu", tone: "crit", group: "device" },
	deviceBack: { label: "automate revenu", tone: "ok", group: "device" },
};

/** « 2 h 5 min » ; "" si inconnue */
export function durationText(ms) {
	if (!Number.isFinite(ms) || ms < 0) return "";
	const min = Math.round(ms / 60000);
	if (min < 1) return "moins d'une minute";
	const d = Math.floor(min / 1440);
	const h = Math.floor((min % 1440) / 60);
	return d ? `${d} j ${h} h` : h ? `${h} h ${min % 60} min` : `${min} min`;
}

/** événements à afficher, le plus récent en premier ; ceux d'un type inconnu (organ plus récent) sont ignorés */
export function describeEvents(entries, devices = []) {
	const byId = new Map(devices.map((d) => [Number(d.deviceId), d]));
	return entries
		.filter((e) => EVENT_KINDS[e.kind])
		.map((e, i) => {
			const kind = EVENT_KINDS[e.kind];
			const device = byId.get(Number(e.deviceId));
			return {
				key: `${e.at}-${i}`,
				at: e.at,
				kind: e.kind,
				label: kind.label,
				tone: kind.tone,
				group: kind.group,
				device: (device && device.name) || e.deviceName || "",
				deviceId: e.deviceId,
				object: e.type === undefined ? "" : `${objectType(e.type).short}${e.instance}`,
				point: e.pointName || "",
				summary: !!e.summary,
				duration: e.since ? durationText(e.at - e.since) : "",
				error: e.error || "",
			};
		})
		.reverse();
}
