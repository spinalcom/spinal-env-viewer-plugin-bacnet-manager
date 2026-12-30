/*
 * Alarmes d'un automate, d'après le nom de ses points tout ou rien et leur valeur (sans dépendance au Studio : testable).
 * Mêmes règles de reconnaissance que l'organ (src/utilities/alarmPoints.ts) : à modifier aux deux endroits.
 * Status_Flags ne suffit pas : beaucoup d'automates laissent « en alarme » à faux sur un objet « Alarm 6:5 … » actif.
 */
import { objectType } from "./bacnetTypes";
import { stateKey, stateLabel } from "./pointStatus";

export const POINT_VALUES_FEATURE = "pointValues";
/** objets par demande de relecture (limite de l'organ : 100) */
export const ALARM_CHUNK = 100;

const BINARY_INPUT = 3;
const BINARY_VALUE = 5;
export const ALARM_TYPES = [BINARY_INPUT, BINARY_VALUE];
const ALARM_WORDS = new Set(["alarm", "alarms", "alarme", "alarmes", "defaut", "defauts", "def", "fault", "faults", "failure", "panne", "trip", "tripped"]);
/** acquittements, et réglages d'une alarme (valeurs binaires) : pas des alarmes */
const ACK_WORDS = new Set(["reset", "ack", "acquit", "acquittement", "rearmement"]);
const SETTING_WORDS = new Set(["function", "fonction", "inhibition", "inhib", "enable", "mode", "test", "cde", "commande", "set"]);
const SUMMARY = /\balarm group\b|^[a-z] alarm active$|\bsynthese\b/;
const NORMAL_LABEL = /^(normal|ok|sans defaut|pas de defaut|pas d'alarme|no alarm|no fault|inactive?|inactif)\b/;

const clean = (text) =>
	String(text == null ? "" : text)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
const words = (text) => clean(text).split(/[^a-z0-9']+/).filter(Boolean);

/** le point est-il une alarme ? Entrée ou valeur binaire dont le nom (ou, sans nom, la description) parle d'alarme */
export function isAlarmPoint(p) {
	if (p.typeId !== BINARY_INPUT && p.typeId !== BINARY_VALUE) return false;
	const list = words(p.name || p.description);
	if (!list.some((w) => ALARM_WORDS.has(w)) || list.some((w) => ACK_WORDS.has(w))) return false;
	return p.typeId === BINARY_INPUT || !list.some((w) => SETTING_WORDS.has(w));
}

/** alarme de synthèse (« Active alarm group 6 », « A-alarm active ») : répète une alarme détaillée */
export function isSummaryAlarm(p) {
	return SUMMARY.test(words(p.name || p.description).join(" "));
}

const isEmpty = (v) => v === "" || v === null || v === undefined;

/** alarme active ? L'état 1, sauf si les libellés de l'automate disent que 1 est l'état normal */
export function alarmIsOn(p, value = p.value) {
	if (isEmpty(value)) return false;
	const on = stateKey(value) === "1";
	const normalWhenOn = NORMAL_LABEL.test(clean(stateLabel(p.labels, 1)));
	return normalWhenOn ? !on : on;
}

/** alarmes actives à montrer : les synthèses seulement si aucune alarme détaillée n'est active */
export function activeAlarms(points) {
	const on = points.filter((p) => isAlarmPoint(p) && alarmIsOn(p));
	const detailed = on.filter((p) => !isSummaryAlarm(p));
	return detailed.length ? detailed : on;
}

/**
 * Début de l'alarme en cours d'après l'historique [{ t, v }] (ordre chronologique) : { t, exact }.
 * exact = false : déjà active au début de l'historique. null : l'historique ne montre pas l'alarme.
 */
export function alarmSince(p, history) {
	let start = null;
	for (let i = (history || []).length - 1; i >= 0; i--) {
		if (!alarmIsOn(p, history[i].v)) return start === null ? null : { t: start, exact: true };
		start = Number(history[i].t);
	}
	return start === null ? null : { t: start, exact: false };
}

export const objectLabel = (p) => `${objectType(p.typeId).short}${p.instance}`;

/** au-delà, une relecture ou une dernière réponse ne prouve plus l'état actuel */
export const FRESH_MS = 15 * 60000;

/** alarmes à superviser : les synthèses ne comptent pas quand les alarmes détaillées existent */
export function alarmsToSupervise(points) {
	const alarms = points.filter(isAlarmPoint);
	const detailed = alarms.filter((p) => !isSummaryAlarm(p));
	return detailed.length ? detailed : alarms;
}

/**
 * Part des alarmes lues par la supervision d'après le profil : { needed, supervised, fastestMs }
 * (supervision : { `${typeId}_${instance}`: { interval } } ; fastestMs : 0 si tout est en COV).
 */
export function alarmCoverage(points, supervision) {
	const needed = alarmsToSupervise(points);
	const intervals = needed.map((p) => String((supervision[`${p.typeId}_${p.instance}`] || {}).interval || "0")).filter((i) => i !== "0");
	const polled = intervals.map(Number).filter(Number.isFinite);
	return { needed: needed.length, supervised: intervals.length, fastestMs: polled.length ? Math.min(...polled) : 0 };
}

const timeOf = (v) => (typeof v === "number" ? v : Date.parse(v)) || 0;

/**
 * Peut-on se fier aux valeurs des alarmes d'un automate ? { ok, why, lastAt }
 * why : "" | "checking" | "error" | "stopped" | "none" (aucune supervisée) | "partial" | "never" (aucune réponse connue) | "old"
 * track : { at, supervised, needed, fastestMs, coverageError } ; comm : indicateurs publiés par l'organ.
 */
export function alarmTrust(track, monitored, comm, now = Date.now()) {
	if (track.at && now - track.at < FRESH_MS) return { ok: true, why: "", lastAt: track.at };
	const c = comm || {};
	const bacnet = timeOf(c.bacnetLast);
	// en COV seul, l'automate ne répond qu'à un changement : le ping montre que l'organ tourne
	const last = track.fastestMs ? bacnet : Math.max(bacnet, timeOf(c.pingLast));
	const no = (why) => ({ ok: false, why, lastAt: Math.max(track.at || 0, bacnet) });
	if (!monitored) return no("stopped");
	if (track.coverageError) return no("error");
	if (track.supervised === null || track.supervised === undefined) return no("checking");
	if (!track.supervised) return no("none");
	if (!last) return no("never");
	// l'automate doit répondre au moins à la fréquence la plus rapide de ses alarmes
	if (now - last > Math.max(FRESH_MS, 3 * track.fastestMs)) return no("old");
	if (track.supervised < track.needed) return no("partial");
	return { ok: true, why: "", lastAt: last };
}
