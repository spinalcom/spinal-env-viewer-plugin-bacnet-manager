/* Constructeurs BACnet courants (identifiants attribués par l'ASHRAE). Les autres s'affichent « #id ». */

const VENDORS = {
  2: "Trane",
  5: "Johnson Controls",
  7: "Siemens",
  8: "Delta Controls",
  10: "Schneider Electric",
  17: "Honeywell",
  24: "Automated Logic",
  28: "KMC Controls",
  35: "Reliable Controls",
  36: "Tridium",
  300: "Swegon",
};

/** nom du constructeur, ou "" s'il n'est pas dans la liste */
export function vendorName(id) {
  return id == null || id === "" ? "" : VENDORS[Number(id)] || "";
}

/** libellé affiché : « Siemens (7) », « #412 », ou "" sans identifiant */
export function vendorLabel(id) {
  if (id == null || id === "") return "";
  const name = vendorName(id);
  return name ? `${name} (${id})` : `#${id}`;
}
