/*
 * Écriture dans le graphe d'un profil généré (voir profilePlan.js pour la structure).
 */
import { SpinalGraphService, SpinalNode, SPINAL_RELATION_PTR_LST_TYPE, SPINAL_RELATION_LST_PTR_TYPE } from "spinal-env-viewer-graph-service";
import { serviceDocumentation } from "spinal-env-viewer-plugin-documentation-service";
import { LinkBmsDeviceService } from "spinal-env-viewer-plugin-network-tree-service";
import { intervalKey, typeIdOfItemType, categoryOfItemType, PROFILE_OBJECT_TYPES } from "./profilePlan";

export const PROFILE_CONTEXT_NAME = "deviceProfileContext";
export const PROFILE_CONTEXT_TYPE = "deviceProfileContext";
const DEVICE_RELATION = "hasDevice"; // contexte → deviceProfile
const PART_RELATION = "hasParts"; // deviceProfile → device
const AUTOMATE_TO_PROFILE_RELATION = "hasBacnetProfile";
const PTR = SPINAL_RELATION_PTR_LST_TYPE;

/**
 * Contexte des profils. Pour un profil existant : celui qui le contient (profil ─hasParts← deviceProfile ─hasDevice← contexte,
 * comme ProfileManager côté organ). Sinon : recherche dans le graphe lui-même, et non dans le cache de SpinalGraphService,
 * qui ignore un contexte ajouté entre-temps par l'organ (on en créerait un second, invisible pour la supervision).
 */
async function profileContext(profile) {
	if (profile) {
		const [root] = await profile.getParents(PART_RELATION);
		const [context] = root ? await root.getParents(DEVICE_RELATION) : [];
		if (context) {
			SpinalGraphService._addNode(context);
			return context;
		}
	}
	const graph = SpinalGraphService.getGraph();
	const contexts = graph ? await graph.getChildren(["hasContext"]) : [];
	const found = contexts.find((c) => c.getType().get() === PROFILE_CONTEXT_TYPE);
	if (found) {
		SpinalGraphService._addNode(found);
		return found;
	}
	const byType = SpinalGraphService.getContextWithType(PROFILE_CONTEXT_TYPE) || [];
	return byType[0] || SpinalGraphService.addContext(PROFILE_CONTEXT_NAME, PROFILE_CONTEXT_TYPE);
}

/** Contexte des profils s'il existe déjà (sans en créer) */
export async function findProfileContext() {
	const graph = SpinalGraphService.getGraph();
	const contexts = graph ? await graph.getChildren(["hasContext"]) : [];
	const found = contexts.find((c) => c.getType().get() === PROFILE_CONTEXT_TYPE);
	if (found) SpinalGraphService._addNode(found);
	return found;
}

/** Contexte des profils (créé s'il n'existe pas) */
export function getProfileContext() {
	return profileContext();
}

export function setInfo(node, key, value) {
	if (node.info[key]) node.info[key].set(value);
	else node.info.add_attr({ [key]: value });
}

async function getAttribute(node, categoryName, label) {
	const attributes = await serviceDocumentation.getAttributesByCategory(node, categoryName);
	const found = attributes.find((a) => a.label.get() === label);
	return found ? found.value.get() : undefined;
}

async function setAttributes(node, categoryName, attributes) {
	const category = await serviceDocumentation.addCategoryAttribute(node, categoryName);
	for (const [label, value] of Object.entries(attributes)) serviceDocumentation.addAttributeByCategory(node, category, label, String(value));
}

async function createIntervalNode(measures, value, context) {
	const key = intervalKey(value);
	const node = await addChild(measures, new SpinalNode(key === "0" ? "Not Monitored" : key, "supervisionIntervalTime"), "hasIntervalTimeNode", context);
	await setAttributes(node, "Supervision", { Monitoring: key !== "0", IntervalTime: key });
	return node;
}

async function addChild(parent, child, relation, context, type = PTR) {
	const node = await parent.addChildInContext(child, relation, type, context);
	SpinalGraphService._addNode(node);
	return node;
}

async function inBatches(list, size, fn) {
	for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(fn));
}

/** Profils existants : nœuds « device » des profils (ceux que l'on lie aux automates) */
export async function listProfiles() {
	const graph = SpinalGraphService.getGraph();
	const contexts = graph ? (await graph.getChildren(["hasContext"])).filter((c) => c.getType().get() === PROFILE_CONTEXT_TYPE) : [];
	const profiles = [];
	for (const ctx of contexts) {
		for (const root of await ctx.getChildren([DEVICE_RELATION])) {
			for (const profile of await root.getChildren([PART_RELATION])) {
				SpinalGraphService._addNode(profile);
				profiles.push(profile);
			}
		}
	}
	return profiles;
}

