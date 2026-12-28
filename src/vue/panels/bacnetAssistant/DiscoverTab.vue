<template>
  <div class="bxa-tab bxa-discover">
    <div class="bxa-discover-grid">
      <!-- paramètres -->
      <aside class="bxa-card bxa-scroll">
        <label class="bxa-label">Réseau Spinal
          <input class="bxa-input" v-model.trim="form.name" list="bxa-networks" placeholder="ex. GTB bâtiment A" :readonly="!!state.scope" :title="state.scope ? 'Assistant ouvert depuis ce sous-réseau : les automates y seront créés' : ''" />
          <datalist id="bxa-networks"><option v-for="n in state.networks" :key="n.id" :value="n.name"></option></datalist>
          <span class="bxa-small" :class="existingNetwork ? 'bxa-info-text' : 'bxa-muted'">
            {{ existingNetwork ? `Réseau existant (${existingNetwork.devices} automate(s)) : les nouveaux y seront ajoutés` : "Un nouveau réseau sera créé" }}
          </span>
        </label>

        <h4 class="bxa-mt">Méthode</h4>
        <div class="bxa-methods">
          <label v-for="m in METHODS" :key="m.id" :class="{ on: form.mode === m.id }">
            <input type="radio" :value="m.id" v-model="form.mode" />
            <span><b>{{ m.label }}</b><small>{{ m.hint }}</small></span>
          </label>
        </div>

        <div class="bxa-import">
          <md-button class="md-dense" :disabled="importing || discovering" @click="$refs.excel.click()">
            <md-icon>file_upload</md-icon> {{ importing ? "Lecture…" : "Importer un fichier Excel" }}
          </md-button>
          <span class="bxa-small bxa-muted">.xlsx avec les colonnes « Address » et « Device ID » (Port et BBMD facultatifs)</span>
          <input ref="excel" type="file" hidden :accept="EXCEL_ACCEPT" @change="onFile" />
        </div>
        <div class="bxa-small bxa-info-text" v-if="imported">{{ imported }}</div>

        <template v-if="form.mode === 'unicast'">
          <label class="bxa-label">Cibles <span class="bxa-muted">une par ligne — IP[:port] [deviceId]</span>
            <textarea rows="6" v-model="form.targets" :placeholder="TARGETS_HINT"
                      :class="{ 'bxa-drop': dragging }"
                      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop"></textarea>
          </label>
          <div class="bxa-small" :class="parsed.targets.length ? 'bxa-muted' : 'bxa-error'">
            {{ parsed.targets.length }} cible(s)<span v-if="bbmdCount"> dont {{ bbmdCount }} BBMD</span>
          </div>
          <ul class="bxa-errors" v-if="parsed.errors.length">
            <li v-for="(e, i) in parsed.errors.slice(0, 5)" :key="i">{{ e }}</li>
          </ul>
        </template>

        <details>
          <summary>Options du client BACnet</summary>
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

        <div class="bxa-row bxa-mt">
          <md-button class="md-raised md-primary" :disabled="!canDiscover" @click="discover">
            <md-icon>wifi_tethering</md-icon> {{ discovering ? "Découverte…" : "Découvrir" }}
          </md-button>
          <md-button v-if="discovering" class="md-accent" @click="store.cancelDiscovery()">Arrêter</md-button>
        </div>
        <p class="bxa-small bxa-muted" v-if="!form.name">Donnez un nom de réseau pour lancer la découverte.</p>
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
            <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (nom, IP, ID)…" />
            <label class="bxa-check"><input type="checkbox" v-model="hideKnown" /> Masquer ceux déjà dans Spinal ({{ knownCount }})</label>
          </div>

          <div class="bxa-table-wrap">
            <table class="bxa-table">
              <thead>
                <tr>
                  <th><input type="checkbox" :checked="allChecked" :disabled="!creatable" @change="toggleAll($event.target.checked)" /></th>
                  <th class="num">Device ID</th><th>Nom</th><th>Adresse</th><th>Constructeur</th><th>Spinal</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="x in filtered" :key="x._key" :class="{ sel: selected.includes(x._key), dim: !!known(x) }">
                  <td><input type="checkbox" :value="x._key" v-model="selected" :disabled="!creatable" /></td>
                  <td class="num"><b>{{ x.deviceId }}</b></td>
                  <td>{{ x.name || "(sans nom)" }}<br v-if="x.description" /><small>{{ x.description }}</small></td>
                  <td>{{ x.address }}<br v-if="sadr(x)" /><small v-if="sadr(x)">MS/TP {{ sadr(x) }}</small></td>
                  <td>{{ x.vendorId != null ? "#" + x.vendorId : "" }}</td>
                  <td>
                    <span class="bxa-tag info" v-if="known(x)" :title="'Réseau ' + known(x)">déjà dans {{ known(x) }}</span>
                    <span class="bxa-tag ok" v-else>nouveau</span>
                  </td>
                </tr>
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

