/*
 * État partagé + accès API de l'assistant d'intégration BACnet (spinal-bacnet-toolkit).
 *
 * Résolution de l'adresse de l'assistant, par ordre de priorité :
 *   1. attribut `bacnetAssistant.url` publié par l'organ dans son modèle (BACNET_TOOLKIT_PUBLIC_URL)
 *   2. configuration saisie dans le panneau (localStorage, par organ)
 * Le jeton n'est jamais publié dans le Hub : il est saisi une fois et gardé dans le navigateur.
 */
import Vue from "vue";

const STORAGE_KEY = "spinal-bacnet-toolkit";

function readStorage() {
	try {
		return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
	} catch (e) {
		return {};
	}
}

export function saveLocalConfig(organName, config) {
	const all = readStorage();
	all[organName || "default"] = { url: (config.url || "").replace(/\/+$/, ""), token: config.token || "" };
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
	} catch (e) {
		/* stockage indisponible */
	}
}

export function loadLocalConfig(organName) {
	return readStorage()[organName || "default"] || { url: "", token: "" };
}

/** Lit l'adresse publiée par l'organ dans son modèle (si l'organ patché a démarré l'assistant) */
export async function readPublishedConfig(organNode) {
	try {
		if (!organNode || typeof organNode.getElement !== "function") return null;
		const model = await organNode.getElement(true);
		const info = model && model.bacnetAssistant && model.bacnetAssistant.get ? model.bacnetAssistant.get() : null;
		return info && info.url ? info : null;
	} catch (e) {
		return null;
	}
}