/** Noms des profils existants (pour signaler un nom déjà pris) */
export async function listProfileNames() {
	return (await listProfiles()).map((p) => p.getName().get());
}

/**
 * Crée le profil décrit par `plan` et renvoie le nœud « device » du profil (celui que l'on lie aux automates).
 * `onProgress(done, total)` est appelé au fil de la création des items.
 */
export async function writeProfile(name, plan, { source, sourceNodeId, intervals, onProgress } = {}) {
	const context = await profileContext();
	SpinalGraphService._addNode(context);

	// deviceProfile → device (le « profil » au sens de l'organ)
	const profileRoot = await addChild(context, new SpinalNode(name, "deviceProfile"), DEVICE_RELATION, context, SPINAL_RELATION_LST_PTR_TYPE);
	const profile = await addChild(profileRoot, new SpinalNode(name, "device"), PART_RELATION, context, SPINAL_RELATION_LST_PTR_TYPE);
	// marqueurs du profil automatique : l'organ le tient à jour à chaque lecture des objets de l'automate
	setInfo(profile, "autoProfile", true);
	if (sourceNodeId) setInfo(profile, "sourceDevice", sourceNodeId);
	if (intervals) setInfo(profile, "autoIntervals", JSON.stringify(intervals));
	if (source) {
		await setAttributes(profile, "Génération automatique", {
			automate: source.name || "",
			deviceId: source.deviceId,
			adresse: source.address || "",
			date: new Date().toISOString(),
		});
	}

	// supervision : Measures / Alarms / Commands, intervalle « Not Monitored » + intervalles utilisés
	const supervision = await addChild(profile, new SpinalNode("Supervision", "globalDeviceSupervision"), "hasGlobalSupervision", context);
	const measures = await addChild(supervision, new SpinalNode("Measures", "deviceGlobalMeasures"), "hasGlobalMeasures", context);
	const alarms = await addChild(supervision, new SpinalNode("Alarms", "deviceGlobalAlarms"), "hasGlobalAlarms", context);
	await addChild(supervision, new SpinalNode("Commands", "deviceGlobalCommands"), "hasGlobalCommands", context);

	const intervalNodes = new Map(); // intervalKey -> nœud
	for (const parent of [measures, alarms]) {
		const notMonitored = await createIntervalNode(parent, "0", context);
		if (parent === measures) intervalNodes.set("0", notMonitored);
	}
	for (const { value } of plan.intervals) intervalNodes.set(intervalKey(value), await createIntervalNode(measures, value, context));

	// objets BACnet
	const bacnetValues = await addChild(profile, new SpinalNode("BacnetValues", "bacnetValues"), "hasBacnetValues", context);
	let done = 0;
	for (const group of plan.groups) {
		const groupNode = await addChild(bacnetValues, new SpinalNode(group.group, group.groupType), group.groupRel, context);
		await inBatches(group.items, 25, async (item) => {
			const itemNode = await addChild(groupNode, new SpinalNode(item.name, group.itemType), group.itemRel, context);
			await setAttributes(itemNode, "default", { IDX: item.idx, NAME: item.name, type: group.itemType, typeId: item.typeId });
			if (item.override) setInfo(itemNode, "intervalOverride", item.override); // réglage point par point, conservé par l'organ
			const interval = intervalNodes.get(intervalKey(item.interval)) || intervalNodes.get("0");
			await interval.addChildInContext(itemNode, "hasIntervalTime", PTR, context);
			done++;
			if (onProgress) onProgress(done, plan.total);
		});
	}
	return profile;
}

/** Intervalles par famille d'un profil automatique (`info.autoIntervals`), ou null pour un profil fait à la main */
export function autoIntervalsOf(profile) {
	if (!profile || !profile.info.autoProfile || !profile.info.autoProfile.get()) return null;
	try {
		return JSON.parse(profile.info.autoIntervals ? profile.info.autoIntervals.get() : "{}");
	} catch (e) {
		return {};
	}
}

/*
 * Structure de supervision gardée en cache par profil : relire tous les objets à chaque réglage coûte cher
 * (attributs lus nœud par nœud sur le Hub). Elle reste valable tant que la date de modification du profil
 * est celle laissée par notre dernière écriture ; l'organ, quand il modifie le profil, change cette date.
 * Les opérations sur un même profil passent l'une après l'autre (pas d'intervalle créé deux fois).
 */
const supervisionCache = new Map(); // id du profil -> { stamp, data }
const intervalKeyOfNode = new WeakMap(); // nœud d'intervalle -> clé ("COV", "0", ms)
const profileLocks = new Map(); // id du profil -> promesse de la dernière opération

