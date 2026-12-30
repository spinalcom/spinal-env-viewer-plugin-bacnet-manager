/*
 * Journal des commandes et commandes temporaires, tenus par l'organ dans son modèle (attributs JSON).
 * Sans dépendance au Studio : testable.
 */
import { objectType } from "./bacnetTypes";

export const COMMAND_LOG_ATTR = "commandLog";
export const TIMED_RELEASES_ATTR = "timedReleases";
export const COMMAND_LOG_FEATURE = "commandLog";
export const TIMED_WRITE_FEATURE = "timedWrite";

/** durées proposées ; 0 : sans relâchement automatique */
export const DURATIONS = [
	{ value: 0, label: "sans limite" },
	{ value: 900, label: "15 min" },
	{ value: 3600, label: "1 h" },
	{ value: 4 * 3600, label: "4 h" },
	{ value: 24 * 3600, label: "24 h" },
	{ value: 7 * 24 * 3600, label: "7 jours" },
];

export const ACTIONS = { write: "écriture", release: "relâchement", timed: "temporaire", autoRelease: "relâchement auto", test: "test P16" };

export function parseList(json) {
	try {
		const list = JSON.parse(String(json || "[]"));
		return Array.isArray(list) ? list.filter((e) => e && typeof e === "object") : [];
	} catch (e) {
		return [];
	}
}

/** journal de l'organ, le plus récent en premier ; `devices` : limité à ces automates (sous-réseau ouvert) */
export function describeLog(entries, devices = []) {
	const byId = new Map(devices.map((d) => [Number(d.deviceId), d]));
	return entries
		.map((e, i) => {
			const device = byId.get(Number(e.deviceId));
			return {
				key: `${e.at}-${i}`,
				at: e.at,
				user: e.user || "",
				device: (device && device.name) || e.deviceName || "",
				deviceId: e.deviceId,
				known: !!device,
				object: `${objectType(e.type).short}${e.instance}`,
				type: e.type,
				instance: e.instance,
				point: e.pointName || "",
				action: ACTIONS[e.action] || e.action,
				value: e.value === undefined || e.value === null ? "" : e.value,
				priority: e.priority || "",
				until: e.until || 0,
				ok: e.ok !== false,
				error: e.error || "",
			};
		})
		.reverse();
}

const samePoint = (e, device, point) => Number(e.deviceId) === Number(device.deviceId) && Number(e.type === undefined ? (e.objectId || {}).type : e.type) === Number(point.typeId) && Number(e.instance === undefined ? (e.objectId || {}).instance : e.instance) === Number(point.instance);

export function logOfPoint(log, device, point) {
	return device && point ? log.filter((e) => samePoint(e, device, point)) : [];
}
/** relâchements automatiques prévus sur un point : { [priorité]: { releaseAt, user, value } } */
export function timedOfPoint(list, device, point) {
	const out = {};
	if (device && point) for (const e of list) if (samePoint(e, device, point)) out[e.priority] = e;
	return out;
}
