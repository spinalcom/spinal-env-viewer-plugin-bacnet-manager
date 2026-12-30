/*
 * Analyse de commissioning (sans dépendance au Studio : testable).
 *
 * Entrée : automates analysés et de tout l'organ, points, supervision, communication, commandes de la
 * session, IP de découverte sans réponse. Sortie : constats (avec action conseillée), points de contrôle,
 * score décomposé par domaine.
 */
import { objectType } from "./bacnetTypes";
import { commHealth, commStatus, unitShort } from "./format";
import { liveHealth, SLOW_MS } from "./liveTests";
import { activeAlarms, objectLabel } from "./alarms";
import { STATUS_FLAGS } from "./pointStatus";

const WORST = { crit: 3, warn: 2, ok: 1, unknown: 0 };
const worst = (...healths) => healths.reduce((a, b) => (WORST[b] > WORST[a] ? b : a), "unknown");

const STATUS_ACTIONS = {
	inAlarm: "Traiter l'alarme sur l'automate, puis relancer l'analyse",
	fault: "Vérifier le capteur, le câblage et la configuration de l'objet",
	overridden: "Remettre le commutateur ou le module en automatique : les commandes BACnet n'ont pas d'effet",
	outOfService: "Repasser l'objet en service (Out_Of_Service) dans l'automate",
};

export const LEVELS = { crit: "critique", warn: "avertissement", info: "info" };

/** domaines du score (poids sur 100) */
export const DOMAINS = [
	{ id: "ident", label: "Identification", weight: 15 },
	{ id: "inventory", label: "Inventaire", weight: 15 },
	{ id: "values", label: "Valeurs", weight: 15 },
	{ id: "profiles", label: "Profils", weight: 10 },
	{ id: "supervision", label: "Supervision", weight: 15 },
	{ id: "comm", label: "Communication", weight: 20 },
	{ id: "commands", label: "Commandes", weight: 10 },
];
/** un constat critique plafonne le score : l'installation n'est pas recevable en l'état */
export const CRIT_SCORE_CAP = 69;

const isEmpty = (v) => v === "" || v === null || v === undefined;
/** valeurs typiques d'un capteur absent / en défaut (codes de repli des automates) */
const FAULT_VALUES = new Set([-32768, 32767, -3276.8, 3276.7, -9999, 9999, 99999, -99999]);
const TEMP_UNITS = new Set(["°C"]);

/** valeur numérique d'un point analogique, sinon null */
function analogValue(p) {
	if (objectType(p.typeId).kind !== "analog" || isEmpty(p.value) || typeof p.value === "boolean") return null;
	const n = Number(p.value);
	return Number.isFinite(n) ? n : null;
}

/** motif si la valeur paraît fausse (capteur absent, hors plage déclarée), sinon "" */
export function suspiciousValue(p) {
	const n = analogValue(p);
	if (n === null) return "";
	if (FAULT_VALUES.has(n) || Math.abs(n) >= 1e6) return "valeur de défaut";
	const min = Number(p.min);
	const max = Number(p.max);
	if (!isEmpty(p.min) && !isEmpty(p.max) && Number.isFinite(min) && Number.isFinite(max) && min < max && (n < min || n > max)) return "hors plage déclarée";
	if (TEMP_UNITS.has(unitShort(p.unit)) && (n < -50 || n > 150)) return "température improbable";
	return "";
}

/**
 * Points encore forcés par un test de la session : dernière action réussie = écriture (pas « relâchée »).
 * `writes` : journal de la session, le plus récent en premier.
 */
export function forcedPoints(writes = []) {
	const last = new Map();
	for (const w of writes) {
		if (w.result !== "success" || last.has(w.pointId)) continue;
		last.set(w.pointId, w);
	}
	return Array.from(last.values()).filter((w) => w.value !== "relâchée" && !(w.until && w.until <= Date.now())); // commande temporaire échue : relâchée par l'organ
}

