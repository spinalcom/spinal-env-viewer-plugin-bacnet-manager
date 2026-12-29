/*
 * Surveillance d'une demande « lire les objets » (sans dépendance : testable hors Studio).
 *
 * Un onglet en arrière-plan ou très occupé voit ses minuteries ralenties par le navigateur : les nouvelles
 * de l'organ (battement de cœur toutes les 30 s) arrivent alors en retard. Si la minuterie de surveillance
 * elle-même a pris du retard, on ne juge pas sur ces données périmées : le délai repart de zéro.
 */
export const READ_WATCH = {
	tickMs: 5000,
	/** organ récent : battement de cœur toutes les 30 s sur les demandes en file ou en cours */
	stallHeartbeatMs: 150 * 1000,
	/** organ sans battement de cœur (ancienne version) */
	stallWaitMs: 3 * 60 * 1000,
	stallRunningMs: 5 * 60 * 1000,
	maxMs: 45 * 60 * 1000,
};

export const STALL_REASONS = {
	heartbeat: "l'organ ne donne plus de nouvelles : vérifiez qu'il est démarré",
	wait: "l'organ n'a pas pris en charge la demande : est-il démarré ?",
	running: "l'organ ne donne plus de nouvelles de la lecture : vérifiez l'organ et le service BACnet",
	max: "lecture trop longue, abandonnée",
};

export function createReadWatch(options = {}) {
	const o = Object.assign({}, READ_WATCH, options);
	const now = o.now || (() => Date.now());
	const startedAt = now();
	let lastChangeAt = startedAt;
	let lastTickAt = startedAt;
	let signature = null;
	return {
		/** à chaque nouvelle de la demande ; seul un changement réel compte */
		changed(sig) {
			if (sig === signature) return;
			signature = sig;
			lastChangeAt = now();
		},
		/** minuterie de surveillance ; renvoie le motif d'abandon (clé de STALL_REASONS) ou "" */
		tick({ hasHeartbeat, waiting }) {
			const t = now();
			const gap = t - lastTickAt;
			lastTickAt = t;
			if (t - startedAt > o.maxMs) return "max";
			// minuterie en retard (onglet en arrière-plan, navigateur occupé) : les nouvelles reçues sont périmées
			if (gap > o.tickMs * 3) {
				lastChangeAt = t;
				return "";
			}
			const idle = t - lastChangeAt;
			if (hasHeartbeat) return idle > o.stallHeartbeatMs ? "heartbeat" : "";
			if (waiting) return idle > o.stallWaitMs ? "wait" : "";
			return idle > o.stallRunningMs ? "running" : "";
		},
	};
}
