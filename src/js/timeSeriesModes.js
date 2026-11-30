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