const label = (d) => (d ? `${d.name || "(sans nom)"}${d.deviceId !== "" && d.deviceId !== undefined ? ` #${d.deviceId}` : ""}` : "—");

/**
 * `tests` (analyse complète) : { [id du nœud automate]: { live, pilot } }, synthèses de liveTests.js.
 */
export function analyseCommissioning({ devices = [], allDevices = devices, points = {}, monitoring = {}, communication = {}, writes = [], unanswered = [], tests = {}, reducedPackets = [], networkName = "", fmtDate = (t) => new Date(t).toLocaleString("fr-FR") }) {
	const perDevice = [];
	const findings = [];
	const add = (level, d, message, action = "", extra = {}) =>
		findings.push(Object.assign({ level, device: label(d), deviceId: d ? d.deviceId : "", nodeId: d && d.id ? d.id : "", message, action }, extra));
	const s = { devices: devices.length, devicesWithPoints: 0, points: 0, pointsWithValue: 0, suspicious: 0, alarms: 0, monitored: 0, withProfile: 0, commKo: 0, commWarn: 0, commOk: 0, commKnown: 0, identOk: 0, cmdDevices: 0, cmdTested: 0 };

	const byId = new Map();
	const byName = new Map();
	const byAddress = new Map();
	for (const d of allDevices) {
		byId.set(d.deviceId, (byId.get(d.deviceId) || []).concat([d]));
		if (d.name) byName.set(d.name, (byName.get(d.name) || []).concat([d]));
		if (d.address) byAddress.set(d.address, (byAddress.get(d.address) || []).concat([d]));
	}
	const sessionWrites = writes.filter((w) => devices.some((d) => d.deviceId === w.deviceId));
	const testedDevices = new Set(sessionWrites.filter((w) => w.result === "success").map((w) => w.deviceId));

	for (const d of devices) {
		const pts = points[d.id] || [];
		const m = monitoring[d.id] || {};
		const c = communication[d.id] || {};
		const t = tests[d.id] || {};

		// identification
		let identOk = true;
		if ((byId.get(d.deviceId) || []).length > 1) {
			identOk = false;
			add("crit", d, `Device ID ${d.deviceId} utilisé par ${byId.get(d.deviceId).length} automates`, "Donner un Device ID unique dans l'automate, puis relancer la découverte");
		}
		if (!d.address) {
			identOk = false;
			add("crit", d, "Adresse IP absente : l'organ ne peut pas joindre l'automate", "Relancer la découverte de cet automate");
		} else if ((byAddress.get(d.address) || []).length > 1 && !/:/.test(String(d.address))) {
			add("warn", d, `Adresse ${d.address} partagée par ${byAddress.get(d.address).length} automates (routeur MS/TP ?)`, "Vérifier qu'il s'agit bien d'automates derrière un même routeur");
		}
		if (!d.name) {
			identOk = false;
			add("warn", d, "Automate sans nom (Object_Name vide)", "Renseigner Object_Name dans l'automate pour l'identifier dans Spinal");
		} else if ((byName.get(d.name) || []).length > 1) {
			identOk = false;
			add("warn", d, `Nom « ${d.name} » partagé par ${byName.get(d.name).length} automates`, "Renommer les automates pour les distinguer");
		}
		if (identOk) s.identOk++;

		// inventaire et valeurs
		s.points += pts.length;
		if (pts.length) s.devicesWithPoints++;
		const empty = pts.filter((p) => isEmpty(p.value)).length;
		s.pointsWithValue += pts.length - empty;
		if (!pts.length) add("warn", d, "Aucun point dans le graphe", "« Récupérer les variables » dans Automates & points");
		else if (empty) add("warn", d, `${empty} point(s) sur ${pts.length} sans valeur`, "Relire les objets ; si le défaut persiste, vérifier ces objets dans l'automate");

		const suspicious = pts.map((p) => [p, suspiciousValue(p)]).filter(([, why]) => why);
		s.suspicious += suspicious.length;
		if (suspicious.length) {
			const sample = suspicious
				.slice(0, 3)
				.map(([p, why]) => `${objectType(p.typeId).short}${p.instance} ${p.name || ""} = ${p.value} (${why})`.replace(/\s+/g, " "))
				.join(" ; ");
			add("warn", d, `${suspicious.length} valeur(s) suspecte(s) : ${sample}${suspicious.length > 3 ? " ; …" : ""}`, "Vérifier les capteurs concernés (câblage, configuration de l'entrée)");
		}

		const names = new Map();
		for (const p of pts) if (p.name) names.set(p.name, (names.get(p.name) || 0) + 1);
		const dup = Array.from(names.entries()).filter(([, n]) => n > 1);
		if (dup.length) add("info", d, `${dup.length} nom(s) de point en double (${dup.slice(0, 3).map(([n]) => `« ${n} »`).join(", ")}${dup.length > 3 ? ", …" : ""}) : liaison BIM ambiguë`, "Différencier les Object_Name dans l'automate");

		const noUnit = pts.filter((p) => objectType(p.typeId).kind === "analog" && !unitShort(p.unit)).length;
		if (noUnit) add("info", d, `${noUnit} point(s) analogique(s) sans unité`, "Renseigner l'unité dans l'automate (lisibilité des courbes et tableaux de bord)");

		// profils et supervision
		if (m.monitored) s.monitored++;
		if (m.profile) s.withProfile++;
		if (!m.profile) add("warn", d, "Aucun profil de supervision lié", "Créer ou lier un profil (onglet Profil de l'automate)");
		else if (!m.monitored) add("warn", d, `Supervision arrêtée (profil « ${m.profile} »)`, "Démarrer la supervision (onglet Supervision)");
		else if (m.timeSeries === "none") add("info", d, "Supervisé sans historique : aucune courbe ne sera disponible", "Redémarrer la supervision avec un historique (onglet Supervision)");

		// communication : indicateurs de l'organ et, si l'analyse complète a tourné, lecture en direct
		const indicator = commHealth(c);
		const st = commStatus("bacnet", c.bacnetStatus) || commStatus("ping", c.pingStatus);
		const liveH = liveHealth(t.live);
		const health = worst(indicator, liveH);
		if (health !== "unknown") s.commKnown++;
		if (health === "crit") s.commKo++;
		else if (health === "warn") s.commWarn++;
		else if (health === "ok") s.commOk++;
		if (indicator === "crit") add("crit", d, `Communication en défaut (${st ? st.label : "?"})`, "Vérifier l'alimentation et le réseau de l'automate, puis l'organ");
		else if (indicator === "warn" || Number(c.failedPoints) > 0) add("warn", d, `Communication dégradée${c.failedPoints ? ` : ${c.failedPoints} point(s) en échec` : ""}`, "Vérifier les points en échec (objets supprimés ? relire les objets)");
		else if (indicator === "unknown" && m.monitored && liveH === "unknown") add("info", d, "Indicateurs de communication indisponibles", "Activer les indicateurs de l'automate (onglet Supervision)");
		if (t.live && t.live.total) {
			if (!t.live.ok) add("crit", d, `Aucune réponse en lecture directe (${t.live.total} lecture(s)) : ${t.live.firstError || "pas de réponse"}`, "Vérifier l'adresse, le réseau et l'alimentation de l'automate");
			else if (t.live.failed) add("warn", d, `${t.live.failed}/${t.live.total} lecture(s) directe(s) en échec : ${t.live.firstError}`, "Vérifier les objets concernés (supprimés de l'automate ? relire les objets)");
			if (t.live.ok && t.live.avgMs > SLOW_MS) add("info", d, `Réponse lente en lecture directe (${t.live.avgMs} ms en moyenne, ${t.live.maxMs} ms au plus)`, "Vérifier la charge du réseau (MS/TP, routeur) et l'APDU timeout");
		}

		// état réel des points (Status_Flags) lu pendant l'analyse complète
		if (t.status && t.status.read) {
			for (const flag of STATUS_FLAGS) {
				const rows = t.status.rows.filter((r) => r.flags.includes(flag.id));
				if (!rows.length) continue;
				const sample = rows.slice(0, 3).map((r) => `${objectType(r.typeId).short}${r.instance} ${r.name || ""}`.trim()).join(", ");
				add("warn", d, `${rows.length} point(s) ${rows.length > 1 ? flag.plural : flag.label} : ${sample}${rows.length > 3 ? ", …" : ""}`, STATUS_ACTIONS[flag.id], rows.length === 1 ? { pointId: rows[0].pointId } : {});
			}
		}

		// alarmes actives d'après leur valeur, sans celles déjà signalées par Status_Flags
		const flagged = new Set(((t.status && t.status.rows) || []).filter((r) => r.flags.includes("inAlarm")).map((r) => r.pointId));
		const alarms = activeAlarms(pts);
		s.alarms += alarms.length;
		const unflagged = alarms.filter((p) => !flagged.has(p.id));
		if (unflagged.length) {
			const sample = unflagged.slice(0, 3).map((p) => `${objectLabel(p)} ${p.name || ""}`.trim()).join(", ");
			add("warn", d, `${unflagged.length} alarme(s) active(s) : ${sample}${unflagged.length > 3 ? ", …" : ""}`, "Traiter l'alarme sur l'automate (liste complète : onglet Alarmes)", unflagged.length === 1 ? { pointId: unflagged[0].id } : {});
		}

		// grandes réponses perdues par le réseau (vu par le service BACnet)
		if (d.address && reducedPackets.some((r) => r.address === d.address)) add("warn", d, "Le réseau perd les grandes réponses de l'automate : il est lu en paquets de 1024 octets", "Vérifier la taille des paquets (MTU) du VPN ou du routeur entre l'organ et l'automate");

		// test d'écriture non intrusif
		if (t.pilot && t.pilot.total) {
			for (const r of t.pilot.notReleased) add("crit", d, `${r.object} ${r.name || ""} : priorité 16 non relâchée après le test`.replace(/\s+/g, " "), "Relâcher la priorité 16 depuis la fiche du point", { pointId: r.pointId });
			for (const r of t.pilot.rows.filter((x) => x.status === "failed" && x.released)) add("warn", d, `Test d'écriture en échec sur ${r.object} ${r.name || ""} : ${r.reason}`.replace(/\s+/g, " "), "Vérifier les droits d'écriture et la configuration de l'objet dans l'automate", { pointId: r.pointId });
			if (t.pilot.skipped && !t.pilot.ok && !t.pilot.failed) add("info", d, `Test d'écriture non réalisé (${t.pilot.skipped} point(s)) : ${t.pilot.rows[0].reason}`, "Tester une commande à la main depuis la fiche d'un point");
		}

		// commandes
		const cmdPoints = pts.filter((p) => objectType(p.typeId).cmd).length;
		if (cmdPoints) {
			s.cmdDevices++;
			if (testedDevices.has(d.deviceId) || (t.pilot && t.pilot.ok > 0)) s.cmdTested++;
		}

		perDevice.push({
			id: d.id,
			name: d.name || "",
			deviceId: d.deviceId,
			address: d.address || "",
			networkName: d.networkName || "",
			label: label(d),
			points: pts.length,
			empty,
			cmdPoints,
			suspicious: suspicious.slice(0, 20).map(([p, why]) => ({ pointId: p.id, object: `${objectType(p.typeId).short}${p.instance}`, name: p.name, value: p.value, why })),
			profile: m.profile || "",
			monitored: !!m.monitored,
			timeSeries: m.timeSeries || "",
			health,
			commLabel: st ? st.label : "",
			live: t.live || null,
			pilot: t.pilot || null,
			status: t.status && t.status.read ? { total: t.status.total, read: t.status.read, counts: t.status.counts, rows: t.status.rows.slice(0, 50) } : null,
		});
	}

	// points laissés forcés par un test de la session
	const forced = forcedPoints(sessionWrites);
	for (const w of forced) {
		const d = devices.find((x) => x.deviceId === w.deviceId);
		add("warn", d || { name: w.device, deviceId: w.deviceId }, `${w.object} ${w.point} toujours forcé à « ${w.value} » en P${w.priority} par un test`, "Relâcher la priorité depuis la fiche du point", { pointId: w.pointId });
	}

	// IP de découverte unicast restées muettes
	const ips = unanswered.filter((e) => !networkName || !e.network || e.network === networkName);
	for (const e of ips) {
		const ip = { name: `IP ${e.address}`, deviceId: e.deviceId === undefined ? "" : e.deviceId };
		if (e.status === "silent") add("warn", ip, `Aucune réponse à la découverte depuis le ${fmtDate(e.firstMissedAt)} (${e.attempts} essai(s)) — réseau ${e.network || "?"}`, e.watched ? "Surveillée : vous serez prévenu quand elle répondra" : "Vérifier l'automate, ou la surveiller (onglet IP surveillées)");
		else if (e.status === "answered") add("info", ip, `Répond maintenant (« ${e.answered.name || "sans nom"} » #${e.answered.deviceId})`, "Créer l'automate par une découverte (onglet IP surveillées)");
	}

	const order = { crit: 0, warn: 1, info: 2 };
	findings.sort((a, b) => order[a.level] - order[b.level] || String(a.device).localeCompare(String(b.device), "fr", { numeric: true }));
	const crit = findings.filter((f) => f.level === "crit").length;
	const warn = findings.filter((f) => f.level === "warn").length;
	const info = findings.length - crit - warn;

	// score : moyenne pondérée des taux de conformité de chaque domaine
	const n = Math.max(1, s.devices);
	const ratio = {
		ident: s.identOk / n,
		inventory: s.devicesWithPoints / n,
		values: s.points ? Math.max(0, s.pointsWithValue - s.suspicious) / s.points : 0,
		profiles: s.withProfile / n,
		supervision: s.monitored / n,
		// inconnu = à moitié vérifié, dégradé = à moitié conforme
		comm: (s.commOk + 0.5 * s.commWarn + 0.5 * (s.devices - s.commKnown)) / n,
		commands: (s.cmdDevices ? s.cmdTested / s.cmdDevices : 1) * (forced.length ? 0.5 : 1),
	};
	const domains = DOMAINS.map((dm) => ({ ...dm, ratio: s.devices ? Math.max(0, Math.min(1, ratio[dm.id])) : 0 })).map((dm) => ({ ...dm, points: Math.round(dm.ratio * dm.weight * 10) / 10 }));
	let score = Math.round(domains.reduce((a, dm) => a + dm.ratio * dm.weight, 0));
	const capped = crit > 0 && score > CRIT_SCORE_CAP;
	if (capped) score = CRIT_SCORE_CAP;

	const has = (re) => findings.some((f) => re.test(f.message));
	const liveRan = perDevice.filter((d) => d.live && d.live.total);
	const pilotRan = perDevice.filter((d) => d.pilot && d.pilot.total);
	const extraChecks = [];
	if (liveRan.length) {
		const reachable = liveRan.filter((d) => d.live.ok === d.live.total).length;
		extraChecks.push({ ok: reachable === liveRan.length, label: `Lecture directe sans erreur (${reachable}/${liveRan.length} automates)` });
	}
	const statusRan = perDevice.filter((d) => d.status);
	if (statusRan.length) {
		const bad = statusRan.filter((d) => Object.values(d.status.counts).some(Boolean)).length;
		extraChecks.push({ ok: bad === 0, label: `Aucun point en alarme, en défaut, forcé ou hors service (${statusRan.length - bad}/${statusRan.length} automates)` });
	}
	if (pilotRan.length) {
		const bad = pilotRan.filter((d) => d.pilot.failed > 0).length;
		extraChecks.push({ ok: bad === 0, label: `Tests d'écriture non intrusifs réussis (${pilotRan.length - bad}/${pilotRan.length} automates)` });
	}
	return {
		at: Date.now(),
		s,
		crit,
		warn,
		info,
		findings,
		writes: sessionWrites,
		forced,
		unanswered: ips,
		unansweredSilent: ips.filter((e) => e.status === "silent").length,
		score,
		capped,
		domains,
		perDevice,
		fullTests: Object.keys(tests).length > 0,
		checklist: [
			{ ok: !has(/^Device ID/), label: "Device ID uniques" },
			{ ok: !has(/sans nom|Nom « .* » partagé/), label: "Noms d'automates renseignés et uniques" },
			{ ok: !has(/Adresse IP absente/), label: "Adresses renseignées" },
			{ ok: s.devices > 0 && s.devicesWithPoints === s.devices, label: "Tous les automates inventoriés" },
			{ ok: s.points > 0 && s.pointsWithValue === s.points, label: "Tous les points ont une valeur" },
			{ ok: s.points > 0 && s.suspicious === 0, label: "Aucune valeur suspecte (défaut capteur, hors plage)" },
			{ ok: s.points > 0 && s.alarms === 0, label: "Aucune alarme active" },
			{ ok: s.devices > 0 && s.withProfile === s.devices, label: "Profils de supervision liés" },
			{ ok: s.devices > 0 && s.monitored === s.devices, label: "Supervision démarrée partout" },
			{ ok: s.commKnown > 0 && s.commKo === 0, label: "Communication OK (indicateurs de l'organ)" },
			{ ok: !s.cmdDevices || s.cmdTested === s.cmdDevices, label: `Commandes testées sur chaque automate pilotable (${s.cmdTested}/${s.cmdDevices})` },
			{ ok: forced.length === 0, label: "Aucun point laissé forcé après les tests" },
			{ ok: !ips.some((e) => e.status !== "created"), label: "Toutes les IP de découverte ont répondu" },
			...extraChecks,
		],
	};
}
