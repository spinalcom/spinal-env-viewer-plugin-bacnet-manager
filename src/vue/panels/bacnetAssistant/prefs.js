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