function modificationStamp(profile) {
	return profile.info.directModificationDate ? profile.info.directModificationDate.get() : undefined;
}

function withProfile(profile, fn) {
	const id = profile.getId().get();
	const previous = profileLocks.get(id) || Promise.resolve();
	const run = previous.catch(() => undefined).then(fn);
	profileLocks.set(id, run);
	run.catch(() => undefined).then(() => profileLocks.get(id) === run && profileLocks.delete(id));
	return run;
}

async function loadSupervision(profile) {
	const id = profile.getId().get();
	const cached = supervisionCache.get(id);
	if (cached && cached.stamp !== undefined && cached.stamp === modificationStamp(profile)) return cached.data;
	const data = await readSupervision(profile);
	supervisionCache.set(id, { stamp: modificationStamp(profile), data });
	return data;
}

/**
 * Supervision d'un profil : intervalles de mesure et objets avec leur intervalle courant.
 * items : [{ node, key: `${typeId}_${instance}`, typeId, instance, category, interval (clé), override, absent }]
 */
async function readSupervision(profile) {
	const context = await profileContext(profile);
	SpinalGraphService._addNode(context);
	const [supervision] = await profile.getChildren(["hasGlobalSupervision"]);
	const [measures] = supervision ? await supervision.getChildren(["hasGlobalMeasures"]) : [];
	const [bacnetValues] = await profile.getChildren(["hasBacnetValues"]);
	if (!measures || !bacnetValues) throw new Error("profil incomplet (Supervision ou BacnetValues manquant)");

	const intervalNodes = new Map(); // clé -> nœud
	const keyOfNode = intervalKeyOfNode; // nœud -> clé
	for (const node of await measures.getChildren(["hasIntervalTimeNode"])) {
		const key = intervalKey(await getAttribute(node, "Supervision", "IntervalTime"));
		if (!intervalNodes.has(key)) intervalNodes.set(key, node);
		keyOfNode.set(node, key);
	}
	// objets traités en parallèle : une seule création par intervalle manquant
	const creating = new Map();
	const intervalNode = (value) => {
		const key = intervalKey(value);
		if (intervalNodes.has(key)) return Promise.resolve(intervalNodes.get(key));
		if (!creating.has(key)) {
			creating.set(
				key,
				createIntervalNode(measures, key, context).then((node) => {
					intervalNodes.set(key, node);
					keyOfNode.set(node, key);
					return node;
				}),
			);
		}
		return creating.get(key);
	};

	const nodes = [];
	const groups = await bacnetValues.getChildren();
	for (const group of groups) for (const node of await group.getChildren()) nodes.push(node);
	const items = [];
	await inBatches(nodes, 25, async (node) => {
		const typeId = typeIdOfItemType(node.getType().get());
		if (typeId === undefined) return;
		const idx = Number(await getAttribute(node, "default", "IDX"));
		if (!Number.isInteger(idx)) return;
		const parents = (await node.getParents("hasIntervalTime")).filter((p) => keyOfNode.has(p));
		items.push({
			node,
			key: `${typeId}_${idx + 1}`,
			typeId,
			instance: idx + 1,
			category: categoryOfItemType(node.getType().get()),
			interval: parents.length ? keyOfNode.get(parents[0]) : "0",
			parents,
			override: node.info.intervalOverride ? node.info.intervalOverride.get() : "",
			absent: !!(node.info.absent && node.info.absent.get()),
		});
	});
	return { context, intervalNode, items, bacnetValues, groups };
}

/** Place l'item dans un seul intervalle de mesure ; true si déplacé */
async function moveToInterval(item, target, context) {
	if (item.parents.length === 1 && item.parents[0] === target) return false;
	for (const p of item.parents) await p.removeChild(item.node, "hasIntervalTime", PTR).catch(() => undefined);
	await target.addChildInContext(item.node, "hasIntervalTime", PTR, context);
	item.parents = [target];
	if (intervalKeyOfNode.has(target)) item.interval = intervalKeyOfNode.get(target);
	return true;
}

function touch(profile) {
	// ProfileManager (organ) surveille cette date : la supervision en cours est relancée avec le profil modifié
	if (profile.info.directModificationDate) profile.info.directModificationDate.set(Date.now());
	const cached = supervisionCache.get(profile.getId().get());
	if (cached) cached.stamp = modificationStamp(profile); // notre propre écriture : le cache reste à jour
}

/**
 * Change les intervalles par famille d'un profil automatique. Les objets réglés point par point
 * (`intervalOverride`) et ceux retirés par l'organ (disparus de l'automate) ne bougent pas.
 */
