/* Portée de l'assistant : tout l'organ, ou le seul sous-réseau depuis lequel il a été ouvert (sans dépendance : testable hors Studio). */

/** sous-réseau d'ouverture ({ id, name }), ou null si l'assistant est ouvert depuis l'organ */
export function scopeOf(networkInfo) {
  if (!networkInfo || (!networkInfo.id && !networkInfo.name)) return null;
  return { id: networkInfo.id || "", name: networkInfo.name || "" };
}

/** réseaux à afficher : tous, ou seulement celui de la portée (par id ; par nom si l'id est inconnu) */
export function networksInScope(networks, scope) {
  if (!scope) return networks;
  return networks.filter((n) => (scope.id ? n.id === scope.id : n.name === scope.name));
}
