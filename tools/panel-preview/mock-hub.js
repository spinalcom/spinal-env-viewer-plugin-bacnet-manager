/*
 * Faux Hub pour le banc de prévisualisation : même interface que src/vue/panels/bacnetAssistant/hub.js,
 * données simulées (un organ, deux réseaux, quelques automates, valeurs qui évoluent).
 */
import { parseRules, serializeRules } from "../../src/vue/panels/bacnetAssistant/supervisionRules";
export const DISCOVER_STATES = {
	initial: "initial", readyToDiscover: "readyToDiscover", discovering: "discovering", discovered: "discovered",
	readyToCreate: "readyToCreate", creating: "creating", created: "created", error: "error", timeout: "timeout",
	cancelled: "cancelled", pending: "pending", stopped: "stopped",
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const networks = [
	{ id: "net-a", name: "GTB Bâtiment A" },
	{ id: "net-b", name: "Chaufferie" },
];
const devices = [
	{ id: "dev-1", networkId: "net-a", name: "CTA-01", deviceId: 1001, address: "192.168.10.21", vendorId: 5, description: "Centrale de traitement d'air RDC", signature: "sig-cta" },
	{ id: "dev-2", networkId: "net-a", name: "CTA-02", deviceId: 1002, address: "192.168.10.22", vendorId: 5, description: "", signature: "sig-cta" },
	{ id: "dev-3", networkId: "net-a", name: "", deviceId: 1003, address: "192.168.10.23", vendorId: 7, description: "" },
	{ id: "dev-4", networkId: "net-b", name: "CHAUD-01", deviceId: 2001, address: "192.168.20.5", vendorId: 24, sadr: { net: 2001, adr: [12] }, description: "Régulation chaudières" },
];
const points = {
	"dev-1": [
		[0, 1, "T_Soufflage", "degrees celsius", 18.4], [0, 2, "T_Reprise", "degrees celsius", 21.2], [0, 3, "HR_Reprise", "percent relative humidity", 46],
		[1, 1, "Vanne_Chaud", "percent", 35], [2, 1, "Consigne_T", "degrees celsius", 19], [3, 1, "Défaut_Filtre", "", 1], [3, 2, "Alarme_Gel", "", 0],
		[4, 1, "Marche_Ventil", "", 1], [5, 1, "Mode_Eco", "", 0], [19, 1, "Mode_Fonct", "", 2], [0, 4, "CO2_Reprise", "parts per million", ""],
	],
	"dev-2": [[0, 1, "T_Soufflage", "degrees celsius", 17.9], [4, 1, "Marche_Ventil", "", 0], [2, 1, "Consigne_T", "degrees celsius", 20]],
	"dev-4": [[0, 1, "T_Départ", "degrees celsius", 62.5], [0, 2, "T_Retour", "degrees celsius", 48.1], [4, 1, "Brûleur", "", 1], [2, 3, "Consigne_Départ", "degrees celsius", 65]],
};
// gros site de test : ?big=N ajoute N automates de 400 points (mesure des performances de l'analyse)
const BIG = Number(new URLSearchParams(typeof location !== "undefined" ? location.search : "").get("big")) || 0;
for (let i = 0; i < BIG; i++) {
	const id = `big-${i}`;
	devices.push({ id, networkId: i % 2 ? "net-b" : "net-a", name: `AUTO-${i}`, deviceId: 5000 + i, address: `10.0.${Math.floor(i / 250)}.${(i % 250) + 1}`, vendorId: 5, description: "" });
	points[id] = Array.from({ length: 400 }, (_, k) => [[0, 1, 2, 3, 4, 5][k % 6], Math.floor(k / 6) + 1, `P_${k}`, k % 6 < 3 ? "degrees celsius" : "", k % 6 < 3 ? 20 + (k % 7) : k % 2]);
}
points["dev-1"].push([14, 1, "Mode_CTA", "", 2]);
const values = {};
const labelsOf = { "dev-1-14-1": { 1: "Arrêt", 2: "Confort", 3: "Réduit" }, "dev-1-4-1": { 0: "Arrêt", 1: "Marche" } };
const flagsOf = { "dev-1-0-1": { fault: true }, "dev-1-4-1": { overridden: true }, "dev-4-0-2": { inAlarm: true } };
const reliabilityOf = { "dev-1-0-1": 1 };
export const currentUser = () => "marie";
let commandLogEntries = [
	{ at: Date.now() - 2 * 86400e3, action: "write", address: "192.168.10.21", deviceId: 1001, type: 2, instance: 1, value: 21, priority: 8, ok: true, user: "paul", pointName: "Consigne_T", deviceName: "CTA-01" },
	{ at: Date.now() - 86400e3, action: "release", address: "192.168.10.21", deviceId: 1001, type: 2, instance: 1, priority: 8, ok: true, user: "paul", pointName: "Consigne_T", deviceName: "CTA-01" },
	{ at: Date.now() - 3600e3, action: "write", address: "192.168.10.22", deviceId: 1002, type: 4, instance: 1, value: 1, priority: 10, ok: false, error: "BacnetError - Class:2 - Code:40" },
];
let timedEntries = [];
const eventEntries = [
	{ at: Date.now() - 26 * 3600e3, kind: "deviceLost", deviceId: 2001, deviceName: "CHAUD-01", address: "192.168.20.5", error: "ERR_TIMEOUT" },
	{ at: Date.now() - 25.4 * 3600e3, kind: "deviceBack", deviceId: 2001, deviceName: "CHAUD-01", address: "192.168.20.5", since: Date.now() - 26 * 3600e3 },
	{ at: Date.now() - 5 * 3600e3, kind: "alarmOn", deviceId: 1001, deviceName: "CTA-01", type: 3, instance: 2, pointName: "Alarme_Gel" },
	{ at: Date.now() - 4.9 * 3600e3, kind: "alarmOff", deviceId: 1001, deviceName: "CTA-01", type: 3, instance: 2, pointName: "Alarme_Gel", since: Date.now() - 5 * 3600e3 },
	{ at: Date.now() - 2 * 3600e3, kind: "alarmOn", deviceId: 1001, deviceName: "CTA-01", type: 3, instance: 1, pointName: "Défaut_Filtre" },
];
const commandWatchers = [];
const emitCommands = () => commandWatchers.forEach((cb) => cb(JSON.parse(JSON.stringify({ log: commandLogEntries, timed: timedEntries, events: eventEntries }))));
const logCommand = (action, device, point, extra) => {
	commandLogEntries.push({ at: Date.now(), action, address: device.address, deviceId: device.deviceId, type: point.typeId, instance: point.instance, ok: true, user: currentUser(), pointName: point.name, deviceName: device.name, ...extra });
	emitCommands();
};
export async function watchCommands(organ, onChange) {
	commandWatchers.push(onChange);
	emitCommands();
	return () => commandWatchers.splice(commandWatchers.indexOf(onChange), 1);
}
export async function readPointStatus(organ, device, pts, { texts, values: withValues } = {}) {
	await wait(400);
	if (device.deviceId === 1003) throw new Error("BacnetError - timeout");
	return pts.map((p) => ({ flags: { inAlarm: false, fault: false, overridden: false, outOfService: false, ...(flagsOf[p.id] || {}) }, reliability: reliabilityOf[p.id] || 0, labels: texts ? labelsOf[p.id] : undefined, value: withValues ? values[p.id] : undefined }));
}
export function saveStateLabels() {}
export async function timedWrite(organ, device, point, value, priority, durationS) {
	await writePoint(organ, device, point, value, priority, true);
	const releaseAt = Date.now() + durationS * 1000;
	timedEntries = timedEntries.concat([{ address: device.address, deviceId: device.deviceId, objectId: { type: point.typeId, instance: point.instance }, priority, value, releaseAt, user: currentUser() }]);
	logCommand("timed", device, point, { value, priority, until: releaseAt });
	return { array: [], releaseAt };
}
export async function readHealth() {
	await wait(500);
	return {
		readAt: Date.now(),
		organ: { version: "3.9.0", node: "v20", uptimeS: 187000, memory: { rssMB: 612, heapMB: 410, heapLimitMB: 4144 } },
		service: { version: "1.5.0", expectedVersion: "1.5.1", outdated: true, auth: { mode: "warn", unauthenticated: ["ancien-organ", "ancien-organ"] }, reducedPackets: [{ address: "192.168.10.21", maxBytes: 1024 }], protocol: 2, capabilities: ["pointStatus", "pointValues"], hostedHere: true, ok: true, responseMs: 4, uptimeS: 187000, queued: { interactive: 0, polling: 6, bulk: 2 }, running: [{ name: "readMany" }, { name: "readMany" }] },
		monitoring: { devices: 2, intervals: 3 },
		objectReads: { waiting: 0, running: 1, locks: 0 },
		timedReleases: timedEntries.length,
	};
}
export function setDeadband(device, value) {
	const m = monitoring[device.id];
	if (!m || !monitoringOf(device.id).hasListener) throw new Error(`Démarrez d'abord la supervision de « ${device.name} » : le seuil se règle sur son modèle de supervision`);
	m.deadband = value;
	return monitoringOf(device.id);
}
const watchers = {};
const monitoring = {
	"dev-1": { profile: "CTA Siemens", monitored: true, timeSeries: "onChange" },
	"dev-2": { profile: "CTA Siemens", monitored: false, timeSeries: "none" },
	"dev-3": { profile: "", monitored: false, timeSeries: "none" },
	"dev-4": { profile: "Chaufferie", monitored: true, timeSeries: "all" },
};
const communication = {
	// codes publiés par l'organ : 1 en ligne, 2 dégradée, 0 hors ligne, -1 arrêtée, -2 en attente
	"dev-1": { bacnetStatus: 1, bacnetLast: new Date(Date.now() - 95e3).toISOString(), bacnetResponseTime: 42, successRate: 100, failureRate: 0, successfulPoints: 10, failedPoints: 0, pingStatus: 1, pingResponseTime: 3.4, pingLast: new Date(Date.now() - 20e3).toISOString() },
	"dev-2": { bacnetStatus: 1, bacnetLast: new Date(Date.now() - 30e3).toISOString(), bacnetResponseTime: 61, successRate: 100, failureRate: 0, successfulPoints: 3, failedPoints: 0 },
	"dev-3": { bacnetStatus: 0, bacnetLast: new Date(Date.now() - 4 * 3600e3).toISOString(), successRate: 0, failureRate: 100, successfulPoints: 0, failedPoints: 12, pingStatus: 0, pingLast: new Date(Date.now() - 50e3).toISOString() },
	"dev-4": { bacnetStatus: 2, bacnetLast: new Date(Date.now() - 400e3).toISOString(), bacnetResponseTime: 380, successRate: 87.5, failureRate: 12.5, successfulPoints: 7, failedPoints: 1 },
};

// ?big : CTA-01 avec 600 points (mesure des performances)
if (typeof location !== "undefined" && /big/.test(location.search)) {
	const n = Number((/big=(\d+)/.exec(location.search) || [])[1]) || 600; // ?big=2100 : CTA-01 avec ~2100 points
	for (let i = 10; i < 10 + Math.ceil(n / 3); i++) for (const t of [0, 2, 4]) points["dev-1"].push([t, i, `P${t}_${i}`, t === 4 ? "" : "degrees celsius", t === 4 ? 0 : 20]);
}

function makePoints(deviceId) {
	return (points[deviceId] || []).map(([typeId, instance, name, unit, value]) => {
		const id = `${deviceId}-${typeId}-${instance}`;
		if (!(id in values)) values[id] = value;
		return { id, group: ["AI", "AO", "AV", "BI", "BO", "BV"][typeId] || "MSV", name, instance, typeId, unit, value: values[id], labels: null, description: "", min: typeId === 2 ? 10 : undefined, max: typeId === 2 ? 30 : undefined };
	});
}

setInterval(() => {
	for (const id of Object.keys(watchers)) {
		if (typeof values[id] !== "number" || /-(3|4|5|14|19)-\d+$/.test(id)) continue;
		values[id] = Math.round((values[id] + (Math.random() - 0.5) * 0.6) * 100) / 100;
		watchers[id].forEach((cb) => cb(values[id]));
	}
}, 2000);

export const getNode = (id) => ({ id });

export async function readOrgan() {
	await wait(300);
	return {
		id: "organ-1", name: "spinal-organ-bacnet", type: "BACNET_ORGAN", canRestart: true, features: ["objectReadQueue", "readModes", "heartbeat", "liveRead", "writeCheck", ...(/[?&]old=1/.test(location.search) ? [] : ["pointStatus", "timedWrite", "commandLog", "health", "historyDeadband", "pointValues", "eventLog"])],
		attributes: [{ key: "version", value: "3.7.0" }, { key: "restart", value: false }],
	};
}
export async function restartOrgan() {}

// IP de découverte sans réponse notées par l'organ ; 10.0.9.12 (surveillée) « répond » 8 s après l'ouverture,
// une IP mise sous surveillance est « sondée » 1,5 s plus tard (probeNow remis à false)
const settingsA = { port: 47808, interface: "", apduTimeout: 3000, broadcastAddress: "255.255.255.255" };
let unanswered = [
	{ address: "192.168.10.40", deviceId: 1040, network: "GTB Bâtiment A", settings: settingsA, firstMissedAt: Date.now() - 3 * 86400e3, lastProbeAt: Date.now() - 120e3, attempts: 412, answered: null },
	{ address: "192.168.10.41", deviceId: "", network: "GTB Bâtiment A", settings: settingsA, firstMissedAt: Date.now() - 3 * 86400e3, lastProbeAt: Date.now() - 120e3, attempts: 412, answered: null },
	{ address: "10.0.9.12", deviceId: "", network: "Chaufferie", settings: settingsA, firstMissedAt: Date.now() - 86400e3, lastProbeAt: Date.now() - 200e3, attempts: 150, answered: null, watched: true },
	{ address: "192.168.10.22", deviceId: 1002, network: "GTB Bâtiment A", settings: settingsA, firstMissedAt: Date.now() - 5 * 86400e3, lastProbeAt: Date.now() - 4 * 86400e3, attempts: 3, answered: { at: Date.now() - 4 * 86400e3, deviceId: 1002, name: "CTA-02", address: "192.168.10.22" } },
];
const unansweredWatchers = [];
export async function watchUnanswered(organ, onChange) {
	unansweredWatchers.push(onChange);
	onChange(JSON.parse(JSON.stringify(unanswered)));
	setTimeout(() => {
		unanswered = unanswered.map((e) => (e.address === "10.0.9.12" ? { ...e, lastProbeAt: Date.now(), answered: { at: Date.now(), deviceId: 3012, name: "CHAUD-02", address: "10.0.9.12" } } : e));
		unansweredWatchers.forEach((cb) => cb(JSON.parse(JSON.stringify(unanswered))));
	}, 8000);
	return () => {};
}
export async function saveUnanswered(organ, list) {
	unanswered = JSON.parse(JSON.stringify(list));
	unansweredWatchers.forEach((cb) => cb(JSON.parse(JSON.stringify(unanswered))));
	if (unanswered.some((e) => e.probeNow))
		setTimeout(() => {
			unanswered = unanswered.map((e) => (e.probeNow ? { ...e, probeNow: false, lastProbeAt: Date.now(), attempts: e.attempts + 1 } : e));
			unansweredWatchers.forEach((cb) => cb(JSON.parse(JSON.stringify(unanswered))));
		}, 1500);
}

export async function loadNetworks() {
	return networks.map((n) => ({ ...n }));
}
export async function loadDevices(network) {
	await wait(100);
	return devices.filter((d) => d.networkId === network.id).map((d) => ({ sadr: null, ...d, networkName: network.name }));
}
export async function loadPoints(deviceId, onProgress) {
	const points = makePoints(deviceId);
	for (let i = 0; i < points.length; i += 100) {
		if (onProgress) onProgress(i, points.length);
		await wait(points.length > 500 ? 80 : 50);
	}
	if (onProgress) onProgress(points.length, points.length);
	return points;
}
export function watchPoint(pointId, cb) {
	(watchers[pointId] = watchers[pointId] || []).push(cb);
	return () => (watchers[pointId] = watchers[pointId].filter((x) => x !== cb));
}
export async function loadCommunication(deviceId) {
	return { ...(communication[deviceId] || {}) };
}

export async function startDiscovery(ctx, network, onState) {
	window.__lastDiscovery = network; // inspection depuis le banc
	onState(DISCOVER_STATES.initial);
	let cancelled = false;
	const found = [
		{ address: "192.168.10.21", deviceId: 1001, name: "CTA-01", vendorId: 5 },
		{ address: "192.168.10.24", deviceId: 1004, name: "CTA-04", vendorId: 5, description: "Étage 2" },
		{ address: "192.168.10.25", deviceId: 1005, name: "VAV-12", vendorId: 7 },
		{ address: "192.168.20.5", deviceId: 2002, name: "CHAUD-02", vendorId: 24, SADR: { net: 2001, adr: [13] } },
	];
	setTimeout(() => !cancelled && onState(DISCOVER_STATES.discovering), 50);
	setTimeout(() => !cancelled && onState(DISCOVER_STATES.discovered), 2500);
	return {
		getDevices: async () => found,
		async create(list) {
			onState(DISCOVER_STATES.creating);
			await wait(1500);
			let net = networks.find((n) => n.name === network.name);
			if (!net) networks.push((net = { id: "net-" + Date.now(), name: network.name }));
			list.forEach((d, i) => devices.push({ id: `new-${Date.now()}-${i}`, networkId: net.id, name: d.name, deviceId: d.deviceId, address: d.address, vendorId: d.vendorId }));
			onState(DISCOVER_STATES.created);
		},
		cancel() {
			cancelled = true;
		},
		async dispose() {
			cancelled = true;
		},
	};
}

export const READ_MODES = { changed: "Nouveaux et modifiés", missing: "Sans points uniquement", force: "Tous (forcer)" };

// organ simulé : 2 lectures en parallèle ; dev-1 inchangé, dev-4 sans révision, dev-3 échoue deux fois
const organSlots = { free: 2, waiters: [] };
const takeSlot = () => (organSlots.free > 0 ? (organSlots.free--, Promise.resolve()) : new Promise((r) => organSlots.waiters.push(r)));
const releaseSlot = () => (organSlots.waiters.length ? organSlots.waiters.shift()() : organSlots.free++);
const REVISION = { "dev-1": "same", "dev-2": "changed", "dev-4": "none" };

// CTA-02 : deux variables non créées, une de moins après relecture
devices[1].missingPoints = JSON.stringify({ at: Date.now() - 3600e3, total: 2, items: [{ type: 3, instance: 748, reason: "unread" }, { type: 2, instance: 12, reason: "noName" }] });
export const readMissingPoints = (id) => (id === "dev-2" ? JSON.stringify({ at: Date.now(), total: 1, items: [{ type: 2, instance: 12, reason: "noName" }] }) : "");

export async function submitObjectRead(ctx, device, types, mode = "force") {
	await wait(80);
	return { device, mode };
}

// ?stall=1 : le premier automate lu paraît « sans nouvelles », puis l'organ termine la lecture 3 s plus tard
const STALL = typeof location !== "undefined" && /[?&]stall=1/.test(location.search);
let stalled = false;
export async function trackObjectRead({ device, mode }, onProgress, onLate) {
	if (STALL && !stalled) {
		stalled = true;
		onProgress(10, "lit la liste des objets");
		await wait(600);
		setTimeout(() => {
			if (!points[device.id]) points[device.id] = [[0, 1, "T_Ambiante", "degrees celsius", 21.5]];
			if (onLate) onLate({ ok: true, skipped: false, reason: "" });
		}, 3000);
		return { ok: false, stalled: true, reason: "l'organ ne donne plus de nouvelles : vérifiez qu'il est démarré (suivi maintenu : mis à jour si l'organ termine la lecture)" };
	}
	onProgress(-1, "a mis la demande en file d'attente", true);
	for (let attempt = 1; attempt <= 2; attempt++) {
		await takeSlot();
		try {
			const hasPoints = !!points[device.id];
			if (attempt === 1 && mode !== "force" && hasPoints) {
				if (mode === "missing") return { ok: true, skipped: true, reason: "ignoré : déjà des points" };
				onProgress(-1, "compare la révision de l'automate");
				await wait(300);
				if (REVISION[device.id] === "same") return { ok: true, skipped: true, reason: "inchangé depuis la dernière lecture" };
				if (REVISION[device.id] === "none") return { ok: true, skipped: true, reason: "ignoré : points existants (révision non disponible)" };
			}
			for (let p = 0; p <= 100; p += 25) {
				onProgress(p, "lit la liste des objets");
				await wait(150);
			}
			if (device.id === "dev-3") {
				if (attempt === 1) {
					onProgress(-1, "relancera la lecture en fin de file (2e tentative, élément par élément)", true);
					continue;
				}
				return { ok: false, reason: "l'organ n'a pas pu lire les objets de l'automate (voir ses journaux)" };
			}
			for (let p = 0; p <= 100; p += 25) {
				onProgress(p, "lit le détail des objets");
				await wait(150);
			}
			if (!points[device.id]) points[device.id] = [[0, 1, "T_Ambiante", "degrees celsius", 21.5], [5, 2, "Occupation", "", 1]];
			return { ok: true, skipped: false, reason: "" };
		} finally {
			releaseSlot();
		}
	}
	return { ok: false, reason: "échec" };
}

export async function readDeviceObjects(ctx, device, types, onProgress, mode = "force", onLate) {
	return trackObjectRead(await submitObjectRead(ctx, device, types, mode), onProgress, onLate);
}

export async function listPendingReads() {
	return [];
}

export async function writePoint(organ, device, point, value, priority = 8, timed = false) {
	await wait(900);
	if (point.typeId === 3 || (point.typeId === 0 && point.instance === 1)) throw new Error("Failed to write property with all possible data types: BacnetError - Class:2 - Code:40");
	values[point.id] = value;
	priorities[point.id] = { ...(priorities[point.id] || { 16: point.value }), [priority]: value };
	(watchers[point.id] || []).forEach((cb) => cb(value));
	if (!timed) logCommand("write", device, point, { value, priority });
	return "success";
}

const priorities = {};
export async function releasePriority(organ, device, point, priority) {
	await wait(700);
	const own = priorities[point.id] || { 16: point.value };
	delete own[priority];
	priorities[point.id] = own;
	const result = await readPriorityArray(organ, device, point);
	const active = result.slots.find((s) => s.value !== null);
	values[point.id] = active ? active.value : result.relinquishDefault;
	(watchers[point.id] || []).forEach((cb) => cb(values[point.id]));
	timedEntries = timedEntries.filter((e) => !(e.deviceId === device.deviceId && e.priority === priority && e.objectId.type === point.typeId && e.objectId.instance === point.instance));
	logCommand("release", device, point, { priority });
	return result;
}

// analyse complète : l'automate #1003 ne répond pas ; BO1 de CTA-01 refuse l'écriture ; AV1 a sa P16 occupée
export async function liveRead(organ, device, points) {
	await wait(120 + points.length * 30);
	if (device.deviceId === 1003) return points.map((p, i) => (i === 0 ? { error: "BacnetError - timeout", ms: 3000 } : { skipped: true, error: "non lu : automate sans réponse à une lecture précédente" }));
	return points.map((p) => ({ value: p.value === "" ? null : p.value, ms: device.deviceId === 2001 ? 1800 + Math.round(Math.random() * 400) : 30 + Math.round(Math.random() * 60) }));
}
export async function writeCheck(organ, device, points) {
	await wait(200 + points.length * 150);
	return points.map((p) => {
		const short = { 1: "AO", 2: "AV", 4: "BO", 5: "BV", 14: "MO", 19: "MV" }[p.typeId] + p.instance;
		if (device.deviceId === 1001 && short === "BO1") return { status: "failed", reason: "écriture refusée : BacnetError - Class:2 - Code:40 (WRITE_ACCESS_DENIED)", value: p.value, released: true, ms: 300 };
		if (short === "AV1") return { status: "skipped", reason: "priorité 16 déjà occupée (valeur 22) : test non réalisé pour ne pas l'écraser", activePriority: 16 };
		return { status: "ok", reason: "écriture acceptée et relue", value: p.value, activePriority: null, released: true, ms: 250 };
	});
}
let savedReport = null;
export async function saveCommissioningReport(organ, report) {
	savedReport = JSON.parse(JSON.stringify(report));
}
export async function loadCommissioningReport() {
	return savedReport ? JSON.parse(JSON.stringify(savedReport)) : null;
}

export async function readPriorityArray(organ, device, point) {
	await wait(500);
	if (point.typeId === 3 || (point.typeId === 0 && point.instance === 1)) throw new Error("BacnetError - Class:2 - Code:32");
	const slots = Array.from({ length: 16 }, (_, i) => ({ priority: i + 1, value: null }));
	const own = priorities[point.id] || {};
	if (!priorities[point.id]) own[16] = point.value === "" ? null : point.value;
	for (const [p, v] of Object.entries(own)) slots[p - 1].value = v;
	const active = slots.find((s) => s.value !== null);
	return { slots, activePriority: active ? active.priority : null, relinquishDefault: 0, readAt: Date.now() };
}

function monitoringOf(deviceId) {
	const m = monitoring[deviceId] || { profile: "", monitored: false, timeSeries: "none" };
	if (m.hasListener === undefined) m.hasListener = !!m.monitored;
	if (!m.indicators) m.indicators = { bacnet: false, ping: false };
	return { ...m, indicators: { ...m.indicators } };
}
export async function readMonitoring(deviceId) {
	await wait(150);
	return monitoringOf(deviceId);
}
export function setIndicator(device, kind, enabled) {
	const m = monitoring[device.id];
	if (!m || !monitoringOf(device.id).hasListener) throw new Error(`Démarrez d'abord la supervision de « ${device.name} » : ses indicateurs se règlent sur son modèle de supervision`);
	m.indicators = { ...m.indicators, [kind]: !!enabled };
	return monitoringOf(device.id);
}
export async function startMonitoring(ctx, device, timeSeries) {
	const m = monitoring[device.id];
	if (!m || !m.profile) throw new Error(`« ${device.name} » n'a pas de profil de supervision lié`);
	await wait(600);
	Object.assign(m, { monitored: true, hasListener: true, timeSeries: timeSeries || m.timeSeries });
	return monitoringOf(device.id);
}
export function stopMonitoring(device) {
	Object.assign(monitoring[device.id], { monitored: false });
	return { ...monitoring[device.id] };
}
export function setTimeSeries(device, mode) {
	Object.assign(monitoring[device.id], { timeSeries: mode });
	return { ...monitoring[device.id] };
}

/* profil automatique */
const profileNames = ["CTA Siemens", "Chaufferie"];
const autoProfiles = { "dev-2": { inputs: 30000, outputs: 60000, values: 300000, others: 0 } };
export async function linkedProfileInfo(deviceId) {
	const name = (monitoring[deviceId] && monitoring[deviceId].profile) || "";
	const intervals = autoProfiles[deviceId] || null;
	return { name, auto: !!(name && intervals), intervals };
}
export async function updateProfileIntervals(deviceId, intervals, onProgress) {
	for (let i = 1; i <= 5; i++) {
		await wait(80);
		onProgress && onProgress(i, 5);
	}
	autoProfiles[deviceId] = { ...intervals };
	return { moved: 2, total: 5 };
}
export async function listProfileNames() {
	return [...profileNames];
}
export async function generateProfile(ctx, device, plan, { name, link = true, intervals, onProgress } = {}) {
	if (link) autoProfiles[device.id] = { ...intervals };
	for (let i = 1; i <= plan.total; i++) {
		await wait(60);
		if (onProgress) onProgress(i, plan.total);
	}
	profileNames.push(name);
	if (link) monitoring[device.id] = Object.assign(monitoring[device.id] || { monitored: false, timeSeries: "none" }, { profile: name });
	window.__lastProfile = { name, plan, link };
	return "profile-" + profileNames.length;
}

/* supervision point par point */
const pointSup = {};
function supFor(deviceId) {
	if (!pointSup[deviceId]) {
		const fam = autoProfiles[deviceId] || {};
		const cat = (t) => ({ 0: "inputs", 3: "inputs", 13: "inputs", 1: "outputs", 4: "outputs", 14: "outputs", 2: "values", 5: "values", 19: "values" }[t] || "others");
		pointSup[deviceId] = {};
		for (const [t, i] of (points[deviceId] || []).map((p) => [p[0], p[1]])) {
			const v = fam[cat(t)];
			pointSup[deviceId][`${t}_${i}`] = { interval: v ? String(v) : "60000", override: "", absent: false, cat: cat(t) };
		}
	}
	return pointSup[deviceId];
}
export async function loadPointSupervision(deviceId, profileId) {
	if (profileId) return loadProfileSupervision(deviceId, profileId);
	await wait(200);
	const name = (monitoring[deviceId] && monitoring[deviceId].profile) || "";
	if (!name || !points[deviceId]) return { profile: null, points: {} };
	const intervals = autoProfiles[deviceId] || null;
	const map = supFor(deviceId);
	const out = {};
	for (const [k, v] of Object.entries(map)) out[k] = { interval: v.interval, override: v.override, absent: v.absent };
	return { profile: Object.assign(await describe(name), { linked: true }), points: out };
}
export async function loadSupervisedPoints(deviceId, typeIds) {
	const { points: all } = await loadPointSupervision(deviceId);
	return Object.fromEntries(Object.entries(all).filter(([k, v]) => typeIds.includes(Number(k.split("_")[0])) && v.interval !== "0"));
}
export async function setPointSupervision(deviceId, keys, value) {
	await wait(300);
	const map = supFor(deviceId);
	let changed = 0;
	let missing = 0;
	for (const k of keys) {
		const s = map[k];
		if (!s) { missing++; continue; }
		const owner = usersOf(monitoring[deviceId].profile).find((id) => autoProfiles[id]);
		const fam = (owner && autoProfiles[owner]) || {};
		const target = value === "family" ? String(fam[s.cat] || 0) : String(value);
		if (owner) s.override = value === "family" ? "" : String(value);
		if (s.interval !== target) changed++;
		s.interval = target;
	}
	window.__lastSup = { deviceId, keys, value };
	const out = {};
	for (const k of keys) if (map[k]) out[k] = { interval: map[k].interval, override: map[k].override, absent: false };
	return { changed, missing, points: out };
}

/* éditeur de profil */
export async function countPoints(deviceId) {
	await wait(100);
	return (points[deviceId] || []).length;
}
const profId = (name) => "prof:" + name;
const usersOf = (name) => Object.keys(monitoring).filter((id) => monitoring[id] && monitoring[id].profile === name);
const templates = {}; // nom du profil -> signature (profil modèle des automates identiques)
async function describe(name) {
	const users = usersOf(name);
	const owner = users.find((id) => autoProfiles[id]) || "";
	return { id: profId(name), name, auto: !!owner, intervals: owner ? autoProfiles[owner] : null, shared: users.length, owner, template: !!templates[name], templateSignature: templates[name] || "" };
}
export async function linkProfileToDevices(ctx, profileId, deviceIds) {
	await wait(300);
	const name = profileId.slice(5);
	let linked = 0;
	for (const id of deviceIds) {
		const m = monitoring[id] || (monitoring[id] = { profile: "", monitored: false, timeSeries: "none" });
		if (m.profile === name) continue;
		m.profile = name;
		linked++;
	}
	return linked;
}
export function setProfileTemplate(profileId, enabled, signature) {
	const name = profileId.slice(5);
	if (enabled) templates[name] = signature || "";
	else delete templates[name];
}
let rulesText = "";
export async function readSupervisionRules() {
	await wait(80);
	return parseRules(rulesText);
}
export async function saveSupervisionRules(rules) {
	await wait(150);
	rulesText = serializeRules(rules);
	return parseRules(rulesText);
}
export async function listProfiles() {
	await wait(100);
	const names = Array.from(new Set([...profileNames, ...Object.values(monitoring).map((m) => m && m.profile).filter(Boolean)]));
	return Promise.all(names.map(describe));
}
export async function loadProfileSupervision(deviceId, profileId) {
	const linkedName = (monitoring[deviceId] && monitoring[deviceId].profile) || "";
	const name = profileId ? profileId.slice(5) : linkedName;
	if (!name) return { profile: null, points: {} };
	await wait(200);
	const user = linkedName === name ? deviceId : usersOf(name)[0];
	const out = {};
	if (user && points[user]) for (const [k, v] of Object.entries(supFor(user))) out[k] = { interval: v.interval, override: v.override, absent: v.absent };
	return { profile: Object.assign(await describe(name), { linked: linkedName === name }), points: out };
}
export async function saveProfile(ctx, device, { profileId, name, plan, entries, intervals, onProgress } = {}) {
	const finalName = profileId ? profileId.slice(5) : name;
	const before = (monitoring[device.id] && monitoring[device.id].profile) || "";
	for (let i = 1; i <= entries.length; i += Math.max(1, Math.floor(entries.length / 5))) {
		await wait(80);
		onProgress && onProgress(i, entries.length);
	}
	if (!profileId) {
		profileNames.push(name);
		autoProfiles[device.id] = { ...intervals };
	} else if (intervals && autoProfiles[device.id]) autoProfiles[device.id] = { ...intervals };
	monitoring[device.id] = Object.assign(monitoring[device.id] || { monitored: false, timeSeries: "none" }, { profile: finalName });
	const map = supFor(device.id);
	const fam = autoProfiles[device.id] || {};
	let changed = 0;
	let added = 0;
	for (const e of entries) {
		const k = `${e.typeId}_${e.instance}`;
		if (!map[k]) { map[k] = { interval: "0", override: "", absent: false, cat: "values" }; added++; }
		const s = map[k];
		const target = e.value === "family" ? String(fam[s.cat] || 0) : String(e.value);
		if (autoProfiles[device.id]) s.override = e.value === "family" ? "" : String(e.value);
		if (s.interval !== target) changed++;
		s.interval = target;
	}
	window.__lastSave = { profileId, name: finalName, entries, intervals };
	return { profileId: profId(finalName), created: !profileId, linked: before !== finalName, added: profileId ? added : plan.total, changed, total: entries.length };
}

/* historique enregistré : une valeur par minute sur 3 h, constante pour les points pairs */
export async function loadHistory(pointId, hours = 24) {
	await wait(300);
	const now = Date.now();
	if (/-3-\d+$/.test(pointId)) return Array.from({ length: 180 }, (_, i) => ({ t: now - (180 - i) * 60000, v: i > 100 ? 1 : 0 }));
	const flat = String(pointId).length % 2 === 0;
	return Array.from({ length: 180 }, (_, i) => ({ t: now - (180 - i) * 60000, v: flat ? 0.1 : 20 + Math.sin(i / 15) * 2 }));
}

export function openChartViewer(pointId) {
	console.log("[mock] openPanel endpoint_chart_viewer", pointId);
}