export function updateProfileIntervals(profile, intervals, categoryOf = categoryOfItemType, options = {}) {
	return withProfile(profile, () => doUpdateProfileIntervals(profile, intervals, categoryOf, options));
}

async function doUpdateProfileIntervals(profile, intervals, categoryOf, { onProgress } = {}) {
	const { context, intervalNode, items } = await loadSupervision(profile);
	let done = 0;
	let moved = 0;
	await inBatches(items, 20, async (item) => {
		const category = categoryOf(item.node.getType().get());
		if (category && !item.override && !item.absent) {
			if (await moveToInterval(item, await intervalNode(intervals[category]), context)) moved++;
		}
		done++;
		if (onProgress) onProgress(done, items.length);
	});
	setInfo(profile, "autoIntervals", JSON.stringify(intervals));
	touch(profile);
	return { moved, total: items.length };
}

/** Intervalle de supervision de chaque objet du profil : Map `${typeId}_${instance}` → { interval, override, absent } */
export async function readPointSupervision(profile) {
	const { items } = await withProfile(profile, () => loadSupervision(profile));
	return new Map(items.map((i) => [i.key, { interval: i.interval, override: i.override, absent: i.absent }]));
}

/**
 * Points supervisés du profil, pour les types d'objets donnés : { `${typeId}_${instance}`: { interval } }.
 * Part des intervalles de mesure : les objets non supervisés (souvent la plupart) ne sont pas lus.
 */
export function readSupervisedPoints(profile, typeIds) {
	return withProfile(profile, async () => {
		const points = {};
		const add = (typeId, instance, interval) => {
			if (typeIds.includes(typeId) && interval !== "0") points[`${typeId}_${instance}`] = { interval };
		};
		const cached = supervisionCache.get(profile.getId().get());
		if (cached && cached.stamp !== undefined && cached.stamp === modificationStamp(profile)) {
			for (const i of cached.data.items) add(i.typeId, i.instance, i.interval);
			return points;
		}
		const [supervision] = await profile.getChildren(["hasGlobalSupervision"]);
		const [measures] = supervision ? await supervision.getChildren(["hasGlobalMeasures"]) : [];
		if (!measures) throw new Error("profil incomplet (Supervision manquante)");
		for (const intervalNode of await measures.getChildren(["hasIntervalTimeNode"])) {
			const interval = intervalKey(await getAttribute(intervalNode, "Supervision", "IntervalTime"));
			if (interval === "0") continue;
			const nodes = (await intervalNode.getChildren(["hasIntervalTime"])).filter((n) => typeIds.includes(typeIdOfItemType(n.getType().get())));
			await inBatches(nodes, 50, async (node) => {
				const idx = Number(await getAttribute(node, "default", "IDX"));
				if (Number.isInteger(idx)) add(typeIdOfItemType(node.getType().get()), idx + 1, interval);
			});
		}
		return points;
	});
}

/**
 * Règle la supervision de quelques objets du profil (`keys` : `${typeId}_${instance}`).
 * `value` : "family" (intervalle de la famille, profil automatique seulement), "COV", 0 ou des millisecondes.
 * Dans un profil automatique, le réglage est mémorisé (`intervalOverride`) pour que l'organ le conserve.
 * Renvoie { changed, missing } (missing : objets absents du profil).
 */
export function setPointSupervision(profile, keys, value) {
	return withProfile(profile, () => doSetPointSupervision(profile, keys, value));
}

async function doSetPointSupervision(profile, keys, value) {
	const { context, intervalNode, items } = await loadSupervision(profile);
	const auto = autoIntervalsOf(profile);
	const byKey = new Map(items.map((i) => [i.key, i]));
	if (value === "family" && !auto) throw new Error("« intervalle de la famille » n'existe que pour un profil automatique");
	let changed = 0;
	let missing = 0;
	const points = {}; // nouvel état des points réglés
	await inBatches(keys, 20, async (key) => {
		const item = byKey.get(key);
		if (!item) {
			missing++;
			return;
		}
		const target = value === "family" ? Object.assign({}, auto)[item.category] : value;
		const override = auto ? (value === "family" ? "" : intervalKey(value)) : item.override;
		if (auto) {
			setInfo(item.node, "intervalOverride", override);
			item.override = override; // copie en cache
		}
		if (await moveToInterval(item, await intervalNode(target), context)) changed++;
		points[key] = { interval: intervalKey(target), override, absent: item.absent };
	});
	touch(profile);
	return { changed, missing, points };
}

