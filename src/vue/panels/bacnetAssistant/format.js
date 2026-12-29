/* Formatage des valeurs, indicateurs de santé et export CSV. */
import { objectType } from "./bacnetTypes";

const UNIT_SHORT = {
	"degrees celsius": "°C",
	"degrees-celsius": "°C",
	percent: "%",
	pascals: "Pa",
	kilopascals: "kPa",
	"cubic meters per hour": "m³/h",
	kilowatts: "kW",
	"kilowatt hours": "kWh",
	volts: "V",
	amperes: "A",
	watts: "W",
	"parts per million": "ppm",
	hertz: "Hz",
	"liters per second": "l/s",
	"percent relative humidity": "%HR",
	"no units": "",
	"no-units": "",
};
export const unitShort = (u) => (u in UNIT_SHORT ? UNIT_SHORT[u] : u || "");

export function fmtValue(v, unit) {
	if (v === undefined || v === null || v === "") return "—";
	if (typeof v === "boolean") return v ? "ACTIF" : "INACTIF";
	const n = typeof v === "number" ? v : Number(v);
	const u = unitShort(unit);
	if (Number.isFinite(n) && String(v).trim() !== "") return (Math.round(n * 100) / 100).toLocaleString("fr-FR") + (u ? " " + u : "");
	return String(v);
}

/** valeur d'un point, avec libellé pour les binaires */

export function fmtPoint(p, value = p.value) {
	if (objectType(p.typeId).kind === "binary" && value !== "" && value !== null && value !== undefined) {
		const on = value === true || Number(value) === 1 || String(value).toLowerCase() === "active";
		return on ? "Actif" : "Inactif";
	}
	return fmtValue(value, p.unit);
}

export function ago(t) {
	if (!t) return "—";
	const s = Math.round((Date.now() - t) / 1000);
	if (s < 60) return s + " s";
	if (s < 3600) return Math.round(s / 60) + " min";
	return new Date(t).toLocaleTimeString("fr-FR");
}

export function sparkPath(history, w = 108, h = 22) {
	const pts = (history || []).filter((x) => x.v !== "" && x.v !== null && Number.isFinite(+x.v)).slice(-40);
	if (pts.length < 2) return "";
	const vs = pts.map((x) => +x.v);
	const min = Math.min(...vs);
	const r = Math.max(...vs) - min || 1;
	return vs.map((v, i) => `${i ? "L" : "M"}${((i / (vs.length - 1)) * w + 1).toFixed(1)},${(h - ((v - min) / r) * (h - 2)).toFixed(1)}`).join("");
}

/** état d'un indicateur de communication publié par l'organ */
export function healthOf(value) {
	if (value === undefined || value === null || value === "") return "unknown";
	const s = String(value).toLowerCase();
	if (value === false || value === 0 || /\b(ko|fail|failed|error|offline|down|false|disconnected)\b/.test(s)) return "crit";
	if (/\b(degraded|partial|degrade)\b/.test(s)) return "warn";
	if (value === true || value === 1 || /\b(ok|online|up|true|connected|success)\b/.test(s)) return "ok";
	return "unknown";
}

/**
 * Correspondance des codes publiés par l'organ dans les indicateurs de communication
 * (même table que ses profils d'indicateurs, catégorie « value legend » de chaque point).
 */
export const COMM_STATUS = {
	bacnet: [
		{ code: 1, key: "online", label: "en ligne", tone: "ok", help: "les dernières lectures BACnet ont répondu" },
		{ code: 2, key: "degraded", label: "dégradée", tone: "warn", help: "1 ou 2 cycles de lecture consécutifs en échec" },
		{ code: 0, key: "offline", label: "hors ligne", tone: "crit", help: "3 cycles de lecture consécutifs en échec ou plus" },
		{ code: -1, key: "stopped", label: "arrêtée", tone: "unknown", help: "supervision arrêtée : l'organ ne lit plus l'automate" },
		{ code: -2, key: "unknown", label: "en attente", tone: "unknown", help: "supervision démarrée, aucun cycle de lecture terminé" },
	],
	ping: [
		{ code: 1, key: "online", label: "répond", tone: "ok", help: "l'automate répond au ping" },
		{ code: 0, key: "offline", label: "ne répond pas", tone: "crit", help: "pas de réponse au ping" },
		{ code: -1, key: "unknown", label: "en attente", tone: "unknown", help: "aucun ping encore effectué" },
	],
};

