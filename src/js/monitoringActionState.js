export function isListenerMonitored(listenerModel) {
  return Boolean(
    listenerModel &&
    listenerModel !== -1 &&
    listenerModel.monitored &&
    listenerModel.monitored.get()
  );
}

export function getMonitoringActionState(listenerModel, profile) {
  const monitored = isListenerMonitored(listenerModel);
  const hasProfile = Boolean(profile && profile !== -1);

  return {
    startDisabled: !hasProfile || monitored,
    restartDisabled: !hasProfile || !monitored,
    // Stopping an existing listener does not require its profile.
    stopDisabled: !monitored,
  };
}
