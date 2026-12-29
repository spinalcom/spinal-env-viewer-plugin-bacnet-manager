<template>
  <div class="bxa-tab bxa-discover">
    <div class="bxa-discover-grid">
      <!-- paramètres, en trois étapes -->
      <aside class="bxa-card bxa-steps">
        <div class="bxa-steps-body bxa-scroll">
          <!-- IP d'anciennes découvertes unicast restées muettes, resondées par l'organ -->
          <div class="bxa-followed" v-if="followed.answered.length || followed.silent.length">
            <div class="bxa-followed-head">
              <md-icon :class="followed.answered.length ? 'bxa-ok' : 'bxa-muted'">{{ followed.answered.length ? "notifications_active" : "hearing" }}</md-icon>
              <b v-if="followed.answered.length">{{ followed.answered.length }} IP répond(ent) maintenant</b>
              <span v-else>{{ followed.silent.length }} IP sans réponse surveillée(s) par l'organ</span>
            </div>
            <div v-for="e in followed.answered" :key="e.address" class="bxa-small">
              {{ e.address }} — <b>{{ e.answered.name || "(sans nom)" }}</b> #{{ e.answered.deviceId }} <span class="bxa-muted">· {{ e.network }} · {{ fmtDate(e.answered.at) }}</span>
            </div>
            <div class="bxa-row bxa-small">
              <button v-if="followed.answered.length" type="button" class="bxa-link" title="Mode unicast avec ces adresses : lancez ensuite « Découvrir » pour les créer" @click="prepareAnswered">Préparer leur découverte</button>
              <span class="bxa-muted" v-if="followed.answered.length && followed.silent.length">· {{ followed.silent.length }} toujours muette(s)</span>
              <span class="bxa-muted" v-else-if="!followed.answered.length">resondées toutes les 5 min · liste dans le rapport de commissioning</span>
            </div>
          </div>
          <h4 class="bxa-step"><span>1</span>Réseau Spinal</h4>
          <label class="bxa-label">
            <input class="bxa-input" v-model.trim="form.name" list="bxa-networks" placeholder="ex. GTB bâtiment A" :readonly="!!state.scope"
                   :title="state.scope ? 'Assistant ouvert depuis ce sous-réseau : les automates y seront créés' : ''" @change="restoreSettings" />
            <datalist id="bxa-networks"><option v-for="n in state.networks" :key="n.id" :value="n.name"></option></datalist>
            <span class="bxa-small" :class="existingNetwork ? 'bxa-info-text' : 'bxa-muted'">
              {{ existingNetwork ? `Réseau existant (${existingNetwork.devices} automate(s)) : les nouveaux y seront ajoutés` : form.name ? "Un nouveau réseau sera créé" : "Choisissez un réseau existant ou donnez un nouveau nom" }}
            </span>
            <span class="bxa-small bxa-muted" v-if="restored">Derniers réglages de ce réseau repris</span>
          </label>

          <h4 class="bxa-step bxa-mt"><span>2</span>Méthode</h4>
          <div class="bxa-methods">
            <label v-for="m in METHODS" :key="m.id" :class="{ on: form.mode === m.id }">
              <input type="radio" :value="m.id" v-model="form.mode" />
              <span><b>{{ m.label }}</b><small>{{ m.hint }}</small></span>
            </label>
          </div>

          <template v-if="form.mode === 'unicast'">
            <div class="bxa-targets-head">
              <span>Cibles <span class="bxa-muted">— une par ligne</span></span>
              <md-button class="md-dense" :disabled="importing || discovering" @click="$refs.excel.click()">
                <md-icon>file_upload</md-icon> {{ importing ? "Lecture…" : "Excel" }}
                <md-tooltip md-direction="top">Fichier .xlsx avec les colonnes « Address » et « Device ID » (Port et BBMD facultatifs). Vous pouvez aussi le déposer dans la zone de texte.</md-tooltip>
              </md-button>
              <input ref="excel" type="file" hidden :accept="EXCEL_ACCEPT" @change="onFile" />
            </div>
            <textarea rows="6" v-model="form.targets" :placeholder="TARGETS_HINT" :class="{ 'bxa-drop': dragging }"
                      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop"></textarea>
            <div class="bxa-small bxa-info-text" v-if="imported">{{ imported }}</div>
            <div class="bxa-small" :class="parsed.targets.length || !form.targets ? 'bxa-muted' : 'bxa-error'">
              {{ parsed.targets.length }} cible(s)<span v-if="bbmdCount"> dont {{ bbmdCount }} BBMD</span>
              <span v-if="!form.targets"> — IP, IP:port, plage (…20-40), réseau (/24), « bbmd IP »</span>
            </div>
            <ul class="bxa-errors" v-if="parsed.errors.length">
              <li v-for="(e, i) in parsed.errors.slice(0, 5)" :key="i">{{ e }}</li>
            </ul>
          </template>

          <details class="bxa-mt">
            <summary>Options du client BACnet <span class="bxa-muted" v-if="optionsSummary">— {{ optionsSummary }}</span></summary>
            <label class="bxa-label">Interface réseau <span class="bxa-muted">vide = toutes</span>
              <input class="bxa-input" v-model.trim="form.interface" placeholder="ex. eth0 ou 192.168.1.5" />
            </label>
            <div class="bxa-two">
              <label class="bxa-label">Port UDP<input class="bxa-input" type="number" v-model="form.port" /></label>
              <label class="bxa-label">Timeout APDU (ms)<input class="bxa-input" type="number" v-model="form.apduTimeout" /></label>
            </div>
            <label class="bxa-label" v-if="form.mode === 'broadcast'">Adresse de broadcast <span class="bxa-muted">vide = toutes les interfaces</span>
              <input class="bxa-input" v-model.trim="form.address" placeholder="ex. 192.168.1.255" />
            </label>
          </details>
        </div>

        <div class="bxa-steps-foot">
          <h4 class="bxa-step"><span>3</span>Lancer</h4>
          <div class="bxa-row">
            <md-button class="md-raised md-primary" :disabled="!canDiscover" @click="discover">
              <md-icon>wifi_tethering</md-icon> {{ discovering ? "Découverte…" : "Découvrir" }}
            </md-button>
            <md-button v-if="discovering" class="md-accent" @click="store.cancelDiscovery()">Arrêter</md-button>
          </div>
          <p class="bxa-small bxa-muted" v-if="blocker">{{ blocker }}</p>
        </div>
      </aside>

      <!-- résultats -->
      <section class="bxa-devices">
        <div class="bxa-status" :class="statusClass">
          <md-icon>{{ statusIcon }}</md-icon>
          <span>{{ d.message || "Choisissez une méthode puis « Découvrir ». La découverte est réalisée par l'organ sur son réseau." }}</span>
          <span class="bxa-spacer"></span>
          <span class="bxa-muted" v-if="discovering">{{ elapsed }} s</span>
          <md-button class="md-dense" v-if="d.state === STATES.created" @click="$emit('go', 'inventory')">Voir l'inventaire →</md-button>
          <md-button class="md-dense" v-if="finished" @click="store.resetDiscovery()">Effacer</md-button>
        </div>
        <div class="bxa-progress" v-if="discovering || d.state === STATES.creating"><div class="bxa-indeterminate"></div></div>

        <template v-if="d.devices.length">
          <div class="bxa-toolbar">
            <span class="bxa-show">
              <button v-for="v in VIEWS" :key="v.id" class="bxa-chip" :class="{ on: view === v.id }" :disabled="!counts[v.id] && view !== v.id" @click="view = v.id">
                {{ v.label }} {{ counts[v.id] }}
              </button>
            </span>
            <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (nom, IP, ID, constructeur)…" />
          </div>

          <div class="bxa-table-wrap">
            <table class="bxa-table">
              <thead>
                <tr>
                  <th><input type="checkbox" :checked="allChecked" :disabled="!creatable || !filtered.length" @change="toggleAll($event.target.checked)" /></th>
                  <th v-for="c in COLUMNS" :key="c.id" :class="[c.cls, 'bxa-sortable', { sorted: sort.key === c.id }]" @click="sortBy(c.id)"
                      :aria-sort="sort.key === c.id ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'">
                    {{ c.label }}<md-icon class="bxa-sort-icon">{{ sort.key === c.id && sort.dir < 0 ? "arrow_downward" : "arrow_upward" }}</md-icon>
                  </th>
                  <th>Spinal</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="x in filtered" :key="x._key" :class="{ sel: selected.includes(x._key), dim: !!known(x) }">
                  <td><input type="checkbox" :value="x._key" v-model="selected" :disabled="!creatable" /></td>
                  <td class="num"><b>{{ x.deviceId }}</b></td>
                  <td>{{ x.name || "(sans nom)" }}<br v-if="x.description" /><small>{{ x.description }}</small></td>
                  <td>{{ x.address }}<br v-if="sadr(x)" /><small v-if="sadr(x)">MS/TP {{ sadr(x) }}</small></td>
                  <td>{{ vendorLabel(x.vendorId) }}</td>
                  <td>
                    <span class="bxa-tag info" v-if="known(x)" :title="'Réseau ' + known(x)">déjà dans {{ known(x) }}</span>
                    <span class="bxa-tag ok" v-else>nouveau</span>
                  </td>
                </tr>
                <tr v-if="!filtered.length"><td colspan="6" class="bxa-muted bxa-none">Aucun automate ne correspond au filtre.</td></tr>
              </tbody>
            </table>
          </div>

          <div class="bxa-toolbar bxa-selbar">
            <span class="bxa-muted">{{ selected.length }} / {{ d.devices.length }} sélectionné(s)</span>
            <span class="bxa-spacer"></span>
            <md-button class="md-raised md-primary md-dense" :disabled="!selected.length || !creatable" @click="create">
              <md-icon>device_hub</md-icon> Créer dans « {{ d.network }} »
            </md-button>
          </div>
        </template>

        <div class="bxa-empty" v-else-if="!discovering">
          <md-icon class="md-size-2x">router</md-icon>
          <p>Les automates trouvés s'afficheront ici.<br />Ceux déjà présents dans le graphe sont signalés et désélectionnés.</p>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
