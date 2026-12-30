/*
 * Accès au Hub pour l'assistant d'intégration BACnet.
 *
 * Aucune connexion directe au réseau BACnet ni service HTTP annexe : tout passe par les
 * modèles du Hub traités par l'organ (spinal-organ-bacnet) :
 *   - SpinalDiscoverModel   : découverte broadcast / unicast et création des automates
 *   - SpinalBacnetValueModel : lecture des objets d'un automate (création des endpoints)
 *   - SpinalListenerModel    : supervision (profil, intervalle, séries temporelles)
 *   - SpinalPilotModel       : écriture d'une valeur (avec priorité)
 *
 * Ce module est la seule frontière avec le graphe : le store ne manipule que des objets simples.
 * Le banc de prévisualisation (tools/panel-preview) le remplace par un mock.
 */
import { SpinalGraphService } from "spinal-env-viewer-graph-service";
import { SpinalDiscoverModel, SpinalBacnetValueModel, SpinalPilotModel, BACNET_VALUES_STATE } from "spinal-model-bacnet";
import { SpinalBmsDevice, SpinalBmsNetwork, SpinalBmsEndpoint, SpinalBmsEndpointGroup } from "spinal-model-bmsnetwork";
import { STATES as DISCOVER_STATES } from "spinal-connector-service";
import utilities from "../../../js/utilities";
import { writeProfile, linkProfile, linkedProfile, autoIntervalsOf, updateProfileIntervals as writeIntervals, readPointSupervision, readSupervisedPoints, setPointSupervision as writePointSupervision, savePointSettings, listProfiles as listProfileNodes } from "./profileWriter";
import { categoryOfItemType } from "./profilePlan";
import { findProfileContext, getProfileContext, setInfo } from "./profileWriter";
import { parseRules, serializeRules, RULES_INFO_KEY } from "./supervisionRules";
import { commFieldOf } from "./format";
import { UNANSWERED_ATTR, parseUnanswered } from "./unanswered";
import { COMMAND_LOG_ATTR, TIMED_RELEASES_ATTR, parseList } from "./commandLog";
import { EVENT_LOG_ATTR } from "./eventLog";
import { STATE_LABELS_ATTR, parseLabels } from "./pointStatus";
import { createReadWatch, READ_WATCH, STALL_REASONS } from "./readWatch";
import { isListenerMonitored } from "../../../js/monitoringActionState";
import { getTimeSeriesMode, setListenerTimeSeries } from "../../../js/timeSeriesModes";
import { SpinalServiceTimeseries } from "spinal-model-timeseries";
import { spinalPanelManagerService } from "spinal-env-viewer-panel-manager-service";

export { DISCOVER_STATES };

const CONTROL_POINTS_RELATION = "hasControlPoints";
const NETWORK_TYPE = "GTBNetwork"; // cf. js/constants.js (non importé : il charge bacstack)
const PILOT_TIMEOUT_MS = 30000;

/* Les SpinalNode ne doivent jamais entrer dans l'état réactif de Vue (graphes cycliques, très lourds) :
   on les garde ici, indexés par id de nœud. */
const nodes = new Map();
const elements = new Map(); // endpoint id -> SpinalBmsEndpoint

function keep(node) {
	if (!node) return node;
	const id = node.getId().get();
	nodes.set(id, node);
	SpinalGraphService._addNode(node);
	return id;
}

export function getNode(id) {
	return nodes.get(id) || SpinalGraphService.getRealNode(id);
}

const val = (m) => (m && typeof m.get === "function" ? m.get() : m);

function inContext(node, context) {
	try {
		if (!context) return true;
		if (typeof node.belongsToContext === "function") return node.belongsToContext(context);
		const ids = node.contextIds;
		const contextId = context.getId().get();
		if (!ids) return true;
		return typeof ids.has === "function" ? ids.has(contextId) : !!ids[contextId];
	} catch (e) {
		return true;
	}
}

/* ------------------------------------------------------------------ organ */

export async function readOrgan(organ) {
	const info = { id: "", name: "", type: "", attributes: [], canRestart: false, features: [] };
	if (!organ) return info;
	info.id = organ.getId().get();
	info.name = organ.getName().get();
	info.type = organ.getType().get();
	keep(organ);
	try {
		const model = await organ.getElement(true);
		if (model) {
			info.canRestart = !!model.restart;
			info.features = organFeatures(model);
			for (const key of model._attribute_names || []) {
				const v = val(model[key]);
				if ([UNANSWERED_ATTR, REPORT_ATTR, COMMAND_LOG_ATTR, TIMED_RELEASES_ATTR, EVENT_LOG_ATTR].includes(key)) continue; // JSON affichés par l'assistant
				if (v === null || ["string", "number", "boolean"].includes(typeof v)) info.attributes.push({ key, value: v });
			}
		}
	} catch (e) {
		/* modèle de l'organ non chargé : on garde le nom et le type */
	}
	return info;
}

export async function restartOrgan(organId) {
	const model = await getNode(organId).getElement(true);
	if (!model || !model.restart) throw new Error("Cet organ ne propose pas de redémarrage à distance");
	model.restart.set(true);
}

/* ------------------------------------------------- IP de découverte sans réponse */

