/*
 * Analyse complète : choix des points testés et lecture des résultats renvoyés par l'organ
 * (lecture en direct, test d'écriture non intrusif). Sans dépendance : testable hors Studio.
 */
import { objectType } from "./bacnetTypes";

export const LIVE_FEATURE = "liveRead";
export const WRITE_CHECK_FEATURE = "writeCheck";
export const LIVE_DEFAULTS = { livePerDevice: 20, pilotPerDevice: 5, statusPerDevice: 200 };
/** réponse moyenne au-delà de laquelle l'automate est signalé lent */
export const SLOW_MS = 1500;

/** échantillon varié : on alterne les types d'objets (AI, AO, BI…) pour couvrir l'automate */
function roundRobin(points, n) {
	const byType = new Map();
	for (const p of points) byType.set(p.typeId, (byType.get(p.typeId) || []).concat([p]));
	const queues = Array.from(byType.values());
	const out = [];
	for (let i = 0; out.length < n && queues.some((q) => q.length > i); i++) for (const q of queues) if (q[i] && out.length < n) out.push(q[i]);
	return out;
}

export function pickLiveSample(points = [], n = LIVE_DEFAULTS.livePerDevice) {
	return roundRobin(points.filter((p) => p.typeId !== null && p.typeId !== undefined), n);
}

/** points pilotables à tester (un de chaque type d'abord) */
export function pickCommandSample(points = [], n = LIVE_DEFAULTS.pilotPerDevice) {
	return roundRobin(points.filter((p) => objectType(p.typeId).cmd), n);
}

/** synthèse de la lecture en direct d'un automate */
export function summarizeLive(points, results = []) {
	const rows = points.map((p, i) => {
		const r = results[i] || { error: "pas de réponse" };
		return { pointId: p.id, object: `${objectType(p.typeId).short}${p.instance}`, name: p.name, graph: p.value, live: r.value, ms: r.ms, error: r.error || "", skipped: !!r.skipped };
	});
	const ok = rows.filter((r) => !r.error);
	const times = ok.map((r) => r.ms).filter((ms) => typeof ms === "number");
	return {
		total: rows.length,
		ok: ok.length,
		failed: rows.length - ok.length,
		avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
		maxMs: times.length ? Math.max(...times) : null,
		firstError: (rows.find((r) => r.error && !r.skipped) || {}).error || "",
		rows,
	};
}

/** synthèse du test d'écriture non intrusif d'un automate */
export function summarizePilot(points, results = []) {
	const rows = points.map((p, i) => {
		const r = results[i] || { status: "failed", reason: "pas de réponse de l'organ" };
		return { pointId: p.id, object: `${objectType(p.typeId).short}${p.instance}`, name: p.name, status: r.status, reason: r.reason || "", value: r.value, released: r.released !== false, ms: r.ms };
	});
	return {
		total: rows.length,
		ok: rows.filter((r) => r.status === "ok").length,
		failed: rows.filter((r) => r.status === "failed").length,
		skipped: rows.filter((r) => r.status === "skipped").length,
		notReleased: rows.filter((r) => r.status !== "skipped" && !r.released),
		rows,
	};
}

/** état de communication d'après la lecture en direct : "ok", "warn", "crit" ou "unknown" */
export function liveHealth(live) {
	if (!live || !live.total) return "unknown";
	if (!live.ok) return "crit";
	return live.failed || (live.avgMs !== null && live.avgMs > SLOW_MS) ? "warn" : "ok";
}