import spinalExcelManager from "spinal-env-viewer-plugin-excel-manager-service";
import { parseTargets, excelToTargetLines, DISCOVER } from "./store";
import { vendorLabel } from "./vendors";
import { savedDiscovery, saveDiscovery } from "./prefs";

const TARGETS_HINT = "192.168.1.10\n192.168.1.11:47809  1001\n192.168.1.20-40\n10.0.5.0/24\nbbmd 10.0.0.1";
const DEFAULTS = { port: "47808", apduTimeout: "3000" };

/** adresse IPv4 comparable (10.0.0.9 avant 10.0.0.10) ; le reste tel quel */
function addressKey(address) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)(?::(\d+))?/.exec(String(address || ""));
  return m ? m.slice(1).map((n) => String(n || 0).padStart(5, "0")).join(".") : String(address || "");
}

export default {
  name: "DiscoverTab",
  props: { store: { type: Object, required: true } },
  data() {
    this.STATES = DISCOVER;
    this.TARGETS_HINT = TARGETS_HINT;
    this.EXCEL_ACCEPT = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    this.METHODS = [
      { id: "broadcast", label: "Broadcast", hint: "Who-Is sur toutes les interfaces réseau de l'organ" },
      { id: "unicast", label: "Liste d'adresses", hint: "Who-Is ciblé : IP, plages, BBMD, import Excel" },
    ];
    this.VIEWS = [
      { id: "all", label: "Tous" },
      { id: "new", label: "Nouveaux" },
      { id: "known", label: "Déjà dans Spinal" },
    ];
    this.COLUMNS = [
      { id: "deviceId", label: "Device ID", cls: "num" },
      { id: "name", label: "Nom" },
      { id: "address", label: "Adresse" },
      { id: "vendor", label: "Constructeur" },
    ];
    const ctx = this.store.params();
    const name = (ctx.networkInfo && ctx.networkInfo.name) || "";
    const saved = savedDiscovery(name);
    return {
      state: this.store.state,
      form: Object.assign({ name, mode: "broadcast", targets: "", interface: "", port: DEFAULTS.port, apduTimeout: DEFAULTS.apduTimeout, address: "" }, saved),
      restored: !!saved,
      filter: "",
      view: "all",
      sort: { key: "deviceId", dir: 1 },
      selected: [],
      now: Date.now(),
      importing: false,
      imported: "",
      dragging: false,
    };
  },
  computed: {
    /** IP suivies par l'organ (hors celles déjà créées dans Spinal) */
    followed() {
      const list = this.store.unansweredList();
      return { answered: list.filter((e) => e.status === "answered"), silent: list.filter((e) => e.status === "silent") };
    },
    d() {
      return this.state.discovery;
    },
    discovering() {
      return this.d.state === DISCOVER.discovering;
    },
    finished() {
      return [DISCOVER.discovered, DISCOVER.created, DISCOVER.timeout, DISCOVER.error, DISCOVER.cancelled].includes(this.d.state);
    },
    creatable() {
      return this.d.state === DISCOVER.discovered;
    },
    parsed() {
      return parseTargets(this.form.targets);
    },
    bbmdCount() {
      return this.parsed.targets.filter((t) => t.process === "bbmd").length;
    },
    existingNetwork() {
      const name = this.form.name.toLowerCase();
      return this.state.networks.find((n) => n.name.toLowerCase() === name);
    },
    canDiscover() {
      if (this.discovering || this.d.state === DISCOVER.creating || !this.form.name) return false;
      return this.form.mode === "broadcast" || this.parsed.targets.length > 0;
    },
    knownIndex() {
      const map = new Map();
      for (const x of this.state.knownDevices) map.set(Number(x.deviceId), x.networkName);
      return map;
    },
    counts() {
      const known = this.d.devices.filter((x) => this.known(x)).length;
      return { all: this.d.devices.length, new: this.d.devices.length - known, known };
    },
    filtered() {
      const f = this.filter.toLowerCase();
      const { key, dir } = this.sort;
      const value = (x) =>
        key === "deviceId" ? Number(x.deviceId) : key === "address" ? addressKey(x.address) : key === "vendor" ? vendorLabel(x.vendorId).toLowerCase() : String(x.name || "").toLowerCase();
      return this.d.devices
        .filter((x) => this.view === "all" || (this.view === "known") === !!this.known(x))
        .filter((x) => !f || [x.name, x.address, x.deviceId, x.description, vendorLabel(x.vendorId)].join(" ").toLowerCase().includes(f))
        .map((x) => ({ x, v: value(x) }))
        .sort((a, b) => (a.v < b.v ? -dir : a.v > b.v ? dir : Number(a.x.deviceId) - Number(b.x.deviceId)))
        .map((e) => e.x);
    },
    optionsSummary() {
      const parts = [];
      if (this.form.interface) parts.push(this.form.interface);
      if (String(this.form.port) !== DEFAULTS.port) parts.push("port " + this.form.port);
      if (String(this.form.apduTimeout) !== DEFAULTS.apduTimeout) parts.push(this.form.apduTimeout + " ms");
      if (this.form.mode === "broadcast" && this.form.address) parts.push(this.form.address);
      return parts.join(", ");
    },
    blocker() {
      if (this.discovering || this.d.state === DISCOVER.creating) return "";
      if (!this.form.name) return "Donnez un nom de réseau (étape 1).";
      if (this.form.mode === "unicast" && !this.parsed.targets.length) return "Ajoutez au moins une cible (étape 2).";
      return "";
    },
    allChecked() {
      return this.filtered.length > 0 && this.filtered.every((x) => this.selected.includes(x._key));
    },
    elapsed() {
      return this.d.startedAt ? Math.max(0, Math.round((this.now - this.d.startedAt) / 1000)) : 0;
    },
    statusClass() {
      if (this.d.state === DISCOVER.created || (this.d.state === DISCOVER.discovered && this.d.devices.length)) return "ok";
      if ([DISCOVER.timeout, DISCOVER.cancelled].includes(this.d.state)) return "warn";
      if (this.d.state === DISCOVER.error) return "crit";
      return "";
    },
    statusIcon() {
      return { ok: "check_circle", warn: "warning", crit: "error" }[this.statusClass] || (this.discovering ? "wifi_tethering" : "info");
    },
  },
  watch: {
    // l'onglet est créé avant l'ouverture du panneau : on reprend le réseau sélectionné à chaque ouverture
    "state.loading"(loading) {
      const ctx = this.store.params();
      if (loading || this.prefilledFor === ctx) return;
      this.prefilledFor = ctx;
      if (ctx.networkInfo && ctx.networkInfo.name) {
        this.form.name = ctx.networkInfo.name;
        this.restoreSettings();
      }
    },
    // par défaut on ne sélectionne que les automates absents du graphe
    "d.devices"(list) {
      this.selected = list.filter((x) => !this.known(x)).map((x) => x._key);
      if (!list.length) this.view = "all";
    },
    discovering: {
      immediate: true,
      handler(on) {
        clearInterval(this.timer);
        if (on) this.timer = setInterval(() => (this.now = Date.now()), 1000);
      },
    },
  },
  beforeDestroy() {
    clearInterval(this.timer);
  },
  methods: {
    vendorLabel,
    known(x) {
      return this.knownIndex.get(Number(x.deviceId));
    },
    sadr(x) {
      const s = x.SADR || x.sadr;
      if (!s || typeof s !== "object") return "";
      return `${s.net}:${Array.isArray(s.adr) ? s.adr.join(".") : s.adr}`;
    },
    sortBy(key) {
      this.sort = { key, dir: this.sort.key === key ? -this.sort.dir : 1 };
    },
    /** reprend les derniers réglages utilisés pour ce réseau, s'il y en a */
    fmtDate(t) {
      return t ? new Date(t).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
    },
    /** remplit le formulaire (unicast) avec les IP qui répondent maintenant : l'utilisateur lance « Découvrir » */
    prepareAnswered() {
      const list = this.followed.answered;
      if (!list.length) return;
      const network = list[0].network;
      if (network && !this.state.scope) this.form.name = network;
      this.form.mode = "unicast";
      this.form.targets = list.filter((e) => !network || e.network === network).map((e) => `${e.address} ${e.answered.deviceId}`).join("\n");
      if (list[0].settings) {
        this.form.port = list[0].settings.port || this.form.port;
        this.form.apduTimeout = list[0].settings.apduTimeout || this.form.apduTimeout;
        if (list[0].settings.interface) this.form.interface = list[0].settings.interface;
      }
      this.store.notify("Adresses reprises en mode unicast : lancez « Découvrir » pour créer les automates");
    },
    restoreSettings() {
      const saved = savedDiscovery(this.form.name);
      this.restored = !!saved;
      if (saved) Object.assign(this.form, saved);
    },
    toggleAll(on) {
      const keys = this.filtered.map((x) => x._key);
      this.selected = on ? Array.from(new Set(this.selected.concat(keys))) : this.selected.filter((k) => !keys.includes(k));
    },
    discover() {
      const broadcast = this.form.mode === "broadcast";
      const network = {
        name: this.form.name,
        discoveryMode: broadcast ? "broadcast" : "unicast",
        useBroadcast: broadcast,
        interface: this.form.interface,
        port: String(this.form.port || "47808"),
        apduTimeout: String(this.form.apduTimeout || "3000"),
        address: broadcast ? this.form.address || "255.255.255.255" : "255.255.255.255",
        ips: broadcast ? [] : this.parsed.targets.map((t, id) => Object.assign({ id }, t)),
      };
      saveDiscovery(this.form.name, this.form);
      this.restored = false;
      this.now = Date.now();
      this.store.run(() => this.store.discover(network));
    },
    onFile(event) {
      const file = event.target.files && event.target.files[0];
      event.target.value = ""; // permet de réimporter le même fichier
      if (file) this.importExcel(file);
    },
    onDrop(event) {
      this.dragging = false;
      const file = event.dataTransfer && event.dataTransfer.files[0];
      if (file) this.importExcel(file);
    },
    async importExcel(file) {
      if (!/\.xlsx$/i.test(file.name)) {
        this.store.notify(`« ${file.name} » : seul le format .xlsx est pris en charge`, true);
        return;
      }
      this.importing = true;
      this.imported = "";
      try {
        const sheets = await spinalExcelManager.convertExcelToJson(file);
        const { lines, used, ignored } = excelToTargetLines(sheets);
        if (!lines.length) {
          this.store.notify(`« ${file.name} » : aucune colonne « Address » trouvée`, true);
          return;
        }
        this.form.mode = "unicast";
        this.form.targets = lines.join("\n");
        this.imported = `${lines.length} ligne(s) importée(s) de « ${file.name} » : ${used.join(", ")}` +
          (ignored.length ? ` — feuille(s) ignorée(s) : ${ignored.join(", ")}` : "");
      } catch (e) {
        this.store.notify(`Lecture de « ${file.name} » impossible : ${e.message || e}`, true);
      } finally {
        this.importing = false;
      }
    },
    create() {
      const keys = new Set(this.selected);
      const devices = this.d.devices.filter((x) => keys.has(x._key));
      this.store.run(() => this.store.createDevices(devices));
    },
  },
};
</script>