/**
 * Lit un état publié (code chiffré, ou texte pour les anciens organs) :
 * { code, label, tone, help, raw } ; null si rien n'est publié.
 */
export function commStatus(kind, value) {
	if (value === undefined || value === null || value === "") return null;
	const list = COMM_STATUS[kind] || [];
	const s = String(value).trim().toLowerCase();
	const num = typeof value === "number" ? value : /^-?\d+$/.test(s) ? Number(s) : NaN;
	const entry = list.find((e) => (Number.isFinite(num) ? e.code === num : e.key === s));
	if (entry) return { ...entry, raw: value };
	return { code: undefined, label: String(value), tone: healthOf(value), help: "valeur non reconnue", raw: value };
}

/** identifiants (idNetwork) des points d'indicateurs publiés par l'organ → champ lu par l'assistant */
const COMM_FIELDS = {
	bacnet_indicator_communication: "bacnetStatus",
	bacnet_indicator_last_response: "bacnetLast",
	bacnet_indicator_response_time: "bacnetResponseTime",
	bacnet_indicator_read_success_rate: "successRate",
	bacnet_indicator_read_failure_rate: "failureRate",
	bacnet_indicator_read_successes: "successfulPoints",
	bacnet_indicator_read_failures: "failedPoints",
	bacnet_ping_status: "pingStatus",
	bacnet_ping_last_check: "pingLast",
	bacnet_ping_response_time: "pingResponseTime",
};

/** champ d'un point d'indicateur : par son identifiant, sinon par son nom (anciens organs) */
export function commFieldOf(idNetwork, name) {
	if (idNetwork && COMM_FIELDS[idNetwork]) return COMM_FIELDS[idNetwork];
	const n = String(name || "").toLowerCase();
	const k = n.includes("ping") ? "ping" : "bacnet";
	if (n.includes("status")) return k + "Status";
	if (n.includes("response time")) return k + "ResponseTime";
	if (n.includes("success rate")) return "successRate";
	if (n.includes("failure rate")) return "failureRate";
	if (n.includes("failed points")) return "failedPoints";
	if (n.includes("successful points")) return "successfulPoints";
	if (n.includes("last successful response") || n.includes("last ping") || n.startsWith("last")) return k + "Last";
	return null;
}

/** santé globale d'un automate : état BACnet s'il est publié, sinon celui du ping */
export function commHealth(c) {
	const st = commStatus("bacnet", c && c.bacnetStatus) || commStatus("ping", c && c.pingStatus);
	return st ? st.tone : "unknown";
}

/** « il y a 3 min » depuis une date ISO / un horodatage ; "" si absent */
export function agoSince(value) {
	if (value === undefined || value === null || value === "") return "";
	const t = typeof value === "number" ? value : Date.parse(value);
	if (!Number.isFinite(t) || t <= 0) return "";
	const s = Math.max(0, Math.round((Date.now() - t) / 1000));
	if (s < 60) return `il y a ${s} s`;
	if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
	if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
	return new Date(t).toLocaleString("fr-FR");
}

export function downloadCsv(filename, rows) {
	const esc = (v) => {
		const s = v === undefined || v === null ? "" : String(v);
		return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
	};
	const csv = "﻿" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
	const a = document.createElement("a");
	a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	setTimeout(() => {
		URL.revokeObjectURL(a.href);
		a.remove();
	}, 0);
}
