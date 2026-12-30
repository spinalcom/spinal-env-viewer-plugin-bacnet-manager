/*
 * État partagé de l'assistant d'intégration BACnet.
 *
 * Toutes les données viennent du Hub (graphe + modèles traités par l'organ), via ./hub.
 * L'état réactif ne contient que des objets simples ; les SpinalNode restent dans hub.js.
 */
import { parseMissing, missingTitle } from "./missingPoints";
import { buildProfilePlan, intervalKey, PROFILE_OBJECT_TYPES } from "./profilePlan";
import Vue from "vue";
import * as hub from "./hub";
import { networksInScope, scopeOf } from "./networkScope";
import { describeUnanswered, newlyAnswered, withoutAddresses, withWatch } from "./unanswered";
import { LIVE_DEFAULTS, LIVE_FEATURE, WRITE_CHECK_FEATURE, pickLiveSample, pickCommandSample, summarizeLive, summarizePilot } from "./liveTests";
import { COMMAND_LOG_FEATURE, TIMED_WRITE_FEATURE, describeLog, logOfPoint, timedOfPoint } from "./commandLog";
import { EVENT_LOG_FEATURE, describeEvents } from "./eventLog";
import { POINT_STATUS_FEATURE, STATUS_CHUNK, anomaliesOf, summarizeStatus } from "./pointStatus";
import { ALARM_CHUNK, ALARM_TYPES, POINT_VALUES_FEATURE, activeAlarms, alarmCoverage, alarmIsOn, alarmSince, isAlarmPoint, isSummaryAlarm, objectLabel } from "./alarms";
import { savedCollapsed, saveCollapsed } from "./prefs";
import { objectType, SENSOR_TYPES, explainPropertyError } from "./bacnetTypes";

// modules extraits, réexportés pour les composants qui importent depuis ./store
export { OBJECT_TYPES, objectType, SENSOR_TYPES } from "./bacnetTypes";
export { parseTargets, excelToTargetLines } from "./targets";
export { unitShort, valueParts, fmtValue, fmtPoint, ago, sparkPath, healthOf, commStatus, commHealth, agoSince, COMM_STATUS, downloadCsv } from "./format";

/* valeurs mises à jour qui clignotent : au plus FLASH_MAX par fenêtre de FLASH_WINDOW ms */
const FLASH_WINDOW = 1000; // ms
const FLASH_MAX = 30; // valeurs qui clignotent au plus par fenêtre

const DISCOVER = hub.DISCOVER_STATES;

/* début d'une alarme : recherché dans l'historique du Hub */
const ALARM_HISTORY_HOURS = 30 * 24;
const ALARM_HISTORY_MAX = 100; // alarmes dont on cherche le début, au plus
const newAlarms = () => ({ loaded: false, busy: false, progress: 0, label: "", rows: [], devices: {} });

/** modes de « tout lire » (organs récents) */
/** état initial de l'analyse de commissioning (onglet Commissioning) */
function newReport() {
	return {
		scope: "",
		title: "Rapport de commissioning BACnet",
		author: "",
		loading: false,
		progress: 0,
		progressLabel: "",
		analysed: false,
		data: null,
		// analyse complète : lecture en direct et test d'écriture non intrusif (coché à la demande)
		options: { live: true, pilot: false, livePerDevice: LIVE_DEFAULTS.livePerDevice, pilotPerDevice: LIVE_DEFAULTS.pilotPerDevice },
		saved: null, // { at, author } : rapport rechargé depuis l'organ
		tests: {}, // résultats des tests sur les automates (analyse complète)
	};
}

export const READ_MODES = hub.READ_MODES || { changed: "Nouveaux et modifiés", missing: "Sans points uniquement", force: "Tous (forcer)" };

/** dernière relecture d'un automate, gardée quand la liste des alarmes est rechargée */
const pickRead = (d) => (d ? { at: d.at, error: d.error } : {});

