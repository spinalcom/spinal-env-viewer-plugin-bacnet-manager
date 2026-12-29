/* Cibles de découverte unicast : saisie libre et import Excel (sans dépendance : testable hors Studio). */
/* ------------------------------------------------------ cibles unicast */

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const MAX_TARGETS = 1024;

function ipToInt(ip) {
	const m = IPV4.exec(ip);
	if (!m || m.slice(1).some((x) => Number(x) > 255)) return null;
	return m.slice(1).reduce((acc, x) => acc * 256 + Number(x), 0);
}
const intToIp = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join(".");

/**
 * Lit une liste de cibles, une par ligne (colonnes séparées par espace, tabulation, « ; » ou « , ») :
 *   192.168.1.10                 adresse seule
 *   192.168.1.10:47809 1001      port et deviceId
 *   192.168.1.10-40              plage sur le dernier octet
 *   10.0.5.0/24                  sous-réseau (adresses hôtes)
 *   bbmd 10.0.0.1                enregistrement auprès d'un BBMD
 * Un copier-coller depuis Excel (adresse, deviceId) fonctionne tel quel.
 */
export function parseTargets(text) {
	const targets = [];
	const errors = [];
	for (const raw of String(text || "").split(/\r?\n/)) {
		const line = raw.replace(/#.*/, "").trim();
		if (!line) continue;
		const cols = line.split(/[\s;,]+/).filter(Boolean);
		let process = "unicast";
		const i = cols.findIndex((c) => c.toLowerCase() === "bbmd");
		if (i >= 0) {
			process = "bbmd";
			cols.splice(i, 1);
		}
		if (!cols.length) {
			errors.push(`${line} : adresse manquante`);
			continue;
		}
		const [spec, deviceId = ""] = cols;
		if (deviceId && !/^\d+$/.test(deviceId)) {
			errors.push(`${line} : deviceId invalide`);
			continue;
		}
		const [host, port] = spec.split(":");
		if (port !== undefined && !/^\d+$/.test(port)) {
			errors.push(`${line} : port invalide`);
			continue;
		}
		const suffix = port ? ":" + port : "";
		let addresses = [];
		const range = /^(\d+\.\d+\.\d+\.)(\d+)-(\d+)$/.exec(host);
		const cidr = /^([\d.]+)\/(\d+)$/.exec(host);
		if (range) {
			const [from, to] = [Number(range[2]), Number(range[3])];
			if (from > to || to > 255 || ipToInt(range[1] + from) === null) {
				errors.push(`${line} : plage invalide`);
				continue;
			}
			for (let n = from; n <= to; n++) addresses.push(range[1] + n);
		} else if (cidr) {
			const base = ipToInt(cidr[1]);
			const bits = Number(cidr[2]);
			if (base === null || bits < 16 || bits > 32) {
				errors.push(`${line} : sous-réseau invalide (/16 à /32)`);
				continue;
			}
			const size = 2 ** (32 - bits);
			const start = base - (base % size);
			const count = Math.min(size <= 2 ? size : size - 2, MAX_TARGETS + 1);
			addresses = Array.from({ length: count }, (_, k) => intToIp(start + (size <= 2 ? k : k + 1)));
		} else if (ipToInt(host) !== null || (/^[a-z0-9.-]+$/i.test(host) && /[a-z]/i.test(host))) {
			addresses = [host];
		} else {
			errors.push(`${line} : adresse invalide`);
			continue;
		}
		if (addresses.length > 1 && deviceId) errors.push(`${line} : deviceId ignoré pour une plage`);
		// `range` : adresse issue d'une plage / d'un sous-réseau, que l'organ ne suit pas si elle reste muette
		for (const a of addresses) targets.push(addresses.length > 1 ? { address: a + suffix, deviceId: "", process, range: true } : { address: a + suffix, deviceId, process });
	}
	if (targets.length > MAX_TARGETS) {
		errors.push(`Trop de cibles (${targets.length}) : maximum ${MAX_TARGETS}`);
		targets.length = MAX_TARGETS;
	}
	return { targets, errors };
}

/* ------------------------------------------------------------ import Excel */
const normKey = (k) =>
	String(k)
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");
const COLUMNS = {
	address: ["address", "adresse", "ip", "ipaddress", "adresseip", "addressip", "host"],
	deviceId: ["deviceid", "device", "deviceinstance", "instance", "id", "bacnetid", "iddevice"],
	port: ["port", "udpport"],
	process: ["process", "mode", "type", "bbmd"],
};
const cellText = (v) => {
	if (v == null) return "";
	if (typeof v === "object") v = v.text != null ? v.text : v.result != null ? v.result : v.richText ? v.richText.map((r) => r.text).join("") : "";
	return String(v).trim();
};

/**
 * Convertit le résultat de convertExcelToJson ({ feuille: [ { colonne: valeur } ] })
 * en lignes au format du champ « Cibles » : « IP[:port] [deviceId] [bbmd] ».
 * Colonnes reconnues (casse, espaces et accents ignorés) : Address/Adresse/IP,
 * Device ID/Instance, Port, Process/Mode (valeur « bbmd »).
 */
export function excelToTargetLines(sheets) {
	const lines = [];
	const used = [];
	const ignored = [];
	for (const [sheet, rows] of Object.entries(sheets || {})) {
		if (!Array.isArray(rows) || !rows.length) continue;
		const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r || {}))));
		const col = {};
		for (const [field, names] of Object.entries(COLUMNS)) col[field] = keys.find((k) => names.includes(normKey(k)));
		if (!col.address) {
			ignored.push(sheet);
			continue;
		}
		let n = 0;
		for (const row of rows) {
			let address = cellText(row[col.address]);
			if (!address) continue;
			const port = col.port ? cellText(row[col.port]) : "";
			if (port && !address.includes(":")) address += ":" + port;
			const deviceId = col.deviceId ? cellText(row[col.deviceId]) : "";
			const bbmd = col.process && /bbmd/i.test(cellText(row[col.process]));
			lines.push([address, deviceId, bbmd ? "bbmd" : ""].filter(Boolean).join(" "));
			n++;
		}
		if (n) used.push(`${sheet} (${n})`);
	}
	return { lines, used, ignored };
}
