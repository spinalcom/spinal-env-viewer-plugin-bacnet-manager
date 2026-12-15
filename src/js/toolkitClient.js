/*
 * Client de l'assistant d'intégration BACnet (spinal-bacnet-toolkit).
 * L'URL et le jeton sont mémorisés par navigateur (localStorage), par organ.
 */
const STORAGE_KEY = "spinal-bacnet-toolkit";

function readAll() {
   try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
   } catch (error) {
      return {};
   }
}

export function getToolkitConfig(organName) {
   const all = readAll();
   return all[organName || "default"] || { url: "", token: "" };
}

export function saveToolkitConfig(organName, config) {
   const all = readAll();
   all[organName || "default"] = { url: (config.url || "").replace(/\/+$/, ""), token: config.token || "" };
   try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
   } catch (error) {
      /* stockage indisponible : la config reste en mémoire pour la session */
   }
}

export function toolkitUiUrl(config) {
   if (!config || !config.url) return "";
   return config.token ? `${config.url}/?token=${encodeURIComponent(config.token)}` : `${config.url}/`;
}

export async function toolkitFetch(config, path, options = {}) {
   if (!config || !config.url) throw new Error("Adresse de l'assistant BACnet non configurée");
   const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
   if (config.token) headers.Authorization = `Bearer ${config.token}`;
   const res = await fetch(`${config.url}${path}`, Object.assign({}, options, { headers }));
   const data = await res.json().catch(() => ({}));
   if (!res.ok) throw new Error(data.error || res.statusText);
   return data;
}

/**
 * Convertit les automates de l'assistant en lignes « unicast » du panneau de découverte Spinal
 * (adresse + deviceId), pour créer le réseau dans le graphe avec le processus existant.
 */
export async function getDevicesAsUnicastTargets(config, filter = {}) {
   const devices = await toolkitFetch(config, "/api/devices");
   return devices
      .filter((d) => !filter.onlyScanned || (d.points || 0) > 0)
      .filter((d) => !filter.onlyReachable || !d.enrichError)
      .filter((d) => !d.sadr) // les automates routés (MS/TP) passent par la découverte broadcast du réseau
      .sort((a, b) => a.deviceId - b.deviceId)
      .map((d, index) => ({ id: index, process: "unicast", address: d.port ? `${d.address}:${d.port}` : d.address, deviceId: String(d.deviceId), name: d.name }));
}
