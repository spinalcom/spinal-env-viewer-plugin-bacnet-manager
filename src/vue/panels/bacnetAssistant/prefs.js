/* Préférences de l'assistant retenues d'une ouverture à l'autre (localStorage du navigateur). */

export const TIME_SERIES = [
  { value: "all", label: "Tout enregistrer" },
  { value: "onChange", label: "Sur changement" },
  { value: "none", label: "Ne pas enregistrer" },
];

const TIME_SERIES_KEY = "bacnetAssistant.timeSeries";
const TAB_KEY = "bacnetAssistant.tab";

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
export function timeSeriesLabel(value) {
  return (TIME_SERIES.find((o) => o.value === value) || {}).label || value;
}

export function savedTab() {
  return read(TAB_KEY);
}
export function saveTab(value) {
  write(TAB_KEY, value);
}