const TARGETS_HINT = "192.168.1.10\n192.168.1.11:47809  1001\n192.168.1.20-40\n10.0.5.0/24\nbbmd 10.0.0.1";

export default {
  name: "DiscoverTab",
  props: { store: { type: Object, required: true } },
  data() {
    this.STATES = DISCOVER;
    this.TARGETS_HINT = TARGETS_HINT;
    this.EXCEL_ACCEPT = ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    this.METHODS = [
      { id: "broadcast", label: "Broadcast", hint: "Who-Is sur toutes les interfaces réseau de l'organ" },
      { id: "unicast", label: "Liste d'adresses", hint: "Who-Is ciblé : IP, plages, BBMD" },
    ];
    const ctx = this.store.params();
    return {
      state: this.store.state,
      form: {
        name: (ctx.networkInfo && ctx.networkInfo.name) || "",
        mode: "broadcast",
        targets: "",
        interface: "",
        port: "47808",
        apduTimeout: "3000",
        address: "",
      },
      filter: "",
      hideKnown: false,
      selected: [],
      now: Date.now(),
      importing: false,
      imported: "",
      dragging: false,
    };
  },
  computed: {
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
    knownCount() {
      return this.d.devices.filter((x) => this.known(x)).length;
    },
    filtered() {
      const f = this.filter.toLowerCase();
      return [...this.d.devices]
        .sort((a, b) => a.deviceId - b.deviceId)
        .filter((x) => !this.hideKnown || !this.known(x))
        .filter((x) => !f || [x.name, x.address, x.deviceId, x.description].join(" ").toLowerCase().includes(f));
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
      if (ctx.networkInfo && ctx.networkInfo.name) this.form.name = ctx.networkInfo.name;
    },
    // par défaut on ne sélectionne que les automates absents du graphe
    "d.devices"(list) {
      this.selected = list.filter((x) => !this.known(x)).map((x) => x._key);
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
    known(x) {
      return this.knownIndex.get(Number(x.deviceId));
    },
    sadr(x) {
      const s = x.SADR || x.sadr;
      if (!s || typeof s !== "object") return "";
      return `${s.net}:${Array.isArray(s.adr) ? s.adr.join(".") : s.adr}`;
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
.bxa-devices { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.bxa-methods { display: grid; grid-template-columns: 1fr; gap: 6px; margin-bottom: 6px; }
.bxa-methods label { display: flex; gap: 6px; align-items: flex-start; padding: 6px; border: 1px solid var(--bxa-line); border-radius: 6px; cursor: pointer; }
.bxa-methods label.on { border-color: var(--bxa-accent); background: rgba(68, 138, 255, 0.1); }
.bxa-methods small { display: block; color: var(--bxa-muted); font-size: 11px; }
.bxa-errors { margin: 4px 0; padding-left: 18px; color: var(--bxa-warn); font-size: 11px; }
.bxa-info-text { color: var(--bxa-info); }
.bxa-import { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin: 0 0 6px; }
.bxa-import .md-button { margin: 0; }
.bxa-discover textarea.bxa-drop { border-color: var(--bxa-accent); background: rgba(68, 138, 255, 0.08); }
.bxa-status { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--bxa-line); border-radius: 6px; flex: 0 0 auto; }
.bxa-status .md-button { margin: 0; }
.bxa-status .md-icon { font-size: 20px !important; width: 20px; min-width: 20px; height: 20px; margin: 0; }
.bxa-status.ok .md-icon { color: var(--bxa-ok); }
.bxa-status.warn .md-icon { color: var(--bxa-warn); }
.bxa-status.crit .md-icon { color: var(--bxa-crit); }
@media (max-width: 860px) { .bxa-discover-grid { grid-template-columns: 1fr; overflow: auto; } }
</style>