/**
 * Suit la liste des IP de découverte unicast sans réponse que l'organ resonde (attribut JSON de son modèle).
 * `onChange(list)` est appelé tout de suite puis à chaque modification ; renvoie la fonction d'arrêt.
 */
export async function watchUnanswered(organ, onChange) {
	const model = organ ? await organ.getElement(true) : null;
	if (!model) {
		onChange([]);
		return () => {};
	}
	let attr = null;
	let attrProcess = null;
	const read = () => onChange(parseUnanswered(model[UNANSWERED_ATTR] ? model[UNANSWERED_ATTR].get() : "[]"));
	const attach = () => {
		if (attr || !model[UNANSWERED_ATTR]) return;
		attr = model[UNANSWERED_ATTR];
		attrProcess = attr.bind(read, false);
	};
	// l'attribut est ajouté par l'organ à la première découverte : on surveille aussi le modèle
	const modelProcess = model.bind(() => {
		attach();
		read();
	}, false);
	attach();
	read();
	return () => {
		model.unbind(modelProcess);
		if (attr && attrProcess !== null) attr.unbind(attrProcess);
	};
}

/**
 * Suit les journaux (commandes, événements) et les commandes temporaires tenus par l'organ : `onChange({ log, timed, events })`
 * tout de suite puis à chaque modification ; renvoie la fonction d'arrêt.
 */
export async function watchCommands(organ, onChange) {
	const model = organ ? await organ.getElement(true) : null;
	if (!model) return () => {};
	const names = [COMMAND_LOG_ATTR, TIMED_RELEASES_ATTR, EVENT_LOG_ATTR];
	let last = null;
	const read = () => {
		const json = names.map((n) => (model[n] ? model[n].get() : "[]"));
		if (last && json.every((v, i) => v === last[i])) return; // autre attribut du modèle modifié
		last = json;
		onChange({ log: parseList(json[0]), timed: parseList(json[1]), events: parseList(json[2]) });
	};
	const process = model.bind(read, false); // aussi appelé quand un attribut du modèle change ou est ajouté
	read();
	return () => model.unbind(process);
}

/** nom de l'utilisateur connecté au Studio (pour le journal des commandes) ; "" si inconnu. Rien d'autre n'est lu. */
export function currentUser() {
	try {
		const { username } = window.spinal.spinalSystem.getUser() || {};
		return typeof username === "string" ? username : "";
	} catch (e) {
		return "";
	}
}
/** informations d'affichage du journal, jointes à une commande */
const commandMeta = (device, point) => ({ user: currentUser() || "Studio (utilisateur inconnu)", deviceName: device.name || "", pointName: point.name || "" });

/** réécrit la liste (pour « oublier » des IP) ; l'organ relit la liste avant chaque écriture */
export async function saveUnanswered(organ, list) {
	const model = await organ.getElement(true);
	const json = JSON.stringify(list);
	if (model[UNANSWERED_ATTR]) model[UNANSWERED_ATTR].set(json);
	else model.add_attr({ [UNANSWERED_ATTR]: json });
}

/* ------------------------------------------------------- réseaux / automates */