/**
 * Enregistre la supervision de tous les points choisis dans l'éditeur, sur un profil existant.
 * `entries` : [{ typeId, instance, name, value }] — value : "family" (profil automatique), "COV", 0 ou ms.
 * Les objets absents du profil y sont ajoutés (groupe créé si besoin). Pour un profil automatique,
 * `intervals` (facultatif) remplace les intervalles par famille, et chaque réglage est mémorisé (`intervalOverride`).
 * Renvoie { added, changed, total }.
 */
export function savePointSettings(profile, entries, options = {}) {
	return withProfile(profile, () => doSavePointSettings(profile, entries, options));
}

async function doSavePointSettings(profile, entries, { intervals, onProgress } = {}) {
	const auto = autoIntervalsOf(profile);
	if (!auto && entries.some((e) => isFamilyValue(e.value))) throw new Error("« intervalle de la famille » n'existe que pour un profil automatique");
	const { context, intervalNode, items, bacnetValues, groups } = await loadSupervision(profile);
	const family = Object.assign({}, auto || {}, intervals || {});
	if (auto && intervals) setInfo(profile, "autoIntervals", JSON.stringify(family));
	const byKey = new Map(items.map((i) => [i.key, i]));

	// groupes d'objets existants, par type de nœud ; une seule création par groupe manquant
	const groupByType = new Map(groups.map((g) => [g.getType().get().toLowerCase(), g]));
	const creatingGroup = new Map();
	const groupFor = (def) => {
		const known = groupByType.get(def.groupType.toLowerCase());
		if (known) return Promise.resolve(known);
		if (!creatingGroup.has(def.groupType)) creatingGroup.set(def.groupType, addChild(bacnetValues, new SpinalNode(def.group, def.groupType), def.groupRel, context));
		return creatingGroup.get(def.groupType);
	};

	let added = 0;
	let changed = 0;
	let done = 0;
	await inBatches(entries, 20, async (entry) => {
		const typeId = Number(entry.typeId);
		const instance = Number(entry.instance);
		const def = PROFILE_OBJECT_TYPES[typeId];
		if (def && Number.isInteger(instance) && instance >= 0) {
			const key = `${typeId}_${instance}`;
			let item = byKey.get(key);
			if (!item) {
				const name = entry.name || `${def.itemType}${instance}`;
				const node = await addChild(await groupFor(def), new SpinalNode(name, def.itemType), def.itemRel, context);
				await setAttributes(node, "default", { IDX: instance - 1, NAME: name, type: def.itemType, typeId });
				item = { node, key, typeId, instance, category: def.category, interval: "0", parents: [], override: "", absent: false };
				byKey.set(key, item);
				items.push(item);
				added++;
			}
			const isFamily = isFamilyValue(entry.value);
			if (auto) {
				item.override = isFamily ? "" : intervalKey(entry.value); // copie en cache
				setInfo(item.node, "intervalOverride", item.override);
			}
			if (await moveToInterval(item, await intervalNode(isFamily ? family[item.category] : entry.value), context)) changed++;
		}
		done++;
		if (onProgress) onProgress(done, entries.length);
	});
	touch(profile);
	return { added, changed, total: entries.length };
}

function isFamilyValue(value) {
	return value === "family" || value === "" || value === undefined || value === null;
}

/** Profil actuellement lié à l'automate (nœud), ou undefined */
export async function linkedProfile(deviceNode) {
	const profiles = await deviceNode.getChildren([AUTOMATE_TO_PROFILE_RELATION]);
	return profiles[0];
}

/**
 * Lie le profil à l'automate, comme le bouton « Link to profile » (LinkBmsDeviceService) ;
 * à défaut (service indisponible), pose seulement la relation lue par l'organ.
 */
export async function linkProfile(networkContextId, deviceNode, profileNode) {
	const deviceId = deviceNode.getId().get();
	const profileId = profileNode.getId().get();
	SpinalGraphService._addNode(deviceNode);
	SpinalGraphService._addNode(profileNode);
	try {
		await LinkBmsDeviceService.linkProfilToBmsDevice(networkContextId, deviceId, profileId);
	} catch (e) {
		console.warn("[bacnet assistant] liaison du profil via LinkBmsDeviceService impossible", e);
	}
	const linked = await linkedProfile(deviceNode);
	if (linked && linked.getId().get() === profileId) return true;

	// repli : remplace la relation automate → profil
	if (linked) await deviceNode.removeChild(linked, AUTOMATE_TO_PROFILE_RELATION, PTR).catch(() => undefined);
	await deviceNode.addChild(profileNode, AUTOMATE_TO_PROFILE_RELATION, PTR);
	return true;
}
