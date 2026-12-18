export const TIME_SERIES_MODES = Object.freeze({
  all: "all",
  onChange: "onChange",
  none: "none",
});

export const TIME_SERIES_VALUES = Object.freeze({
  [TIME_SERIES_MODES.all]: true,
  [TIME_SERIES_MODES.onChange]: "onChange",
  [TIME_SERIES_MODES.none]: false,
});

export const TIME_SERIES_OPTIONS = Object.freeze([
  {
    value: TIME_SERIES_MODES.all,
    label: "Save all",
  },
  {
    value: TIME_SERIES_MODES.onChange,
    label: "On value change",
  },
  {
    value: TIME_SERIES_MODES.none,
    label: "Do not save",
  },
]);

export function getTimeSeriesMode(value) {
  if (value === true || value === TIME_SERIES_MODES.all) {
    return TIME_SERIES_MODES.all;
  }

  if (value === TIME_SERIES_MODES.onChange) {
    return TIME_SERIES_MODES.onChange;
  }

  return TIME_SERIES_MODES.none;
}

/**
 * Écrit le mode d'historique sur le modèle de supervision (listener).
 * `saveTimeSeries` est créé booléen (false) par SpinalListenerModel : y écrire "onChange" le convertirait
 * en true (« tout enregistrer »). Quand le type change (booléen <-> texte), l'attribut est remplacé.
 */
export function setListenerTimeSeries(listener, mode) {
  if (!listener || listener === -1) return;
  const value = TIME_SERIES_VALUES[getTimeSeriesMode(mode)];
  const current = listener.saveTimeSeries;
  if (!current) listener.add_attr({ saveTimeSeries: value });
  else if (typeof current.get() === typeof value) current.set(value);
  else listener.mod_attr("saveTimeSeries", value);
}
