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