export async function loadNetworks(organ, context) {
	const children = await organ.getChildren([SpinalBmsNetwork.relationName]);
	return children
		.filter((n) => n && inContext(n, context))
		.map((n) => ({ id: keep(n), name: n.getName().get() }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadDevices(network) {
	const node = getNode(network.id);
	const children = await node.getChildren([SpinalBmsDevice.relationName]);
	return children.filter(Boolean).map((d) => {
		const info = d.info.get();
		return {
			id: keep(d),
			networkId: network.id,
			networkName: network.name,
			name: info.name || "",
			deviceId: info.deviceId !== undefined ? Number(info.deviceId) : Number(info.idNetwork),
			address: info.address || "",
			sadr: info.SADR && typeof info.SADR === "object" ? info.SADR : null,
			vendorId: info.vendorId,
			description: info.description || "",
			missingPoints: info.missingPoints || "", // objets que l'organ n'a pas pu créer (JSON)
			signature: info.objectSignature || "", // signature des objets, posée par l'organ : automates identiques
		};
	});
}

/** objets non créés à la dernière lecture (l'organ met à jour le nœud avant de terminer la demande) */
export function readMissingPoints(deviceNodeId) {
	const node = getNode(deviceNodeId);
	return (node && node.info.missingPoints && node.info.missingPoints.get()) || "";
}

/* ------------------------------------------------------------- endpoints */

function pointFrom(endpoint, element, group) {
	const info = endpoint.info.get();
	const id = keep(endpoint);
	if (element) elements.set(id, element);
	return {
		id,
		group: group ? group.getName().get() : "",
		name: info.name || "",
		instance: info.idNetwork !== undefined ? info.idNetwork : info.id,
		typeId: info.typeId !== undefined && info.typeId !== "" ? Number(info.typeId) : null,
		unit: val(element && element.unit) || info.unit || "",
		value: element ? val(element.currentValue) : info.currentValue,
		description: info.description || "",
		min: info.min_pres_value,
		max: info.max_pres_value,
		labels: parseLabels(info[STATE_LABELS_ATTR]), // libellés des états, lus par l'organ
	};
}

/** Endpoints BACnet d'un automate (groupes d'objets), hors points de contrôle de communication */
export async function loadPoints(deviceId, onProgress) {
	const device = getNode(deviceId);
	const groups = await device.getChildren([SpinalBmsEndpointGroup.relationName]);
	const tasks = [];
	for (const group of groups.filter(Boolean)) {
		const endpoints = await group.getChildren([SpinalBmsEndpoint.relationName]);
		for (const ep of endpoints.filter(Boolean)) tasks.push(async () => pointFrom(ep, await ep.getElement(true), group));
	}
	const direct = await device.getChildren([SpinalBmsEndpoint.relationName]);
	for (const ep of direct.filter(Boolean)) tasks.push(async () => pointFrom(ep, await ep.getElement(true), null));
	// par lots, en rendant la main au navigateur entre deux lots : la page reste réactive et la progression s'affiche
	const result = [];
	if (onProgress) onProgress(0, tasks.length);
	for (let i = 0; i < tasks.length; i += POINT_BATCH) {
		result.push(...(await Promise.all(tasks.slice(i, i + POINT_BATCH).map((t) => t()))));
		if (onProgress) onProgress(result.length, tasks.length);
		await yieldToBrowser();
	}
	return result;
}

const POINT_BATCH = 100;
function yieldToBrowser() {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Nombre d'objets (endpoints) de l'automate dans le graphe, sans charger les endpoints :
 * 0 = automate jamais lu (« non chargé »).
 */
export async function countPoints(deviceId) {
	const device = getNode(deviceId);
	if (!device) return 0;
	const groups = await device.getChildren([SpinalBmsEndpointGroup.relationName]);
	let count = 0;
	for (const group of groups.filter(Boolean)) count += typeof group.getNbChildren === "function" ? group.getNbChildren() : (await group.getChildren([SpinalBmsEndpoint.relationName])).length;
	if (!count) count = (await device.getChildren([SpinalBmsEndpoint.relationName])).length;
	return count;
}

const CHART_PANEL = "endpoint_chart_viewer"; // spinal-env-viewer-plugin-endpoint_chart_viewer

/** Ouvre l'historique d'un point dans le panneau « Endpoint Chart viewer » (s'il est installé) */
export function openChartViewer(pointId) {
	const node = getNode(pointId);
	if (!node) throw new Error("Point introuvable dans le graphe");
	keep(node);
	spinalPanelManagerService.openPanel(CHART_PANEL, { selectedNode: SpinalGraphService.getInfo(pointId) });
}

let timeSeriesService = null;

/**
 * Historique enregistré dans le Hub pour un point (séries temporelles écrites par l'organ) :
 * [{ t, v }] sur les `hours` dernières heures, plus la dernière valeur d'avant (début de la courbe).
 */
export async function loadHistory(pointId, hours = 24) {
	if (!getNode(pointId)) return [];
	if (!timeSeriesService) timeSeriesService = new SpinalServiceTimeseries();
	const data = await timeSeriesService.getData(pointId, timeSeriesService.getDateFromLastHours(hours), true);
	return (data || []).map((d) => ({ t: Number(d.date), v: d.value }));
}

/** Suit la valeur courante d'un endpoint ; renvoie la fonction de désabonnement */
export function watchPoint(pointId, callback) {
	const element = elements.get(pointId);
	if (!element || !element.currentValue) return () => undefined;
	const process = element.currentValue.bind(() => callback(element.currentValue.get()), false);
	return () => element.currentValue.unbind(process);
}

/** Indicateurs de communication publiés par l'organ (points de contrôle « status ») */
export async function loadCommunication(deviceId) {
	const device = getNode(deviceId);
	const controlPoints = await device.getChildren([CONTROL_POINTS_RELATION]);
	const result = {};
	for (const cp of controlPoints.filter(Boolean)) {
		const endpoints = await cp.getChildren([SpinalBmsEndpoint.relationName]);
		for (const ep of endpoints.filter(Boolean)) {
			const field = commFieldOf(val(ep.info.idNetwork), ep.getName().get());
			if (!field) continue;
			const element = await ep.getElement(true);
			result[field] = val(element && element.currentValue);
		}
	}
	return result;
}

/* -------------------------------------------------------------- découverte */

/**
 * Lance une découverte. onState(state, model) est appelé à chaque changement d'état.
 * Renvoie un objet de contrôle { getDevices, create, cancel, dispose }.
 */
export async function startDiscovery({ graph, context, organ }, network, onState) {
	const model = new SpinalDiscoverModel(graph, context, organ, Object.assign({ type: NETWORK_TYPE }, network));
	await model.addToGraph();
	const process = model.state.bind(() => onState(model.state.get()));
	model.setDiscoveringState();

	let disposed = false;
	return {
		getDevices: () => model.getTreeDiscovered(),
		async create(devices) {
			await model.setTreeToCreate(devices);
			model.setCreatingState();
		},
		cancel() {
			model.changeState(DISCOVER_STATES.cancelled);
		},
		async dispose() {
			if (disposed) return;
			disposed = true;
			try {
				model.state.unbind(process);
				await model.removeFromGraph();
			} catch (e) {
				/* déjà retiré par l'organ */
			}
		},
	};
}

/* ---------------------------------------------- lecture des objets (inventaire) */

/** Demande à l'organ de lire les objets BACnet d'un automate. Résout true si succès. */
const READ_STAGE_LABELS = {
	queued: "a mis la demande en file d'attente",
	revision: "compare la révision de l'automate",
	objectList: "lit la liste des objets",
	objectDetail: "lit le détail des objets",
	graph: "crée les points dans le graphe",
	profile: "met à jour le profil de l'automate",
	retry: "relancera la lecture en fin de file (2e tentative, élément par élément)",
};
const SKIP_LABELS = {
	hasPoints: "ignoré : déjà des points",
	unchanged: "inchangé depuis la dernière lecture",
	noRevision: "ignoré : points existants (révision non disponible)",
};

/** modes de lecture compris par les organs récents (attribut `mode` de la demande) */
export const READ_MODES = {
	changed: "Nouveaux et modifiés",
	missing: "Sans points uniquement",
	force: "Tous (forcer)",
};

/** Fonctionnalités annoncées par l'organ (attribut `bacnetFeatures`), ex. "objectReadQueue,readModes". */
function organFeatures(model) {
	const raw = model && model.bacnetFeatures ? model.bacnetFeatures.get() : "";
	return String(raw || "")
		.split(",")
		.map((f) => f.trim())
		.filter(Boolean);
}

/**
 * Dépose une demande « lire les objets » pour un automate (SpinalBacnetValueModel).
 * `mode` n'est lu que par les organs récents ; les anciens relisent toujours.
 */
export async function submitObjectRead({ graph, context, organ }, device, sensorTypes, mode = "force") {
	const network = getNode(device.networkId);
	const model = new SpinalBacnetValueModel(graph, context, organ, network, getNode(device.id), sensorTypes);
	if (mode && mode !== "force") model.add_attr({ mode });
	await model.addToGraph();
	return model;
}

/**
 * Suit une demande jusqu'à sa fin. Résout { ok, skipped, reason } — jamais d'attente infinie :
 *  - organ récent : sans nouvelles si plus aucun battement de cœur pendant 150 s
 *    (une longue file d'attente n'est donc pas prise pour une panne) ;
 *  - ancien organ : sans nouvelles si la demande n'évolue plus (3 min en attente, 5 min en cours) ;
 *  - onglet ralenti par le navigateur : le délai repart de zéro (voir readWatch.js).
 * « Sans nouvelles » résout un échec (`stalled: true`) mais la demande reste dans le graphe et reste suivie :
 * si l'organ la termine ensuite, `onLate(result)` est appelé. Au-delà de 45 min, le suivi s'arrête.
 * La demande est retirée du graphe à sa fin (l'organ le fait aussi, en filet de sécurité).
 */
export function trackObjectRead(model, onProgress, onLate) {
	return new Promise((resolve) => {
		const watch = createReadWatch();
		let resolved = false;
		let closed = false;
		let binding = null;
		let watchdog = null;

		const close = (removeRequest) => {
			if (closed) return;
			closed = true;
			clearInterval(watchdog);
			if (binding) model.unbind(binding);
			if (removeRequest) model.removeFromGraph().catch(() => undefined);
		};
		const report = (result) => {
			const full = Object.assign({ ok: false, skipped: false, reason: "" }, result);
			if (!resolved) {
				resolved = true;
				resolve(full);
			} else if (onLate) onLate(full);
		};
		const finish = (result) => {
			if (closed) return;
			close(true);
			report(result);
		};

		const onChange = () => {
			if (closed) return;
			const state = model.state.get();
			const stage = model.stage ? model.stage.get() : "";
			const progress = model.progress ? model.progress.get() : -1;
			const heartbeat = model.heartbeat ? model.heartbeat.get() : 0;
			watch.changed(`${state}|${stage}|${progress}|${heartbeat}`);

			if (state === BACNET_VALUES_STATE.success) {
				if (stage === "skipped") {
					const why = model.skipReason ? model.skipReason.get() : "";
					return finish({ ok: true, skipped: true, reason: SKIP_LABELS[why] || "ignoré" });
				}
				return finish({ ok: true });
			}
			if (state === BACNET_VALUES_STATE.error) return finish({ reason: "l'organ n'a pas pu lire les objets de l'automate (voir ses journaux)" });
			if (resolved) return; // sans nouvelles : la ligne garde son motif jusqu'à la fin réelle
			if (state === BACNET_VALUES_STATE.wait && !stage) return onProgress(-1, "n'a pas encore pris en charge la demande");

			const label = READ_STAGE_LABELS[stage] || (state === BACNET_VALUES_STATE.progress ? READ_STAGE_LABELS.graph : READ_STAGE_LABELS.objectList);
			const waiting = state === BACNET_VALUES_STATE.wait;
			onProgress(!waiting && typeof progress === "number" && progress >= 0 ? progress : -1, label, waiting);
		};

		watchdog = setInterval(() => {
			const why = watch.tick({ hasHeartbeat: !!model.heartbeat, waiting: model.state.get() === BACNET_VALUES_STATE.wait });
			if (!why) return;
			if (why === "max") return finish({ reason: STALL_REASONS.max });
			if (resolved) return;
			// sans nouvelles : échec affiché, mais la demande reste suivie (l'organ peut encore la terminer)
			report({ reason: `${STALL_REASONS[why]} (suivi maintenu : mis à jour si l'organ termine la lecture)`, stalled: true });
		}, READ_WATCH.tickMs);

		// bind sur le modèle entier : capte aussi `stage`, `heartbeat`, `skipReason`, ajoutés par l'organ
		binding = model.bind(onChange, false);
		onChange();
	});
}

/** Dépose puis suit une demande (un automate). */
export async function readDeviceObjects(ctx, device, sensorTypes, onProgress, mode = "force", onLate) {
	const model = await submitObjectRead(ctx, device, sensorTypes, mode);
	return trackObjectRead(model, onProgress, onLate);
}

/**
 * Demandes « lire les objets » encore en cours dans l'organ (déposées avant l'ouverture de l'assistant,
 * ou par un autre poste) : [{ deviceId, model }], deviceId étant l'id du nœud automate.
 */
export async function listPendingReads(organNode) {
	const organModel = await organNode.getElement(true);
	if (!organModel || !organModel.allBacnetValues) return [];
	const list = await organModel.allBacnetValues.getList();
	const pending = [];
	for (let i = 0; i < list.length; i++) {
		const model = list[i];
		const state = model.state ? model.state.get() : "";
		if (state === BACNET_VALUES_STATE.success || state === BACNET_VALUES_STATE.error) continue;
		try {
			const node = await new Promise((resolve) => model.node.load(resolve));
			if (!node) continue;
			keep(node);
			pending.push({ deviceId: node.getId().get(), model });
		} catch (e) {
			/* demande orpheline */
		}
	}
	return pending;
}

/* ---------------------------------------------------------------- pilotage */

/**
 * Écrit une valeur via l'organ (SpinalPilotModel). Résout "success" ;
 * rejette avec la raison du refus, ou si l'organ ne traite pas la demande dans le délai.
 */
export async function writePoint(organ, device, point, value, priority) {
	const request = {
		address: device.address,
		SADR: device.sadr || undefined,
		deviceId: device.deviceId,
		objectId: { type: point.typeId, instance: point.instance },
		value,
		priority,
		meta: commandMeta(device, point),
	};
	const pilot = new SpinalPilotModel(organ, [request]);
	await pilot.addToGraph();
	try {
		await pilot.addToNode(getNode(point.id));
	} catch (e) {
		/* l'historique de pilotage sur l'endpoint est facultatif */
	}

	return new Promise((resolve, reject) => {
		let process = null;
		const timer = setTimeout(() => {
			if (process !== null) pilot.state.unbind(process);
			reject(new Error("Pas de réponse de l'organ (vérifiez qu'il est démarré)"));
		}, PILOT_TIMEOUT_MS);
		process = pilot.state.bind(() => {
			const state = pilot.state.get();
			if (state !== "success" && state !== "error") return;
			clearTimeout(timer);
			pilot.state.unbind(process);
			if (state === "success") return resolve(state);
			let why = "";
			try {
				why = JSON.parse(pilot.result.get()).error;
			} catch (e) {
				/* organ sans raison du refus */
			}
			reject(new Error(why || "refusé par l'automate ou injoignable"));
		});
	});
}

/**
 * Lit le tableau de priorités (Priority_Array) et la valeur de repli (Relinquish_Default) d'un point
 * commandable, via l'organ (demande de lecture déposée comme une demande de pilotage, sans écriture).
 * Résout { slots: [{ priority, value }], activePriority, relinquishDefault, readAt }.
 */
export function readPriorityArray(organ, device, point) {
	const request = { read: { kind: "priorityArray", address: device.address, SADR: device.sadr || undefined, deviceId: device.deviceId, objectId: { type: point.typeId, instance: point.instance } } };
	return submitPilotWithResult(organ, request);
}

/**
 * Relâche une priorité d'un point commandable (NULL écrit à cette priorité) via l'organ ;
 * résout le tableau de priorités relu après le relâchement.
 */
export async function releasePriority(organ, device, point, priority) {
	const request = { release: { kind: "priority", address: device.address, SADR: device.sadr || undefined, deviceId: device.deviceId, objectId: { type: point.typeId, instance: point.instance }, priority }, meta: commandMeta(device, point) };
	return submitPilotWithResult(organ, request, getNode(point.id));
}

/* ------------------------------------------- analyse complète de commissioning */

const objectRef = (device, point) => ({ address: device.address, SADR: device.sadr || undefined, deviceId: device.deviceId, objectId: { type: point.typeId, instance: point.instance } });

/** lecture en direct de Present_Value (aucune écriture) : un résultat { value, ms, error, skipped } par point */
export function liveRead(organ, device, points) {
	const requests = points.map((p) => ({ read: Object.assign({ kind: "presentValue" }, objectRef(device, p)) }));
	return submitPilotWithResult(organ, requests, null, { all: true, timeoutMs: 30000 + requests.length * 4000 });
}

/** test d'écriture non intrusif (valeur actuelle réécrite en P16, relue, relâchée) : { status, reason, … } par point */
export function writeCheck(organ, device, points) {
	const requests = points.map((p) => ({ test: Object.assign({ kind: "writeCheck" }, objectRef(device, p)), meta: commandMeta(device, p) }));
	return submitPilotWithResult(organ, requests, null, { all: true, timeoutMs: 30000 + requests.length * 15000 });
}

/* ------------------------------------ état réel, commande temporaire, santé */

/**
 * État réel de points d'un automate (Status_Flags, Reliability) et, avec `texts`, leurs libellés d'états ;
 * avec `values`, leur valeur relue sur l'automate (`value`).
 * Renvoie un résultat { flags, reliability, labels, error } par point, dans l'ordre.
 */
export async function readPointStatus(organ, device, points, { texts = false, values = false } = {}) {
	const { address, SADR, deviceId } = objectRef(device, points[0]);
	const objects = points.map((p) => ({ type: Number(p.typeId), instance: Number(p.instance) }));
	const result = await submitPilotWithResult(organ, { read: { kind: "pointStatus", address, SADR, deviceId, objects, texts, values } }, null, { timeoutMs: 30000 + points.length * 1000 });
	const byKey = new Map(result.points.map((r) => [`${r.type}_${r.instance}`, r]));
	return points.map((p) => byKey.get(`${Number(p.typeId)}_${Number(p.instance)}`) || { error: "non lu" });
}

/** garde les libellés d'états d'un point sur son nœud */
export function saveStateLabels(pointId, labels) {
	const node = getNode(pointId);
	if (!node) return;
	const json = JSON.stringify(labels);
	if (!node.info[STATE_LABELS_ATTR]) node.info.add_attr({ [STATE_LABELS_ATTR]: json });
	else if (node.info[STATE_LABELS_ATTR].get() !== json) node.info[STATE_LABELS_ATTR].set(json);
}

/** écrit une valeur que l'organ relâchera après `durationS` secondes ; renvoie { array, releaseAt } */
export function timedWrite(organ, device, point, value, priority, durationS) {
	const request = { timed: Object.assign({ kind: "write", value, priority, durationS }, objectRef(device, point)), meta: commandMeta(device, point) };
	return submitPilotWithResult(organ, request, getNode(point.id));
}

export function readHealth(organ) {
	return submitPilotWithResult(organ, { read: { kind: "health" } });
}

/** dernier rapport de commissioning, gardé dans le modèle de l'organ (JSON) */
export const REPORT_ATTR = "commissioningReport";
export async function saveCommissioningReport(organ, report) {
	const model = await organ.getElement(true);
	const json = JSON.stringify(report);
	if (model[REPORT_ATTR]) model[REPORT_ATTR].set(json);
	else model.add_attr({ [REPORT_ATTR]: json });
}
export async function loadCommissioningReport(organ) {
	try {
		const model = await organ.getElement(true);
		return model && model[REPORT_ATTR] ? JSON.parse(model[REPORT_ATTR].get()) : null;
	} catch (e) {
		return null;
	}
}

/**
 * Dépose une demande (lecture / relâchement / test) et attend le résultat JSON renvoyé par l'organ dans `result`.
 * `all` : renvoie le tableau de tous les résultats (une demande à plusieurs requêtes), sinon le premier.
 */
async function submitPilotWithResult(organ, request, endpointNode, { all = false, timeoutMs = PILOT_TIMEOUT_MS } = {}) {
	const pilot = new SpinalPilotModel(organ, Array.isArray(request) ? request : [request]);
	await pilot.addToGraph();
	if (endpointNode) {
		try {
			await pilot.addToNode(endpointNode);
		} catch (e) {
			/* l'historique de pilotage sur l'endpoint est facultatif */
		}
	}
	return new Promise((resolve, reject) => {
		let process = null;
		const done = (fn, arg) => {
			clearTimeout(timer);
			if (process !== null) pilot.state.unbind(process);
			fn(arg);
		};
		const timer = setTimeout(() => done(reject, new Error("Pas de réponse de l'organ (vérifiez qu'il est démarré)")), timeoutMs);
		process = pilot.state.bind(() => {
			const state = pilot.state.get();
			if (state !== "success" && state !== "error") return;
			let result = null;
			try {
				result = pilot.result ? JSON.parse(pilot.result.get()) : null;
			} catch (e) {
				result = null;
			}
			if (state === "success" && Array.isArray(result) && all) return done(resolve, result);
			if (state === "success" && Array.isArray(result) && result[0]) return done(resolve, result[0]);
			if (state === "success") return done(reject, new Error("réponse vide de l'organ"));
			const why = result && result.error ? result.error : "organ trop ancien (sans gestion des priorités) ou automate injoignable";
			done(reject, new Error(why));
		});
	});
}

/* ------------------------------------------------------ profil automatique */

export { listProfileNames } from "./profileWriter";

/** Profil lié à l'automate : { name, auto, intervals } (intervals : null pour un profil fait à la main) */
export async function linkedProfileInfo(deviceId) {
	const profile = await linkedProfile(getNode(deviceId));
	if (!profile) return { name: "", auto: false, intervals: null };
	const intervals = autoIntervalsOf(profile);
	return { name: profile.getName().get(), auto: !!intervals, intervals };
}

/**
 * Supervision point par point de l'automate, d'après son profil lié :
 * { profile: { name, auto, intervals, shared } | null, points: { `${typeId}_${instance}`: { interval, override, absent } } }
 * (shared : nombre d'automates liés au même profil)
 */
export async function loadPointSupervision(deviceId, profileId) {
	const linked = await linkedProfile(getNode(deviceId));
	const profile = profileId ? getNode(profileId) : linked;
	if (!profile) return { profile: null, points: {} };
	const map = await readPointSupervision(profile);
	return {
		profile: Object.assign(await describeProfile(profile, deviceId), { linked: !!linked && linked.getId().get() === profile.getId().get() }),
		points: Object.fromEntries(map),
	};
}

/** Points supervisés par le profil lié à l'automate, pour ces types d'objets : { `${typeId}_${instance}`: { interval } } */
export async function loadSupervisedPoints(deviceId, typeIds) {
	const profile = await linkedProfile(getNode(deviceId));
	return profile ? readSupervisedPoints(profile, typeIds) : {};
}

/**
 * { id, name, auto, intervals, shared, owner } — shared : nombre d'automates liés ;
 * owner : id de l'automate que l'organ suit pour tenir à jour un profil automatique (« sourceDevice »)
 */
async function describeProfile(profile) {
	const intervals = autoIntervalsOf(profile);
	const users = await profile.getParents("hasBacnetProfile").catch(() => []);
	return {
		id: profile.getId().get(),
		name: profile.getName().get(),
		auto: !!intervals,
		intervals,
		shared: users.length,
		owner: profile.info.sourceDevice ? profile.info.sourceDevice.get() : "",
		template: !!(profile.info.template && profile.info.template.get()),
		templateSignature: profile.info.templateSignature ? profile.info.templateSignature.get() : "",
	};
}

/** Profils existants (choix d'un profil à lier) */
export async function listProfiles() {
	const list = [];
	for (const profile of await listProfileNodes()) list.push(await describeProfile(profile));
	return list.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Enregistre le profil de l'éditeur et le lie à l'automate s'il ne l'est pas déjà.
 * - profileId : profil existant à modifier (points ajoutés si absents, fréquences réglées) ;
 * - sinon : création d'un profil `name` à partir de `plan` (voir profilePlan.js).
 * Renvoie { profileId, created, linked (lié par cet enregistrement), added, changed, total }.
 */
export async function saveProfile({ context }, device, { profileId, name, plan, entries, intervals, onProgress } = {}) {
	const deviceNode = getNode(device.id);
	let profile;
	let result;
	if (profileId) {
		profile = getNode(profileId);
		if (!profile) throw new Error("profil introuvable dans le graphe");
		result = Object.assign({ created: false }, await savePointSettings(profile, entries, { intervals, onProgress }));
	} else {
		profile = await writeProfile(name, plan, { source: device, sourceNodeId: device.id, intervals, onProgress });
		result = { created: true, added: plan.total, changed: 0, total: plan.total };
	}
	const current = await linkedProfile(deviceNode);
	const alreadyLinked = !!current && current.getId().get() === profile.getId().get();
	if (!alreadyLinked) {
		await linkProfile(context.getId().get(), deviceNode, profile);
		profiles.delete(device.id);
	}
	return Object.assign(result, { profileId: profile.getId().get(), linked: !alreadyLinked });
}

/**
 * Lie le profil à chacun des automates (profil partagé), comme « Link to profile ».
 * Le profil lié jusque-là à ces automates est remplacé.
 */
export async function linkProfileToDevices({ context }, profileId, deviceIds) {
	const profile = getNode(profileId);
	if (!profile) throw new Error("profil introuvable dans le graphe");
	let linked = 0;
	for (const id of deviceIds) {
		const deviceNode = getNode(id);
		if (!deviceNode) continue;
		const current = await linkedProfile(deviceNode);
		if (current && current.getId().get() === profileId) continue;
		await linkProfile(context.getId().get(), deviceNode, profile);
		profiles.delete(id);
		linked++;
	}
	return linked;
}

/**
 * Profil modèle des automates identiques : l'organ liera ce profil aux automates de même signature
 * qu'il lira plus tard, au lieu de leur créer un profil.
 */
export function setProfileTemplate(profileId, enabled, signature) {
	const profile = getNode(profileId);
	if (!profile) throw new Error("profil introuvable dans le graphe");
	setInfo(profile, "template", !!enabled);
	if (enabled) setInfo(profile, "templateSignature", signature || "");
}

/** Règles de supervision du site (voir supervisionRules.js) */
export async function readSupervisionRules() {
	const context = await findProfileContext();
	const attr = context && context.info[RULES_INFO_KEY];
	return parseRules(attr ? attr.get() : "");
}

export async function saveSupervisionRules(rules) {
	const context = await getProfileContext();
	setInfo(context, RULES_INFO_KEY, serializeRules(rules));
	return parseRules(context.info[RULES_INFO_KEY].get());
}

/** Règle la supervision de points de l'automate (clés `${typeId}_${instance}`) : "family", "COV", 0 ou ms */
export async function setPointSupervision(deviceId, keys, value) {
	const profile = await linkedProfile(getNode(deviceId));
	if (!profile) throw new Error("l'automate n'a pas de profil : générez-le avec le bouton « Profil »");
	return writePointSupervision(profile, keys, value);
}

/** Change les intervalles du profil automatique lié à l'automate */
export async function updateProfileIntervals(deviceId, intervals, onProgress) {
	const profile = await linkedProfile(getNode(deviceId));
	if (!profile || !autoIntervalsOf(profile)) throw new Error("l'automate n'a pas de profil automatique");
	return writeIntervals(profile, intervals, categoryOfItemType, { onProgress });
}

/** Crée le profil (plan : voir profilePlan.js) et le lie à l'automate si `link` */
export async function generateProfile({ context }, device, plan, { name, link = true, intervals, onProgress } = {}) {
	const deviceNode = getNode(device.id);
	const profile = await writeProfile(name, plan, { source: device, sourceNodeId: device.id, intervals, onProgress });
	if (link) {
		await linkProfile(context.getId().get(), deviceNode, profile);
		profiles.delete(device.id);
	}
	return profile.getId().get();
}

/* -------------------------------------------------------------- supervision */

const listeners = new Map(); // device id -> SpinalListenerModel | -1
const profiles = new Map(); // device id -> profile node | undefined

export async function readMonitoring(deviceId) {
	const device = getNode(deviceId);
	const [profile, listener] = await Promise.all([utilities.getProfilLinkedToDevice(device), utilities.getListenerModel(device)]);
	profiles.set(deviceId, profile);
	listeners.set(deviceId, listener);
	return monitoringState(deviceId);
}

/** familles d'indicateurs réglables par automate et attribut correspondant de son listener (lu par l'organ) */
export const INDICATOR_ATTRS = { bacnet: "communicationIndicators", ping: "pingIndicators" };

function readIndicators(listener) {
	const out = {};
	for (const [kind, attr] of Object.entries(INDICATOR_ATTRS)) out[kind] = !!(listener && listener !== -1 && listener[attr] && listener[attr].get());
	return out;
}

function monitoringState(deviceId) {
	const profile = profiles.get(deviceId);
	const listener = listeners.get(deviceId);
	const hasListener = !!(listener && listener !== -1);
	return {
		profile: profile ? profile.getName().get() : "",
		monitored: isListenerMonitored(listener),
		timeSeries: hasListener && listener.saveTimeSeries ? getTimeSeriesMode(listener.saveTimeSeries.get()) : "none",
		hasListener,
		indicators: readIndicators(listener),
		deadband: hasListener && listener[DEADBAND_ATTR] ? String(listener[DEADBAND_ATTR].get()) : "",
	};
}

/**
 * Active / désactive une famille d'indicateurs (« bacnet » : communication BACnet, « ping » : ping ICMP)
 * pour un automate. Le réglage est porté par son modèle de supervision ; l'organ l'applique à chaud.
 */
export function setIndicator(device, kind, enabled) {
	const attr = INDICATOR_ATTRS[kind];
	if (!attr) throw new Error(`Indicateur inconnu : ${kind}`);
	const listener = listeners.get(device.id);
	if (!listener || listener === -1) throw new Error(`Démarrez d'abord la supervision de « ${device.name} » : ses indicateurs se règlent sur son modèle de supervision`);
	if (listener[attr]) listener[attr].set(!!enabled);
	else listener.add_attr({ [attr]: !!enabled });
	return monitoringState(device.id);
}

/** seuil de variation de l'historique d'un automate ("" : aucun, "0.5" : écart absolu, "2%" : écart relatif) */
const DEADBAND_ATTR = "historyDeadband";
export function setDeadband(device, value) {
	const listener = listeners.get(device.id);
	if (!listener || listener === -1) throw new Error(`Démarrez d'abord la supervision de « ${device.name} » : le seuil se règle sur son modèle de supervision`);
	if (listener[DEADBAND_ATTR]) listener[DEADBAND_ATTR].set(String(value));
	else listener.add_attr({ [DEADBAND_ATTR]: String(value) });
	return monitoringState(device.id);
}

function setTimeSeriesOn(listener, mode) {
	setListenerTimeSeries(listener, mode);
}

export async function startMonitoring({ graph, context, organ }, device, timeSeries) {
	const profile = profiles.get(device.id);
	if (!profile) throw new Error(`« ${device.name} » n'a pas de profil de supervision lié`);
	const deviceNode = getNode(device.id);
	const network = getNode(device.networkId);
	const listener = await utilities.createOrModifyListenerModel(graph, context, network, listeners.get(device.id), profile, organ, deviceNode);
	if (!listener || listener === -1) throw new Error("Création du modèle de supervision impossible");
	listeners.set(device.id, listener);
	setTimeSeriesOn(listener, timeSeries);
	listener.monitored.set(true);
	await utilities.waitModelReady(listener);
	return monitoringState(device.id);
}

export function stopMonitoring(device) {
	const listener = listeners.get(device.id);
	if (listener && listener !== -1 && listener.monitored) listener.monitored.set(false);
	return monitoringState(device.id);
}

export function setTimeSeries(device, mode) {
	setTimeSeriesOn(listeners.get(device.id), mode);
	return monitoringState(device.id);
}
