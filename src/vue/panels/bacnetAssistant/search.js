/*
 * Recherche des champs de filtre : texte contenu, ou expression régulière.
 * Casse et accents ignorés dans les deux cas, comme dans les règles de supervision.
 */

/** recherche vide */
export const newSearch = () => ({ text: "", regex: false });

const clean = (v) =>
	String(v === undefined || v === null ? "" : v)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");

function compile(text) {
	// pas de toLowerCase sur le motif : \D, \S, \W changeraient de sens
	return new RegExp(clean(text), "i");
}

/** message d'erreur de l'expression régulière, "" si elle est valide (ou si c'est un texte) */
export function searchError(search) {
	if (!search || !search.regex || !search.text.trim()) return "";
	try {
		compile(search.text.trim());
		return "";
	} catch (e) {
		return e.message || String(e);
	}
}

/**
 * Fonction (...champs) => boolean.
 * Texte : cherché dans l'ensemble des champs. Regex : essayée champ par champ, pour que ^ et $ désignent le début et la fin d'un nom.
 * Expression invalide : rien ne correspond, pour qu'une action groupée ne porte pas sur toute la liste.
 */
export function matcher(search) {
	const text = search ? search.text.trim() : "";
	if (!text) return () => true;
	if (!search.regex) {
		const q = clean(text).toLowerCase();
		return (...fields) => clean(fields.map((f) => (f === undefined || f === null ? "" : f)).join(" ")).toLowerCase().includes(q);
	}
	let regex;
	try {
		regex = compile(text);
	} catch (e) {
		return () => false;
	}
	return (...fields) => fields.some((f) => f !== undefined && f !== null && f !== "" && regex.test(clean(f)));
}