export function createStore() {
	const state = Vue.observable({
		loading: false,
		error: "",
		organ: { id: "", name: "", type: "", attributes: [], canRestart: false },
		opening: 0, // incrémenté une fois l'inventaire chargé : les onglets repartent de zéro à chaque ouverture
		unlocked: {}, // points non commandables ouverts à la demande : { [id]: { prio, write } }
		scope: null, // { id, name } du sous-réseau d'ouverture : seul affiché ; null = tout l'organ
		networks: [], // réseaux affichés (portée)
		devices: [], // automates affichés (portée)
		knownDevices: [], // { id, deviceId, name, address, networkName, signature } de tout l'organ : automates déjà connus, automates identiques
		collapsed: {}, // network id -> true si ses automates sont repliés dans la liste
		currentDevice: "",
		pointsLoading: {},
		points: {}, // device id -> point[]
		// device id -> version du chargement (1, 2…) : à lire dans les rendus et calculs à la place de `points`,
		// dont chaque lecture parcourt tous les points (des dizaines de milliers sur un gros site)
		pointsLoaded: {},
		pointCounts: {}, // device id -> nombre d'objets dans le graphe (0 = automate non chargé)
		live: {}, // point id -> { t, history } (points de l'automate affiché)
		reads: {}, // device id -> { running, queued, progress, label, ok, skipped, at }
		batch: null, // lot de lecture en cours ou dernier lot : { ids, startedAt, mode }
		monitoring: {}, // device id -> { profile, monitored, timeSeries, busy }
		supervision: {}, // device id -> { loading, profile, points: { `${typeId}_${instance}`: { interval, override, absent } } }
		communication: {}, // device id -> indicateurs publiés par l'organ
		discovery: { state: DISCOVER.initial, devices: [], message: "", startedAt: 0, network: "" },
		report: newReport(), // analyse de commissioning : gardée dans le store pour survivre aux changements d'onglet
		unanswered: [], // IP de découverte sans réponse suivies par l'organ (voir unanswered.js)
		discoveryPrefill: null, // { entries, at } : adresses à reprendre par l'onglet Découverte
		writes: [], // journal des écritures de la session
		commandLog: [], // journal tenu par l'organ (tous les postes), le plus récent en premier
		events: [], // alarmes et automates perdus, notés par l'organ, le plus récent en premier
		timed: [], // commandes temporaires en cours : l'organ les relâchera
		status: {}, // point id -> { flags, reliability, error, at } : état réel, lu à la demande
		statusReads: {}, // device id -> { running, done, total, at, error }
		health: { loading: false, data: null, error: "" },
		// alarmes actives : rows triées, devices : { [id automate]: { total, at (relues sur l'automate), error,
		// needed, supervised (null : pas encore vérifié), fastestMs, coverageError } }
		alarms: newAlarms(),
		drawer: null, // point id
		profileFor: "", // automate dont l'éditeur de profil est ouvert
		toast: null,
	});

	let ctx = {}; // { graph, context, organ, networkInfo } — non réactif
	let discovery = null;
	let discoveryToken = null;
	let unwatch = [];
	const pointLoads = {}; // chargements de points en cours, par automate
	let pointIndex = new Map(); // point id -> { point, deviceId } (non réactif)
	let unwatchUnanswered = null;
	let unwatchCommands = null;
	let unwatchAlarms = [];
	let alarmPoints = new Map(); // id automate -> points d'alarme (non réactif)
	let alarmStarts = new Map(); // point id -> { since, exact, seenAt } des alarmes actives
	let alarmTimer = null;
	let allUnanswered = []; // liste complète de l'organ (state.unanswered : seulement le sous-réseau ouvert)
	let readQueue = Promise.resolve();
	let session = 0; // incrémenté à chaque ouverture : les suivis d'une session précédente n'écrivent plus dans l'état

	const store = {
		state,

		/* ------------------------------------------------------- utilitaires */
		notify(message, error = false) {
			state.toast = { message, error, at: Date.now() };
			const at = state.toast.at;
			setTimeout(() => {
				if (state.toast && state.toast.at === at) state.toast = null;
			}, error ? 6000 : 3000);
		},

		async run(fn) {
			try {
				return await fn();
			} catch (e) {
				console.error("[bacnet assistant]", e);
				store.notify(e.message || String(e), true);
				return undefined;
			}
		},

		device(id) {
			return state.devices.find((d) => d.id === id);
		},
		/** point par son id (index : sans parcourir tous les points) ; dépend du chargement de son automate */
		point(id) {
			const entry = pointIndex.get(id);
			if (!entry) return undefined;
			void state.pointsLoaded[entry.deviceId];
			return entry.point;
		},
		deviceOfPoint(id) {
			const entry = pointIndex.get(id);
			if (!entry) return undefined;
			void state.pointsLoaded[entry.deviceId];
			return store.device(entry.deviceId);
		},
		/** points chargés de l'automate (ou non) — sans lire `state.points` */
		pointsLoaded(deviceId) {
			return !!state.pointsLoaded[deviceId];
		},
		params() {
			return ctx;
		},
		/** nœud Spinal d'un automate / point (pour ouvrir les autres panneaux du Studio) */
		nodeOf(id) {
			return hub.getNode(id);
		},

		/* ------------------------------------------------------- ouverture */
		async open(params) {
			store.dispose();
			ctx = params || {};
			pointIndex = new Map();
			Object.assign(state, {
				error: "",
				scope: scopeOf(ctx.networkInfo),
				networks: [],
				devices: [],
				knownDevices: [],
				collapsed: savedCollapsed(),
				currentDevice: "",
				points: {},
				pointsLoaded: {},
				report: newReport(),
				unanswered: [],
				discoveryPrefill: null,
				pointCounts: {},
				pointsLoading: {},
				live: {},
				reads: {},
				batch: null,
				monitoring: {},
				supervision: {},
				communication: {},
				commandLog: [],
				events: [],
				timed: [],
				status: {},
				statusReads: {},
				health: { loading: false, data: null, error: "" },
				alarms: newAlarms(),
				drawer: null,
				profileFor: "",
			});
			await store.resetDiscovery();
			if (!ctx.organ) {
				state.error = "Ouvrez l'assistant depuis un organ BACnet ou un réseau BMS.";
				return;
			}
			state.loading = true;
			try {
				state.organ = await hub.readOrgan(ctx.organ);
				await store.loadInventory();
				store.resumeReads(); // lectures déposées avant l'ouverture (ou depuis un autre poste)
				await store.run(() => store.watchUnanswered());
				await store.run(() => store.watchCommands());
				await store.loadSavedReport();
				// ouvert depuis un sous-réseau : ses automates sont visibles, même s'il avait été replié
				if (state.scope) state.networks.forEach((n) => Vue.delete(state.collapsed, n.id));
			} catch (e) {
				console.error(e);
				state.error = e.message || String(e);
			} finally {
				state.opening++;
				state.loading = false;
			}
		},

		/** plie / déplie les automates d'un réseau (retenu d'une ouverture à l'autre) */
		toggleNetwork(id) {
			if (state.collapsed[id]) Vue.delete(state.collapsed, id);
			else Vue.set(state.collapsed, id, true);
			saveCollapsed(state.collapsed);
		},

		async loadInventory() {
			const networks = await hub.loadNetworks(ctx.organ, ctx.context);
			const devices = [];
			for (const n of networks) {
				const list = await hub.loadDevices(n);
				n.devices = list.length;
				devices.push(...list);
			}
			const order = new Map(networks.map((n, i) => [n.id, i]));
			devices.sort((a, b) => order.get(a.networkId) - order.get(b.networkId) || a.deviceId - b.deviceId);
			state.knownDevices = devices.map((d) => ({ id: d.id, deviceId: d.deviceId, name: d.name, address: d.address, networkName: d.networkName, signature: d.signature || "" }));
			state.networks = networksInScope(networks, state.scope);
			const shown = new Set(state.networks.map((n) => n.id));
			state.devices = devices.filter((d) => shown.has(d.networkId));
			if (state.currentDevice && !store.device(state.currentDevice)) state.currentDevice = "";
			if (!state.currentDevice && state.devices.length) state.currentDevice = state.devices[0].id;
			store.loadPointCounts(); // en arrière-plan : repère les automates non chargés
		},

		/** nombre d'objets de chaque automate dans le graphe (sans charger les points) */
		async loadPointCounts(deviceIds = state.devices.map((d) => d.id)) {
			for (let i = 0; i < deviceIds.length; i += 10) {
				await Promise.all(
					deviceIds.slice(i, i + 10).map(async (id) => {
						try {
							Vue.set(state.pointCounts, id, await hub.countPoints(id));
						} catch (e) {
							console.warn("[bacnet assistant] décompte des objets impossible", e);
						}
					}),
				);
			}
		},

		/** automate jamais lu : aucun objet dans le graphe (undefined tant que le décompte n'est pas fait) */
		isUnloaded(deviceId) {
			const count = state.pointCounts[deviceId];
			return count === undefined ? undefined : count === 0;
		},

		/* --------------------------------------------------------- points */
		async loadPoints(deviceId, { force = false } = {}) {
			if (!force && state.points[deviceId]) return state.points[deviceId];
			if (pointLoads[deviceId]) return pointLoads[deviceId];
			Vue.set(state.pointsLoading, deviceId, { done: 0, total: state.pointCounts[deviceId] || 0 });
			const load = (async () => {
				const points = await hub.loadPoints(deviceId, (done, total) => {
					if (state.pointsLoading[deviceId]) state.pointsLoading[deviceId] = { done, total };
				});
				points.sort((a, b) => (a.typeId - b.typeId) || (Number(a.instance) - Number(b.instance)));
				for (const [id, entry] of pointIndex) if (entry.deviceId === deviceId) pointIndex.delete(id);
				for (const point of points) pointIndex.set(point.id, { point, deviceId });
				Vue.set(state.points, deviceId, points);
				Vue.set(state.pointCounts, deviceId, points.length);
				Vue.set(state.pointsLoaded, deviceId, (state.pointsLoaded[deviceId] || 0) + 1);
				if (deviceId === state.currentDevice) store.watchDevice(deviceId);
				return points;
			})();
			pointLoads[deviceId] = load;
			try {
				return await load;
			} finally {
				delete pointLoads[deviceId];
				Vue.delete(state.pointsLoading, deviceId);
			}
		},

		/** ouvre l'historique du point dans le panneau « Endpoint Chart viewer » */
		openChart(pointId) {
			try {
				hub.openChartViewer(pointId);
			} catch (e) {
				console.error(e);
				this.notify(`Graphique impossible à ouvrir : ${e.message || e}`, true);
			}
		},

		/** historique enregistré dans le Hub (dernières `hours` heures) : [{ t, v }] */
		loadHistory(pointId, hours = 24) {
			return hub.loadHistory(pointId, hours);
		},

		/** charge les points de tous les automates (pour le rapport), sans suivi temps réel */
		async loadAllPoints(onProgress) {
			let done = 0;
			for (const d of state.devices) {
				if (!state.points[d.id]) await store.run(() => store.loadPoints(d.id));
				if (onProgress) onProgress(++done, state.devices.length);
			}
		},

		/** suit en temps réel les valeurs de l'automate affiché (et seulement lui) */
		watchDevice(deviceId) {
			unwatch.forEach((fn) => fn());
			unwatch = [];
			state.live = {};
			// clignotement des valeurs mises à jour : seulement quand elles sont peu nombreuses ; des centaines
			// d'animations simultanées obligent le navigateur à repeindre toute la table et ralentissent les clics
			let windowStart = 0;
			let updates = 0;
			for (const p of state.points[deviceId] || []) {
				unwatch.push(
					hub.watchPoint(p.id, (value) => {
						p.value = value;
						const live = state.live[p.id] || { t: 0, history: [] };
						const t = Date.now();
						if (t - windowStart > FLASH_WINDOW) {
							windowStart = t;
							updates = 0;
						}
						updates++;
						Vue.set(state.live, p.id, { t, flash: updates <= FLASH_MAX, history: live.history.concat([{ t, v: value }]).slice(-120) });
					}),
				);
			}
		},

		/** lecture des objets par l'organ ; les demandes sont traitées une à une */
		/* ------------------------------------------ analyse complète de commissioning */
		supportsLiveRead() {
			return (state.organ.features || []).includes(LIVE_FEATURE);
		},
		supportsWriteCheck() {
			return (state.organ.features || []).includes(WRITE_CHECK_FEATURE);
		},

		/**
		 * Tests sur les automates, un automate à la fois (la file de pilotage de l'organ est partagée avec les
		 * commandes des utilisateurs) : lecture en direct d'un échantillon, puis test d'écriture non intrusif.
		 * Renvoie { [id du nœud automate]: { live, pilot } }.
		 */
		async runDeviceTests(devices, options, onProgress = () => {}) {
			const current = session;
			const tests = {};
			const live = options.live && store.supportsLiveRead();
			const pilot = options.pilot && store.supportsWriteCheck();
			const steps = devices.length * ((live ? 1 : 0) + (pilot ? 1 : 0)) || 1;
			let done = 0;
			for (const d of devices) {
				if (current !== session) break;
				const points = state.points[d.id] || [];
				const entry = {};
				if (live) {
					onProgress(done / steps, `Lecture en direct · ${d.name || d.deviceId}`);
					const sample = pickLiveSample(points, options.livePerDevice);
					if (sample.length && d.address) {
						try {
							entry.live = summarizeLive(sample, await hub.liveRead(ctx.organ, d, sample));
						} catch (e) {
							entry.live = summarizeLive(sample, sample.map(() => ({ error: e.message || String(e) })));
						}
					}
					// état réel des points (alarme, défaut, forcé, hors service) : inutile sur un automate muet
					if (store.supportsPointStatus() && d.address && points.length && !(entry.live && entry.live.total && !entry.live.ok)) {
						const checked = points.filter((p) => p.typeId !== null).slice(0, options.statusPerDevice || LIVE_DEFAULTS.statusPerDevice);
						onProgress((done + 0.5) / steps, `État des points · ${d.name || d.deviceId}`);
						try {
							entry.status = summarizeStatus(checked, await store.readStatus(d, checked));
						} catch (e) {
							console.warn("[bacnet assistant] état des points non lu", e);
						}
					}
					done++;
				}
				if (pilot) {
					onProgress(done / steps, `Test d'écriture · ${d.name || d.deviceId}`);
					const sample = pickCommandSample(points, options.pilotPerDevice);
					// automate muet en lecture : inutile d'attendre les délais du test d'écriture
					const dead = entry.live && entry.live.total && !entry.live.ok;
					if (sample.length && d.address && !dead) {
						try {
							entry.pilot = summarizePilot(sample, await hub.writeCheck(ctx.organ, d, sample));
						} catch (e) {
							entry.pilot = summarizePilot(sample, sample.map(() => ({ status: "failed", reason: e.message || String(e), released: true })));
						}
					}
					done++;
				}
				tests[d.id] = entry;
			}
			onProgress(1, "");
			return tests;
		},

		/** garde le rapport dans l'organ (Hub) : il est relu à la prochaine ouverture, depuis n'importe quel poste */
		async saveReport(data) {
			const r = state.report;
			const saved = { version: 1, at: data.at, title: r.title, author: r.author, scope: r.scope, scopeKey: state.scope ? state.scope.id : "", tests: r.tests, data };
			await hub.saveCommissioningReport(ctx.organ, saved);
			r.saved = { at: data.at, author: r.author };
		},

		async loadSavedReport() {
			const saved = await hub.loadCommissioningReport(ctx.organ);
			if (!saved || !saved.data || state.report.data) return;
			// assistant ouvert depuis un sous-réseau : seulement un rapport fait sur ce sous-réseau
			if (state.scope && saved.scopeKey !== state.scope.id) return;
			if (!state.scope && saved.scopeKey) return;
			Object.assign(state.report, { title: saved.title || state.report.title, author: saved.author || "", scope: saved.scope || "", data: saved.data, tests: saved.tests || {}, analysed: true, saved: { at: saved.at, author: saved.author || "" } });
		},

		has(feature) {
			return (state.organ.features || []).includes(feature);
		},
		supportsPointStatus() {
			return store.has(POINT_STATUS_FEATURE);
		},
		supportsPointValues() {
			return store.has(POINT_VALUES_FEATURE);
		},
		supportsTimedWrite() {
			return store.has(TIMED_WRITE_FEATURE);
		},
		supportsEventLog() {
			return store.has(EVENT_LOG_FEATURE);
		},
		supportsCommandLog() {
			return store.has(COMMAND_LOG_FEATURE);
		},

		supportsDeadband() {
			return store.has("historyDeadband");
		},

		/* --------------------------------------------- état réel des points */
		/**
		 * Lit sur l'automate l'état de points (alarme, défaut, forcé localement, hors service) et les libellés
		 * manquants, par paquets. Renvoie un résultat par point, dans l'ordre.
		 */
		async readStatus(device, points, onProgress = () => {}) {
			const mine = session;
			const results = [];
			for (let i = 0; i < points.length; i += STATUS_CHUNK) {
				const chunk = points.slice(i, i + STATUS_CHUNK);
				const texts = chunk.some((p) => !p.labels && ["binary", "multistate"].includes(objectType(p.typeId).kind));
				const read = await hub.readPointStatus(ctx.organ, device, chunk, { texts });
				if (mine !== session) return results;
				const at = Date.now();
				const status = {};
				read.forEach((r, k) => {
					const point = chunk[k];
					status[point.id] = Object.freeze({ flags: r.flags, reliability: r.reliability, error: r.error || "", at });
					if (r.labels) {
						Vue.set(point, "labels", Object.freeze({ ...r.labels }));
						hub.saveStateLabels(point.id, r.labels);
					}
				});
				state.status = Object.assign({}, state.status, status); // un seul rendu par paquet
				results.push(...read);
				onProgress(results.length, points.length);
			}
			return results;
		},

		/** état de tous les points d'un automate (bouton de l'onglet Points) */
		async readDeviceStatus(deviceId) {
			const device = store.device(deviceId);
			const points = (state.points[deviceId] || []).filter((p) => p.typeId !== null);
			if (!device || !points.length || (state.statusReads[deviceId] || {}).running) return;
			Vue.set(state.statusReads, deviceId, { running: true, done: 0, total: points.length, at: 0, error: "" });
			const track = state.statusReads[deviceId];
			try {
				const results = await store.readStatus(device, points, (done) => (track.done = done));
				track.at = Date.now();
				const sum = summarizeStatus(points, results);
				if (!sum.read) throw new Error((results[0] && results[0].error) || "aucun état lisible sur cet automate");
				store.notify(sum.rows.length ? `${sum.rows.length} point(s) en anomalie sur ${sum.read}` : `Aucune anomalie sur ${sum.read} point(s)`);
			} catch (e) {
				track.error = e.message || String(e);
				store.notify(`État non lu : ${track.error}`, true);
			} finally {
				track.running = false;
			}
		},

		async readPointState(pointId) {
			const point = store.point(pointId);
			const device = store.deviceOfPoint(pointId);
			if (!point || !device) throw new Error("Point introuvable");
			await store.readStatus(device, [point]);
			return state.status[pointId];
		},

		anomalies(pointId) {
			return anomaliesOf(state.status[pointId]);
		},

		/* ----------------------------------------------------- alarmes actives */
		/** cherche les points d'alarme de tous les automates affichés et suit leur valeur dans le graphe */
		async loadAlarms() {
			if (state.alarms.busy) return;
			const mine = session;
			Object.assign(state.alarms, { busy: true, progress: 0, label: "Chargement des points…" });
			try {
				await store.loadAllPoints((done, total) => mine === session && (state.alarms.progress = (100 * done) / total));
				if (mine !== session) return;
				await store.loadMonitoring();
				if (mine !== session) return;
				store._stopAlarmWatch();
				const devices = {};
				for (const d of state.devices) {
					const points = (state.points[d.id] || []).filter(isAlarmPoint);
					alarmPoints.set(d.id, points);
					devices[d.id] = { total: points.length, at: 0, error: "", needed: 0, supervised: null, fastestMs: 0, coverageError: "", ...pickRead(state.alarms.devices[d.id]) };
					for (const p of points) {
						unwatchAlarms.push(
							hub.watchPoint(p.id, (value) => {
								if (mine !== session) return;
								const was = alarmIsOn(p);
								p.value = value;
								if (was === alarmIsOn(p)) return;
								// apparue pendant que l'assistant est ouvert : heure connue
								if (alarmIsOn(p)) alarmStarts.set(p.id, { since: Date.now(), exact: true, seenAt: Date.now() });
								store._refreshAlarmsSoon();
							}),
						);
					}
				}
				state.alarms.devices = devices;
				state.alarms.loaded = true;
				store._refreshAlarmRows();
				store._checkAlarmCoverage(state.alarms.devices);
			} catch (e) {
				console.error(e);
				if (mine === session) store.notify(`Alarmes non chargées : ${e.message || e}`, true);
			} finally {
				if (mine === session) state.alarms.busy = false;
			}
		},

		/** alarmes réellement lues par la supervision (profil de chaque automate) et dernière réponse des automates */
		async _checkAlarmCoverage(devices) {
			const mine = session;
			const ids = Object.keys(devices).filter((id) => devices[id].total);
			await store.loadCommunication(ids);
			// profils de plusieurs milliers de points : un à la fois
			for (const id of ids) {
				if (mine !== session || state.alarms.devices !== devices) return; // assistant fermé ou liste rechargée
				if (!(state.monitoring[id] || {}).monitored) continue;
				try {
					const supervised = await hub.loadSupervisedPoints(id, ALARM_TYPES);
					Object.assign(devices[id], alarmCoverage(alarmPoints.get(id) || [], supervised));
				} catch (e) {
					console.error(e);
					devices[id].coverageError = e.message || String(e);
				}
			}
		},

		/** relit la valeur et l'état des points d'alarme sur les automates, via l'organ (lecture seule) */
		async readAlarms() {
			if (state.alarms.busy || !state.alarms.loaded || !store.supportsPointValues()) return;
			const mine = session;
			Object.assign(state.alarms, { busy: true, progress: 0 });
			const devices = state.devices.filter((d) => (alarmPoints.get(d.id) || []).length);
			const total = devices.reduce((n, d) => n + alarmPoints.get(d.id).length, 0);
			let done = 0;
			let failed = 0;
			try {
				for (const d of devices) {
					const points = alarmPoints.get(d.id);
					state.alarms.label = `Lecture des alarmes · ${d.name || d.deviceId}`;
					const track = state.alarms.devices[d.id];
					const status = {};
					try {
						let read = 0;
						for (let i = 0; i < points.length; i += ALARM_CHUNK) {
							const chunk = points.slice(i, i + ALARM_CHUNK);
							const results = await hub.readPointStatus(ctx.organ, d, chunk, { values: true });
							if (mine !== session) return;
							results.forEach((r, k) => {
								const p = chunk[k];
								if (r.value !== undefined) {
									p.value = r.value;
									read++;
								}
								status[p.id] = Object.freeze({ flags: r.flags, reliability: r.reliability, error: r.error || "", at: Date.now() });
							});
							state.alarms.progress = (100 * (done + i + chunk.length)) / total;
						}
						if (!read) throw new Error("aucune valeur lisible");
						Object.assign(track, { at: Date.now(), error: "" });
					} catch (e) {
						if (mine !== session) return;
						failed++;
						track.error = e.message || String(e);
					}
					state.status = Object.assign({}, state.status, status);
					done += points.length;
					store._refreshAlarmRows();
				}
				const active = state.alarms.rows.filter((r) => !r.repeated).length;
				store.notify(`${active ? `${active} alarme(s) active(s)` : "Aucune alarme active"} sur ${devices.length - failed} automate(s) relu(s)${failed ? `, ${failed} en échec` : ""}`, failed > 0);
			} finally {
				if (mine === session) state.alarms.busy = false;
			}
		},

		/** une rafale de changements : un seul nouveau rendu */
		_refreshAlarmsSoon() {
			if (alarmTimer) return;
			alarmTimer = setTimeout(() => {
				alarmTimer = null;
				store._refreshAlarmRows();
			}, 300);
		},

		_refreshAlarmRows() {
			const rows = [];
			for (const d of state.devices) {
				const points = alarmPoints.get(d.id) || [];
				const shown = new Set(activeAlarms(points).map((p) => p.id));
				const known = new Set(points.map((p) => p.id));
				// autres points (sondes…) que l'automate signale lui-même en alarme, d'après le dernier état lu
				const others = (state.points[d.id] || []).filter((p) => !known.has(p.id) && ((state.status[p.id] || {}).flags || {}).inAlarm);
				for (const p of points.concat(others)) {
					const status = state.status[p.id];
					const flagged = !!(status && status.flags && (status.flags.inAlarm || status.flags.fault));
					if (!flagged && !alarmIsOn(p)) {
						alarmStarts.delete(p.id);
						continue;
					}
					let start = alarmStarts.get(p.id);
					if (!start) {
						start = { since: 0, exact: false, seenAt: Date.now(), search: known.has(p.id) }; // historique lisible pour un tout ou rien seulement
						alarmStarts.set(p.id, start);
					}
					// `repeated` : synthèse d'une alarme détaillée déjà affichée
					rows.push(Object.freeze({ pointId: p.id, deviceNode: d.id, device: `${d.name || "(sans nom)"} #${d.deviceId}`, name: p.name, object: objectLabel(p), summary: isSummaryAlarm(p), repeated: !flagged && !shown.has(p.id), flagged, since: start.since, exact: start.exact, seenAt: start.seenAt }));
				}
			}
			rows.sort((a, b) => (b.since || b.seenAt) - (a.since || a.seenAt) || a.device.localeCompare(b.device, "fr", { numeric: true }));
			state.alarms.rows = Object.freeze(rows);
			store._searchAlarmStarts();
		},

		/** début des alarmes déjà actives à l'ouverture, cherché dans l'historique du Hub */
		async _searchAlarmStarts() {
			const mine = session;
			const todo = Array.from(alarmStarts.entries()).filter(([, s]) => s.search).slice(0, ALARM_HISTORY_MAX);
			if (!todo.length) return;
			todo.forEach(([, s]) => (s.search = false));
			let found = false;
			for (let i = 0; i < todo.length; i += 10) {
				await Promise.all(
					todo.slice(i, i + 10).map(async ([id, start]) => {
						try {
							const since = alarmSince(store.point(id), await hub.loadHistory(id, ALARM_HISTORY_HOURS));
							if (!since) return;
							Object.assign(start, { since: since.t, exact: since.exact });
							found = true;
						} catch (e) {
							console.warn("[bacnet assistant] historique d'une alarme illisible", e);
						}
					}),
				);
				if (mine !== session) return;
			}
			if (found) store._refreshAlarmRows();
		},

		_stopAlarmWatch() {
			unwatchAlarms.forEach((fn) => fn());
			unwatchAlarms = [];
			alarmPoints = new Map();
			if (alarmTimer) clearTimeout(alarmTimer);
			alarmTimer = null;
		},

		/* ------------------------------------------- journal et santé de l'organ */
		async watchCommands() {
			if (unwatchCommands) unwatchCommands();
			const mine = session;
			unwatchCommands = await hub.watchCommands(ctx.organ, ({ log, timed, events }) => {
				if (mine !== session) return;
				const devices = state.knownDevices.length ? state.knownDevices : state.devices;
				const shown = new Set(state.devices.map((d) => Number(d.deviceId)));
				const inScope = (list) => Object.freeze(state.scope ? list.filter((e) => shown.has(Number(e.deviceId))) : list);
				state.commandLog = inScope(describeLog(log, devices));
				state.events = inScope(describeEvents(events, devices));
				state.timed = Object.freeze(timed);
			});
		},
		logOf(pointId) {
			return logOfPoint(state.commandLog, store.deviceOfPoint(pointId), store.point(pointId));
		},
		timedOf(pointId) {
			return timedOfPoint(state.timed, store.deviceOfPoint(pointId), store.point(pointId));
		},

		async loadHealth() {
			state.health.loading = true;
			state.health.error = "";
			try {
				state.health.data = await hub.readHealth(ctx.organ);
			} catch (e) {
				state.health.error = e.message || String(e);
			} finally {
				state.health.loading = false;
			}
		},

		/** l'organ traite-t-il les lectures en lot (parallèle, modes, battement de cœur) ? */
		supportsBatchRead() {
			return (state.organ.features || []).includes("objectReadQueue");
		},

		/**
		 * Lit les objets des automates. Organ récent : toutes les demandes sont déposées d'un coup et l'organ
		 * les traite en parallèle, même si le Studio est fermé ; `mode` (changed / missing / force) lui dit
		 * quels automates ignorer. Ancien organ : une demande après l'autre, toujours en relecture complète.
		 */
		readObjects(deviceIds, sensorTypes = SENSOR_TYPES, { mode = "force" } = {}) {
			const ids = deviceIds.filter((id) => store.device(id));
			if (!ids.length) return Promise.resolve();
			const batch = store.supportsBatchRead();
			state.batch = { ids: Array.from(new Set([...(store.batchActive() ? state.batch.ids : []), ...ids])), startedAt: Date.now(), mode: batch ? mode : "force" };
			for (const id of ids) Vue.set(state.reads, id, { running: false, queued: true, progress: -1, label: "en attente", ok: null, skipped: false, at: 0 });

			if (batch) return store._readBatch(ids, sensorTypes, mode);

			const current = session;
			const job = readQueue.then(async () => {
				for (const id of ids) {
					if (current !== session) return;
					const device = store.device(id);
					if (!device) continue;
					Vue.set(state.reads, id, { running: true, queued: false, progress: -1, label: "demande envoyée à l'organ", ok: null, skipped: false, at: 0 });
					let result;
					try {
						result = await hub.readDeviceObjects(ctx, device, sensorTypes, (progress, label) => Object.assign(state.reads[id], { progress, label }), "force", (late) => store._readDone(id, late, current));
					} catch (e) {
						console.error(e);
						result = { ok: false, reason: e.message || String(e) };
					}
					await store._readDone(id, result, current);
				}
			});
			readQueue = job.catch(() => undefined);
			return job;
		},

		async _readBatch(ids, sensorTypes, mode) {
			const current = session;
			const tracks = [];
			// dépôt par paquets de 10 pour ne pas saturer le Hub
			for (let i = 0; i < ids.length; i += 10) {
				const slice = ids.slice(i, i + 10);
				const models = await Promise.all(
					slice.map((id) =>
						hub.submitObjectRead(ctx, store.device(id), sensorTypes, mode).catch((e) => {
							console.error(e);
							return { error: e };
						}),
					),
				);
				slice.forEach((id, k) => {
					const model = models[k];
					if (model && model.error) tracks.push(store._readDone(id, { ok: false, reason: model.error.message || String(model.error) }, current));
					else tracks.push(store._track(id, model, current));
				});
			}
			await Promise.all(tracks);
			store._notifyBatchFailures(ids, current);
		},

		/** fin d'un lot : les échecs sont annoncés (le détail reste dans l'infobulle « échec » de chaque automate) */
		_notifyBatchFailures(ids, current) {
			if (current !== session || ids.length <= 1) return;
			const failed = ids.filter((id) => state.reads[id] && state.reads[id].ok === false);
			if (!failed.length) return;
			const names = failed.slice(0, 3).map((id) => {
				const d = store.device(id) || {};
				return `« ${d.name || "(sans nom)"} » : ${state.reads[id].label}`;
			});
			store.notify(`${failed.length} lecture(s) sur ${ids.length} en échec — ${names.join(" ; ")}${failed.length > 3 ? " ; …" : ""}`, true);
		},

		_track(id, model, current) {
			if (current === session) Vue.set(state.reads, id, { running: false, queued: true, progress: -1, label: "demande envoyée à l'organ", ok: null, skipped: false, at: 0 });
			const onLate = (result) => {
				if (current !== session) return;
				const device = store.device(id);
				if (result.ok && device) store.notify(`« ${device.name || "(sans nom)"} » (#${device.deviceId}) : l'organ a finalement terminé la lecture`);
				store._readDone(id, result, current);
			};
			return hub
				.trackObjectRead(
					model,
					(progress, label, waiting) => {
						if (current !== session || !state.reads[id]) return;
						Object.assign(state.reads[id], { progress, label, running: !waiting, queued: !!waiting });
					},
					onLate,
				)
				.then((result) => store._readDone(id, result, current));
		},

		async _readDone(id, result, current) {
			if (current !== session) return;
			const { ok = false, skipped = false, reason = "" } = result || {};
			const device = store.device(id);
			Vue.set(state.reads, id, { running: false, queued: false, progress: 100, label: ok ? (skipped ? reason : "objets lus") : reason || "échec de lecture", ok, skipped, at: Date.now() });
			if (ok && device) {
				device.missingPoints = hub.readMissingPoints(id);
				const missing = !skipped && parseMissing(device.missingPoints);
				if (missing) store.notify(`« ${device.name || "(sans nom)"} » (#${device.deviceId}) : ${missingTitle(missing)}, voir la liste au-dessus des points`, true);
			}
			if (ok && !skipped) await store.run(() => store.loadPoints(id, { force: true }));
			if (ok && state.supervision[id]) store.loadPointSupervision(id); // l'organ a pu créer ou mettre à jour le profil
			else if (ok && skipped && !state.points[id] && id === state.currentDevice) await store.run(() => store.loadPoints(id));
			else if (!ok && device && (!state.batch || state.batch.ids.length <= 1)) store.notify(`Lecture impossible sur « ${device.name || "(sans nom)"} » (#${device.deviceId})${reason ? " : " + reason : ""}`, true);
		},

		/** Reprend le suivi des lectures encore en cours dans l'organ. */
		async resumeReads() {
			const current = session;
			try {
				const pending = await hub.listPendingReads(ctx.organ);
				const known = pending.filter((p) => store.device(p.deviceId) && !(state.reads[p.deviceId] && (state.reads[p.deviceId].running || state.reads[p.deviceId].queued)));
				if (!known.length || current !== session) return;
				state.batch = { ids: known.map((p) => p.deviceId), startedAt: Date.now(), mode: "", resumed: true };
				known.forEach((p) => store._track(p.deviceId, p.model, current));
			} catch (e) {
				console.warn("[bacnet assistant] reprise des lectures impossible", e);
			}
		},

		batchActive() {
			return !!state.batch && state.batch.ids.some((id) => state.reads[id] && (state.reads[id].running || state.reads[id].queued));
		},

		/** synthèse du lot courant (ou du dernier lot) */
		batchSummary() {
			if (!state.batch) return null;
			const sum = { total: state.batch.ids.length, running: 0, queued: 0, ok: 0, skipped: 0, failed: 0, failedIds: [] };
			for (const id of state.batch.ids) {
				const r = state.reads[id];
				if (!r) continue;
				if (r.running) sum.running++;
				else if (r.queued) sum.queued++;
				else if (r.ok && r.skipped) sum.skipped++;
				else if (r.ok) sum.ok++;
				else if (r.ok === false) {
					sum.failed++;
					sum.failedIds.push(id);
				}
			}
			sum.done = sum.ok + sum.skipped + sum.failed;
			return sum;
		},

		/* --------------------------------------------------------- pilotage */
		/** `durationS` : commande temporaire, relâchée par l'organ au bout de cette durée */
		async write(pointId, value, priority, durationS = 0) {
			const point = store.point(pointId);
			const device = store.deviceOfPoint(pointId);
			if (!point || !device) throw new Error("Point introuvable");
			const entry = { t: Date.now(), pointId, device: device.name, deviceId: device.deviceId, point: point.name, object: `${objectType(point.typeId).short}${point.instance}`, value, priority, until: durationS ? Date.now() + durationS * 1000 : 0, result: "pending", error: "" };
			state.writes.unshift(entry);
			const live = state.writes[0]; // version réactive
			try {
				if (durationS) {
					live.until = (await hub.timedWrite(ctx.organ, device, point, value, priority, durationS)).releaseAt;
					live.result = "success";
				} else live.result = await hub.writePoint(ctx.organ, device, point, value, priority);
			} catch (e) {
				live.result = "error";
				live.error = explainPropertyError(e.message);
			}
			return live;
		},

		/** tableau de priorités de pilotage d'un point commandable (lecture via l'organ) */
		async readPriorityArray(pointId) {
			const point = store.point(pointId);
			const device = store.deviceOfPoint(pointId);
			if (!point || !device) throw new Error("Point introuvable");
			return hub.readPriorityArray(ctx.organ, device, point);
		},

		/** relâche une priorité ; journalisé comme une commande ; renvoie le tableau relu */
		async releasePriority(pointId, priority) {
			const point = store.point(pointId);
			const device = store.deviceOfPoint(pointId);
			if (!point || !device) throw new Error("Point introuvable");
			const entry = { t: Date.now(), pointId, device: device.name, deviceId: device.deviceId, point: point.name, object: `${objectType(point.typeId).short}${point.instance}`, value: "relâchée", priority, result: "pending", error: "" };
			state.writes.unshift(entry);
			const live = state.writes[0];
			try {
				const data = await hub.releasePriority(ctx.organ, device, point, priority);
				live.result = "success";
				return data;
			} catch (e) {
				live.result = "error";
				live.error = e.message;
				throw e;
			}
		},

		/* ------------------------------------------------------ supervision */
		/**
		 * État de supervision des automates, par lots de 20 : les résultats d'un lot sont appliqués en une fois
		 * (un seul rendu par lot au lieu d'un par automate, qui figeait la page sur un gros site).
		 */
		async loadMonitoring(deviceIds = state.devices.map((d) => d.id)) {
			const read = async (id) => {
				try {
					return [id, Object.assign({ busy: false, error: "" }, await hub.readMonitoring(id))];
				} catch (e) {
					return [id, { profile: "", monitored: false, timeSeries: "none", busy: false, error: e.message }];
				}
			};
			for (let i = 0; i < deviceIds.length; i += 20) {
				const batch = await Promise.all(deviceIds.slice(i, i + 20).map(read));
				state.monitoring = Object.assign({}, state.monitoring, Object.fromEntries(batch));
			}
		},

		/** indicateurs de communication, par lots de 10 appliqués en une fois (comme loadMonitoring) */
		async loadCommunication(deviceIds = state.devices.map((d) => d.id)) {
			const read = async (id) => {
				try {
					return [id, await hub.loadCommunication(id)];
				} catch (e) {
					return [id, {}];
				}
			};
			for (let i = 0; i < deviceIds.length; i += 10) {
				const batch = await Promise.all(deviceIds.slice(i, i + 10).map(read));
				state.communication = Object.assign({}, state.communication, Object.fromEntries(batch));
			}
		},

		/* ------------------------------------------------- profil automatique */
		/** profil actuellement lié et noms de profils existants (pour le dialogue de génération) */
		async profileInfo(deviceId) {
			const [linked, names] = await Promise.all([hub.linkedProfileInfo(deviceId), hub.listProfileNames().catch(() => [])]);
			return { current: linked.name, auto: linked.auto, intervals: linked.intervals, names };
		},

		/**
		 * Génère un profil à partir des objets lus de l'automate, le lie à l'automate (option)
		 * et démarre la supervision (option). Renvoie { name, total, supervised }.
		 */
		async generateProfile(deviceId, { name, intervals, link = true, startMonitoring = false, onProgress } = {}) {
			const device = store.device(deviceId);
			if (!device) throw new Error("Automate introuvable");
			if (!state.points[deviceId]) await store.loadPoints(deviceId);
			const plan = buildProfilePlan(state.points[deviceId] || [], { intervals });
			if (!plan.total) throw new Error("Aucun objet BACnet exploitable : lisez d'abord les objets de l'automate");
			await hub.generateProfile(ctx, device, plan, { name, link, intervals, onProgress });
			if (link) await store.loadPointSupervision(deviceId);
			if (link) {
				await store.loadMonitoring([deviceId]);
				if (startMonitoring) await store.monitorAction("start", [deviceId]);
			}
			store.notify(`Profil « ${name} » créé : ${plan.total} objets, dont ${plan.supervised} supervisés${link ? ", lié à « " + (device.name || device.deviceId) + " »" : ""}`);
			return { name, total: plan.total, supervised: plan.supervised };
		},

		/** profils existants : [{ id, name, auto, intervals, shared, owner }] */
		listProfiles() {
			return hub.listProfiles();
		},

		/** supervision d'un profil pour l'éditeur (profil lié, ou `profileId`) : { profile, points } */
		readProfileSupervision(deviceId, profileId) {
			return hub.loadPointSupervision(deviceId, profileId);
		},

		/**
		 * Éditeur de profil : enregistre les fréquences choisies point par point et lie le profil à l'automate
		 * s'il ne l'est pas déjà.
		 * - profileId : profil existant (modifié ; objets manquants ajoutés) ;
		 * - sinon : nouveau profil `name`, créé à partir des points de l'automate.
		 * `settings` : { `${typeId}_${instance}`: "family" | "COV" | 0 | ms } ; `intervals` : intervalles par famille.
		 */
		/** automates de tout l'organ ayant exactement les mêmes objets (signature posée par l'organ), sauf lui-même */
		identicalDevices(deviceId) {
			const self = state.knownDevices.find((d) => d.id === deviceId);
			if (!self || !self.signature) return [];
			return state.knownDevices.filter((d) => d.id !== deviceId && d.signature === self.signature);
		},

		signatureOf(deviceId) {
			const self = state.knownDevices.find((d) => d.id === deviceId);
			return self ? self.signature : "";
		},

		/**
		 * Lie le profil aux automates (profil partagé) ; `start` : démarre ensuite la supervision de ceux affichés.
		 * Renvoie le nombre d'automates nouvellement liés.
		 */
		async shareProfile(profileId, deviceIds, { start = false, timeSeries } = {}) {
			const linked = await hub.linkProfileToDevices(ctx, profileId, deviceIds);
			const shown = deviceIds.filter((id) => store.device(id));
			if (shown.length) {
				await store.loadMonitoring(shown);
				shown.forEach((id) => state.supervision[id] && store.loadPointSupervision(id));
				if (start) await store.monitorAction("start", shown.filter((id) => state.monitoring[id] && !state.monitoring[id].monitored), timeSeries);
			}
			store.notify(`Profil lié à ${linked} automate(s)${start && shown.length ? ", supervision démarrée" : ""}`);
			return linked;
		},

		setProfileTemplate(profileId, enabled, signature) {
			hub.setProfileTemplate(profileId, enabled, signature);
			store.notify(enabled ? "Profil modèle : l'organ le liera aux automates identiques qu'il lira" : "Ce profil n'est plus le modèle des automates identiques");
		},

		readSupervisionRules() {
			return hub.readSupervisionRules();
		},

		async saveSupervisionRules(rules) {
			const saved = await hub.saveSupervisionRules(rules);
			store.notify(saved.length ? `${saved.length} règle(s) de supervision enregistrée(s) : l'organ les applique aux nouveaux points` : "Règles de supervision supprimées");
			return saved;
		},

		async saveProfile(deviceId, { profileId, name, settings, intervals, startMonitoring = false, timeSeries, onProgress } = {}) {
			const device = store.device(deviceId);
			if (!device) throw new Error("Automate introuvable");
			if (!state.points[deviceId]) await store.loadPoints(deviceId);
			const points = state.points[deviceId] || [];
			const plan = buildProfilePlan(points, { intervals, overrides: settings });
			if (!plan.total) throw new Error("Aucun objet BACnet exploitable : lisez d'abord les objets de l'automate");
			const entries = [];
			for (const g of plan.groups) for (const item of g.items) entries.push({ typeId: item.typeId, instance: item.instance, name: item.name, value: settings[`${item.typeId}_${item.instance}`] });
			const result = await hub.saveProfile(ctx, device, { profileId, name, plan, entries, intervals, onProgress });
			await store.loadPointSupervision(deviceId);
			await store.loadMonitoring([deviceId]);
			if (startMonitoring) await store.monitorAction("start", [deviceId], timeSeries);
			const label = device.name || device.deviceId;
			const what = result.created ? `Profil « ${name} » créé` : `Profil mis à jour (${result.changed} point(s) modifié(s)${result.added ? `, ${result.added} ajouté(s)` : ""})`;
			store.notify(`${what}${result.linked ? ` et lié à « ${label} »` : ""} : ${plan.supervised} point(s) supervisé(s) sur ${plan.total}`);
			return Object.assign(result, { supervised: plan.supervised, total: plan.total });
		},

		/* ------------------------------------------- supervision point par point */
		pointKey(point) {
			return `${point.typeId}_${point.instance}`;
		},

		async loadPointSupervision(deviceId) {
			const previous = state.supervision[deviceId];
			Vue.set(state.supervision, deviceId, Object.assign({ profile: null, points: {} }, previous, { loading: true, error: "" }));
			try {
				const data = await hub.loadPointSupervision(deviceId);
				Vue.set(state.supervision, deviceId, Object.assign({ loading: false, error: "" }, data));
			} catch (e) {
				console.error(e);
				Vue.set(state.supervision, deviceId, { loading: false, error: e.message || String(e), profile: null, points: {} });
			}
			return state.supervision[deviceId];
		},

		/**
		 * Règle la fréquence de supervision de points (ids de points) : "family", "COV", 0 (non supervisé) ou ms.
		 * L'organ relance la supervision de l'automate avec le profil modifié.
		 */
		async setPointSupervision(deviceId, pointIds, value) {
			const keys = pointIds.map((id) => store.point(id)).filter(Boolean).map((p) => store.pointKey(p));
			const sup = state.supervision[deviceId];
			const previous = {};
			// affichage immédiat ; l'écriture dans le profil suit
			if (sup && sup.profile) {
				const intervals = sup.profile.intervals || {};
				for (const key of keys) {
					const current = sup.points[key];
					if (!current) continue;
					previous[key] = current;
					const def = PROFILE_OBJECT_TYPES[key.split("_")[0]];
					const family = value === "family";
					Vue.set(sup.points, key, {
						interval: intervalKey(family ? def && intervals[def.category] : value),
						override: sup.profile.auto ? (family ? "" : intervalKey(value)) : current.override,
						absent: current.absent,
					});
				}
			}
			let result;
			try {
				result = await hub.setPointSupervision(deviceId, keys, value);
			} catch (e) {
				if (sup) for (const [key, entry] of Object.entries(previous)) Vue.set(sup.points, key, entry);
				throw e;
			}
			// état réel renvoyé par l'écriture (pas de relecture complète du profil)
			if (result.points && state.supervision[deviceId]) for (const [key, entry] of Object.entries(result.points)) Vue.set(state.supervision[deviceId].points, key, entry);
			else await store.loadPointSupervision(deviceId);
			if (pointIds.length > 1 || result.missing) {
				store.notify(`${result.changed} point(s) modifié(s)${result.missing ? `, ${result.missing} absent(s) du profil` : ""}`, !!result.missing && !result.changed);
			}
			return result;
		},

		/** change les intervalles du profil automatique de l'automate ; renvoie { moved, total } */
		async updateProfileIntervals(deviceId, intervals, onProgress) {
			const device = store.device(deviceId);
			const result = await hub.updateProfileIntervals(deviceId, intervals, onProgress);
			await store.loadPointSupervision(deviceId);
			store.notify(`Profil de « ${(device && device.name) || deviceId} » mis à jour : ${result.moved} objet(s) changé(s) d'intervalle`);
			return result;
		},

		/**
		 * `option` : historique pour start / restart / timeSeries, { kind, enabled } pour « indicator »
		 * (indicateurs de communication BACnet ou de ping, réglés automate par automate).
		 */
		async monitorAction(action, deviceIds, option) {
			const timeSeries = action === "indicator" || action === "deadband" ? undefined : option;
			let failed = 0;
			let lastError = "";
			for (const id of deviceIds) {
				const device = store.device(id);
				const m = state.monitoring[id];
				if (!device || !m) continue;
				m.busy = true;
				try {
					let next;
					if (action === "start") next = await hub.startMonitoring(ctx, device, timeSeries || m.timeSeries);
					else if (action === "stop") next = hub.stopMonitoring(device);
					else if (action === "restart") {
						hub.stopMonitoring(device);
						await new Promise((r) => setTimeout(r, 1500)); // laisse l'organ arrêter le listener
						next = await hub.startMonitoring(ctx, device, timeSeries || m.timeSeries);
					} else if (action === "timeSeries") next = hub.setTimeSeries(device, timeSeries);
					else if (action === "indicator") next = hub.setIndicator(device, option.kind, option.enabled);
					else if (action === "deadband") next = hub.setDeadband(device, option);
					Object.assign(m, next);
				} catch (e) {
					failed++;
					lastError = e.message;
					if (deviceIds.length === 1) store.notify(e.message, true);
				} finally {
					m.busy = false;
				}
			}
			if (failed && deviceIds.length > 1) {
				const why = action === "indicator" || action === "deadband" ? "supervision jamais démarrée" : "profil de supervision manquant";
				store.notify(`${failed} automate(s) ignoré(s) : ${why}`, true);
			}
			if (action === "indicator" && failed < deviceIds.length) {
				const label = option.kind === "ping" ? "Ping réseau" : "Communication BACnet";
				const n = deviceIds.length - failed;
				store.notify(`Indicateurs « ${label} » ${option.enabled ? "activés" : "désactivés"} sur ${n} automate(s) : l'organ applique le changement sans redémarrer`);
			}
			if (action === "deadband" && failed < deviceIds.length) {
				store.notify(`Seuil de variation ${option ? `« ${option.replace(".", ",").replace("%", " %")} » appliqué` : "supprimé"} sur ${deviceIds.length - failed} automate(s) (historique « Sur changement »)`);
			}
			return lastError;
		},

		/* ------------------------------------------------------- découverte */
		async discover(network) {
			await store.resetDiscovery();
			Object.assign(state.discovery, { state: DISCOVER.discovering, devices: [], message: "Recherche des automates par l'organ…", startedAt: Date.now(), network: network.name });
			const token = {};
			discoveryToken = token;
			let current = null;
			current = await hub.startDiscovery(ctx, network, async (s) => {
				if (discoveryToken !== token) return; // résultat d'une découverte précédente
				state.discovery.state = s;
				if (s === DISCOVER.discovered && current) {
					const list = await current.getDevices();
					state.discovery.devices = (list || []).map((d, i) => Object.assign({ _key: `${d.address}|${d.deviceId}|${i}` }, d));
					const secs = ((Date.now() - state.discovery.startedAt) / 1000).toFixed(1);
					state.discovery.message = `${state.discovery.devices.length} automate(s) trouvé(s) en ${secs} s`;
				} else if (s === DISCOVER.timeout) state.discovery.message = "Aucun automate n'a répondu.";
				else if (s === DISCOVER.error) state.discovery.message = "L'organ a signalé une erreur.";
				else if (s === DISCOVER.creating) state.discovery.message = "Création des automates dans le graphe…";
				else if (s === DISCOVER.created) {
					state.discovery.message = "Automates créés dans Spinal.";
					await store.run(() => store.loadInventory());
				}
			});
			discovery = current;
		},

		async createDevices(devices) {
			if (!discovery) throw new Error("Aucune découverte en cours");
			await discovery.create(devices.map(({ _key, ...d }) => d));
		},

		cancelDiscovery() {
			if (discovery) discovery.cancel();
			state.discovery.state = DISCOVER.cancelled;
			state.discovery.message = "Découverte annulée.";
		},

		async resetDiscovery() {
			const previous = discovery;
			discovery = null;
			discoveryToken = null;
			if (previous) await previous.dispose();
			Object.assign(state.discovery, { state: DISCOVER.initial, devices: [], message: "", startedAt: 0 });
		},

		async restartOrgan() {
			await hub.restartOrgan(state.organ.id);
			store.notify("Redémarrage demandé à l'organ");
		},

		/* --------------------------------------- IP de découverte sans réponse */
		/** liste suivie en direct ; prévient quand une IP répond (et à l'ouverture, s'il y en a à créer) */
		async watchUnanswered() {
			if (unwatchUnanswered) unwatchUnanswered();
			let first = true;
			const mine = session;
			unwatchUnanswered = await hub.watchUnanswered(ctx.organ, (list) => {
				if (mine !== session) return;
				allUnanswered = list;
				const scoped = state.scope ? list.filter((e) => !e.network || e.network === state.scope.name) : list;
				const fresh = first ? [] : newlyAnswered(state.unanswered, scoped);
				state.unanswered = scoped;
				const toCreate = describeUnanswered(scoped, state.knownDevices.length ? state.knownDevices : state.devices).filter((e) => e.status === "answered");
				if (fresh.length) store.notify(`${fresh.map((e) => `${e.address}${e.answered.name ? ` (« ${e.answered.name} »)` : ""}`).join(", ")} répond maintenant : à créer par une découverte`);
				else if (first && toCreate.length) store.notify(`${toCreate.length} IP de découverte répondent maintenant : voir l'onglet « IP surveillées »`);
				first = false;
			});
		},

		/** IP suivies, avec statut : muette / a répondu / déjà dans Spinal */
		unansweredList() {
			return describeUnanswered(state.unanswered, state.knownDevices.length ? state.knownDevices : state.devices);
		},

		/** l'onglet Découverte reprend ces IP (qui répondent maintenant) en mode unicast */
		prepareDiscovery(entries) {
			state.discoveryPrefill = { entries: entries.map((e) => ({ ...e })), at: Date.now() };
		},

		/** surveiller (ou non) des IP sans réponse : l'organ ne resonde que celles-là */
		async setUnansweredWatch(addresses, on) {
			await hub.saveUnanswered(ctx.organ, withWatch(allUnanswered, addresses, on));
			if (on) store.notify(`${addresses.length} IP surveillée(s) : l'organ les sonde maintenant, puis toutes les 5 min`);
		},

		async forgetUnanswered(addresses) {
			await hub.saveUnanswered(ctx.organ, withoutAddresses(allUnanswered, addresses));
		},

		dispose() {
			if (unwatchUnanswered) unwatchUnanswered();
			unwatchUnanswered = null;
			if (unwatchCommands) unwatchCommands();
			unwatchCommands = null;
			store._stopAlarmWatch();
			alarmStarts = new Map();
			session++;
			unwatch.forEach((fn) => fn());
			unwatch = [];
			if (discovery) discovery.dispose();
			discovery = null;
		},
	};

	return store;
}

export { DISCOVER };