<style>
.bxa-discover-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 300px 1fr; gap: 10px; }
.bxa-discover-grid > aside { min-height: 0; }
.bxa-steps { display: flex; flex-direction: column; padding: 0; }
.bxa-steps-body { flex: 1; padding: 10px 12px; }
.bxa-steps-foot { flex: 0 0 auto; padding: 8px 12px 10px; border-top: 1px solid var(--bxa-line); }
.bxa-steps-foot .bxa-row .md-button:first-child { margin-left: 0; }
.bxa-steps-foot p { margin: 4px 0 0; }
.bxa-card h4.bxa-step { display: flex; align-items: center; gap: 6px; margin: 0 0 4px; }
.bxa-step > span { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%;
  background: var(--bxa-accent); color: #fff; font-size: 11px; font-weight: 600; }
.bxa-followed { border: 1px solid var(--bxa-line); border-radius: 6px; padding: 6px 8px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 3px; }
.bxa-followed-head { display: flex; align-items: center; gap: 6px; font-size: 13px; }
.bxa-followed-head .md-icon { font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; }
.bxa-targets-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; margin: 4px 0 2px; }
.bxa-targets-head .md-button { margin: 0; min-width: 0; }
.bxa-discover textarea { width: 100%; box-sizing: border-box; }
.bxa-discover details summary { cursor: pointer; font-size: 12px; }
.bxa-show { display: inline-flex; flex-wrap: wrap; gap: 0; }
.bxa-table th.bxa-sortable { cursor: pointer; user-select: none; }
.bxa-table th.bxa-sortable:hover, .bxa-table th.sorted { color: inherit; }
.bxa-sort-icon { font-size: 14px !important; width: 14px; min-width: 14px; height: 14px; margin: 0 0 0 2px; opacity: 0; vertical-align: -2px; }
.bxa-table th.sorted .bxa-sort-icon { opacity: 1; }
.bxa-table th.bxa-sortable:hover .bxa-sort-icon { opacity: 0.5; }
.bxa-none { text-align: center; padding: 14px !important; }
.bxa-devices { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.bxa-methods { display: grid; grid-template-columns: 1fr; gap: 6px; margin-bottom: 6px; }
.bxa-methods label { display: flex; gap: 6px; align-items: flex-start; padding: 6px; border: 1px solid var(--bxa-line); border-radius: 6px; cursor: pointer; }
.bxa-methods label.on { border-color: var(--bxa-accent); background: rgba(68, 138, 255, 0.1); }
.bxa-methods small { display: block; color: var(--bxa-muted); font-size: 11px; }
.bxa-errors { margin: 4px 0; padding-left: 18px; color: var(--bxa-warn); font-size: 11px; }
.bxa-info-text { color: var(--bxa-info); }
.bxa-discover textarea.bxa-drop { border-color: var(--bxa-accent); background: rgba(68, 138, 255, 0.08); }
.bxa-status { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--bxa-line); border-radius: 6px; flex: 0 0 auto; }
.bxa-status .md-button { margin: 0; }
.bxa-status .md-icon { font-size: 20px !important; width: 20px; min-width: 20px; height: 20px; margin: 0; }
.bxa-status.ok .md-icon { color: var(--bxa-ok); }
.bxa-status.warn .md-icon { color: var(--bxa-warn); }
.bxa-status.crit .md-icon { color: var(--bxa-crit); }
@media (max-width: 860px) { .bxa-discover-grid { grid-template-columns: 1fr; overflow: auto; } }
</style>
