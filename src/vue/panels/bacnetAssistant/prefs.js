/* Préférences de l'assistant retenues d'une ouverture à l'autre (localStorage du navigateur). */

export const TIME_SERIES = [
  { value: "all", label: "Tout enregistrer" },
  { value: "onChange", label: "Sur changement" },
  { value: "none", label: "Ne pas enregistrer" },
];

const TIME_SERIES_KEY = "bacnetAssistant.timeSeries";
const TAB_KEY = "bacnetAssistant.tab";
const COLLAPSED_KEY = "bacnetAssistant.collapsedNetworks";

function read(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}
function write(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (e) {
    /* stockage indisponible : la valeur vaut pour cette session */
  }
}

/** seuils de variation de l'historique proposés (mode « Sur changement », valeurs analogiques) */
export const DEADBANDS = [
  { value: "", label: "aucun" },
  { value: "0.1", label: "0,1" },
  { value: "0.5", label: "0,5" },
  { value: "1", label: "1" },
  { value: "1%", label: "1 %" },
  { value: "2%", label: "2 %" },
  { value: "5%", label: "5 %" },
];
export const DEADBAND_HELP = "Une valeur analogique n'est enregistrée que si elle s'écarte d'au moins ce seuil de la dernière valeur enregistrée (dans l'unité du point, ou en %). La valeur affichée, elle, suit toujours.";

/** historique choisi en dernier (« Sur changement » par défaut) */
export function savedTimeSeries() {
  const value = read(TIME_SERIES_KEY);
  return TIME_SERIES.some((o) => o.value === value) ? value : "onChange";
}
export function saveTimeSeries(value) {
  write(TIME_SERIES_KEY, value);
}
/** historique en abrégé (à côté de l'état de supervision) */
const TIME_SERIES_SHORT = { all: "tout enregistré", onChange: "sur changement", none: "sans historique" };
export function timeSeriesShort(value) {
  return TIME_SERIES_SHORT[value] || timeSeriesLabel(value);
}

/** indicateurs réglables par automate (l'organ les applique à chaud) */
export const INDICATORS = [
  { kind: "bacnet", short: "BACnet", label: "Communication BACnet", help: "Communication BACnet : statut, taux de réussite, temps de réponse, dernier échange" },
  { kind: "ping", short: "Ping", label: "Ping réseau", help: "Ping réseau (ICMP) : joignabilité et temps de réponse" },
];

export function timeSeriesLabel(value) {
  return (TIME_SERIES.find((o) => o.value === value) || {}).label || value;
}

export function savedTab() {
  return read(TAB_KEY);
}
export function saveTab(value) {
  write(TAB_KEY, value);
}

/** réseaux repliés dans la liste des automates : { [id du réseau]: true } */
export function savedCollapsed() {
  try {
    const ids = JSON.parse(read(COLLAPSED_KEY) || "[]");
    return Array.isArray(ids) ? Object.fromEntries(ids.map((id) => [id, true])) : {};
  } catch (e) {
    return {};
  }
}
export function saveCollapsed(collapsed) {
  write(COLLAPSED_KEY, JSON.stringify(Object.keys(collapsed).filter((id) => collapsed[id])));
}

/** derniers réglages de découverte, par nom de réseau (casse ignorée) */
const DISCOVERY_KEY = "bacnetAssistant.discovery";
const DISCOVERY_FIELDS = ["mode", "targets", "interface", "port", "apduTimeout", "address"];
const DISCOVERY_MAX = 30;

function readDiscovery() {
  try {
    const all = JSON.parse(read(DISCOVERY_KEY) || "{}");
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch (e) {
    return {};
  }
}
export function savedDiscovery(networkName) {
  const key = String(networkName || "").trim().toLowerCase();
  const saved = key && readDiscovery()[key];
  if (!saved || typeof saved !== "object") return null;
  const out = {};
  for (const f of DISCOVERY_FIELDS) if (typeof saved[f] === "string") out[f] = saved[f];
  return out;
}
export function saveDiscovery(networkName, form) {
  const key = String(networkName || "").trim().toLowerCase();
  if (!key) return;
  const all = readDiscovery();
  delete all[key];
  all[key] = Object.fromEntries(DISCOVERY_FIELDS.map((f) => [f, String(form[f] == null ? "" : form[f])]));
  const keys = Object.keys(all); // ordre d'insertion : les plus anciens d'abord
  for (const k of keys.slice(0, Math.max(0, keys.length - DISCOVERY_MAX))) delete all[k];
  write(DISCOVERY_KEY, JSON.stringify(all));
}