export function createStore() {
	const state = Vue.observable({
		config: { url: "", token: "" },
		published: null, // { url, tokenRequired, readOnly, startedAt }
		connected: false,
		error: "",
		status: null,
		devices: [],
		points: {}, // deviceKey -> PointInfo[]
		monitor: [],
		audit: [],
		discovering: false,
		discoveryMsg: "",
		discoveryProgress: null,
		scanProgress: {}, // deviceKey -> {done,total}
		currentDevice: "",
		drawer: null, // { deviceKey, key }
		toast: null,
	});

	let source = null;
	let refreshTimer = null;

	const store = {
		state,

		url(path) {
			return state.config.url + path;
		},
		withToken(path) {
			const u = state.config.url + path;
			return state.config.token ? u + (u.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(state.config.token) : u;
		},

		async api(method, path, body) {
			if (!state.config.url) throw new Error("Adresse de l'assistant non configurée");
			const headers = { "Content-Type": "application/json" };
			if (state.config.token) headers.Authorization = "Bearer " + state.config.token;
			const res = await fetch(state.config.url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
			const data = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(data.error || res.statusText);
			return data;
		},

		notify(message, error = false) {
			state.toast = { message, error, at: Date.now() };
			const at = state.toast.at;
			setTimeout(() => {
				if (state.toast && state.toast.at === at) state.toast = null;
			}, error ? 6000 : 3000);
		},

		/** exécute une action et affiche l'erreur éventuelle */
		async run(fn) {
			try {
				return await fn();
			} catch (e) {
				store.notify(e.message || String(e), true);
				return undefined;
			}
		},

		async connect(config) {
			store.disconnect();
			state.config = { url: (config.url || "").replace(/\/+$/, ""), token: config.token || "" };
			state.error = "";
			state.connected = false;
			if (!state.config.url) return false;
			try {
				state.status = await store.api("GET", "/api/status");
				state.connected = true;
				await Promise.all([store.loadDevices(), store.loadMonitor()]);
				store.listen();
				return true;
			} catch (e) {
				state.error = e.message || String(e);
				return false;
			}
		},

		disconnect() {
			if (source) source.close();
			source = null;
			state.connected = false;
		},

		async loadStatus() {
			state.status = await store.api("GET", "/api/status");
		},
		async loadDevices() {
			state.devices = await store.api("GET", "/api/devices");
			if (!state.currentDevice && state.devices.length) state.currentDevice = state.devices[0].key;
		},
		async loadPoints(deviceKey) {
			const pts = await store.api("GET", `/api/devices/${encodeURIComponent(deviceKey)}/points`);
			Vue.set(state.points, deviceKey, pts);
			return pts;
		},
		async loadMonitor() {
			state.monitor = await store.api("GET", "/api/monitor");
		},
		async loadAudit() {
			state.audit = await store.api("GET", "/api/audit");
		},

		device(key) {
			return state.devices.find((d) => d.key === key);
		},

		/* --------------------------- temps réel --------------------------- */
		listen() {
			if (typeof EventSource === "undefined") return;
			source = new EventSource(store.withToken("/api/events"));
			source.onerror = () => (state.connected = source && source.readyState === 1);
			source.onopen = () => (state.connected = true);
			const on = (type, fn) => source.addEventListener(type, (e) => fn(JSON.parse(e.data)));

			on("device", (d) => {
				const i = state.devices.findIndex((x) => x.key === d.key);
				if (i >= 0) state.devices.splice(i, 1, Object.assign({}, state.devices[i], d));
				else state.devices.push(d);
			});
			on("discovery", (p) => {
				if (p.phase === "whois" && p.found !== undefined) state.discoveryMsg = `Recherche… ${p.found} automate(s) — ${(p.elapsed / 1000).toFixed(1)} s`;
				if (p.phase === "enrich" && p.total) {
					state.discoveryProgress = (p.done / p.total) * 100;
					state.discoveryMsg = `Lecture des informations ${p.done}/${p.total}`;
				}
			});
			on("scan", (p) => {
				if (p.phase === "details" && p.total) Vue.set(state.scanProgress, p.deviceKey, { done: p.done, total: p.total });
				if (p.phase === "done") Vue.delete(state.scanProgress, p.deviceKey);
			});
			on("value", (v) => {
				const m = state.monitor.find((x) => x.id === v.id);
				if (!m) return;
				// Vue.set : value / lastUpdate peuvent être absents du JSON initial (non réactifs sinon)
				Vue.set(m, "value", v.value);
				Vue.set(m, "lastUpdate", v.t);
				if (m.status !== "cov-fallback") m.status = "ok";
				m.reads++;
				if (v.src === "cov") m.covNotifications++;
				Vue.set(m, "history", (m.history || []).concat([{ t: v.t, v: v.value, src: v.src }]).slice(-120));
			});
			on("pointError", (v) => {
				const m = state.monitor.find((x) => x.id === v.id);
				if (m && m.status !== "cov-fallback") {
					m.status = v.error === "stale" ? "stale" : "error";
					Vue.set(m, "lastError", v.error);
				}
			});
			on("write", () => store.loadAudit().catch(() => undefined));

			clearInterval(refreshTimer);
			refreshTimer = setInterval(() => {
				if (state.connected) store.loadMonitor().catch(() => undefined);
			}, 20000);
		},
	};

	return store;
}

/* ------------------------------ formatage ------------------------------ */
const UNIT_SHORT = {
	"degrees celsius": "°C",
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
};
export const unitShort = (u) => UNIT_SHORT[u] || u || "";

export function fmtValue(v, units) {
	if (v === undefined || v === null) return "—";
	if (typeof v === "boolean") return v ? "ACTIF" : "INACTIF";
	if (typeof v === "number") return (Math.round(v * 100) / 100).toLocaleString("fr-FR") + (units ? " " + unitShort(units) : "");
	return String(v);
}

export function ago(t) {
	if (!t) return "—";
	const s = Math.round((Date.now() - t) / 1000);
	if (s < 60) return s + " s";
	if (s < 3600) return Math.round(s / 60) + " min";
	return new Date(t).toLocaleTimeString("fr-FR");
}

export function pointIssues(p) {
	const t = [];
	if (p.readError) t.push(["crit", "illisible"]);
	if ((p.statusFlags && p.statusFlags.fault) || (p.reliability && p.reliability !== "no_fault_detected")) t.push(["crit", "défaut"]);
	if (p.outOfService || (p.statusFlags && p.statusFlags.outOfService)) t.push(["warn", "hors service"]);
	if (p.statusFlags && p.statusFlags.overridden) t.push(["warn", "forcé"]);
	if ((p.statusFlags && p.statusFlags.inAlarm) || (p.eventState && p.eventState !== "normal")) t.push(["warn", "alarme"]);
	return t;
}

export function sparkPath(history, w = 108, h = 22) {
	const pts = (history || []).filter((x) => typeof x.v === "number" || typeof x.v === "boolean").slice(-40);
	if (pts.length < 2) return "";
	const vs = pts.map((x) => +x.v);
	const min = Math.min(...vs);
	const r = Math.max(...vs) - min || 1;
	return vs.map((v, i) => `${i ? "L" : "M"}${((i / (vs.length - 1)) * w + 1).toFixed(1)},${(h - ((v - min) / r) * (h - 2)).toFixed(1)}`).join("");
}
