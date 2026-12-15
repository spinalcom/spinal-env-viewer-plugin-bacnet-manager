<template>
  <div class="bxa-tab bxa-discover">
    <div class="bxa-discover-grid">
      <!-- paramètres de découverte -->
      <aside class="bxa-card bxa-scroll">
        <h4>Méthode</h4>
        <div class="bxa-methods">
          <label v-for="m in METHODS" :key="m.id" :class="{ on: methods.includes(m.id) }">
            <input type="checkbox" :value="m.id" v-model="methods" />
            <span><b>{{ m.label }}</b><small>{{ m.hint }}</small></span>
          </label>
        </div>
        <label class="bxa-label">Cibles IP <span class="bxa-muted">liste, plage ou CIDR</span>
          <textarea rows="3" v-model="targets" placeholder="192.168.1.10, 192.168.1.20-40, 10.0.5.0/24"></textarea>
        </label>
        <div class="bxa-two">
          <label class="bxa-label">Instance min<input class="bxa-input" type="number" v-model="lowLimit" placeholder="0" /></label>
          <label class="bxa-label">Instance max<input class="bxa-input" type="number" v-model="highLimit" placeholder="4194302" /></label>
        </div>
        <details>
          <summary class="bxa-muted">Options avancées</summary>
          <label class="bxa-label">Attente max (ms)<input class="bxa-input" type="number" v-model="maxWaitMs" /></label>
          <label class="bxa-label">Arrêt après silence de (ms)<input class="bxa-input" type="number" v-model="quietMs" /></label>
          <label class="bxa-label">Découper le broadcast par tranches de<input class="bxa-input" type="number" v-model="rangeSplit" placeholder="ex. 10000" /></label>
          <label class="bxa-check"><input type="checkbox" v-model="globalBroadcast" /> Who-Is global (DNET 65535)</label>
        </details>

        <div class="bxa-row bxa-mt">
          <md-button class="md-raised md-primary" :disabled="state.discovering" @click="discover">
            <md-icon>wifi_tethering</md-icon> {{ state.discovering ? "Découverte…" : "Découvrir" }}
          </md-button>
          <md-button v-if="state.discovering" class="md-accent" @click="stop">Arrêter</md-button>
        </div>
        <div class="bxa-progress" v-if="state.discovering"><div :style="{ width: (state.discoveryProgress || 30) + '%' }"></div></div>
        <p class="bxa-muted">{{ state.discoveryMsg }}</p>

        <h4 class="bxa-mt">Ajout manuel</h4>
        <div class="bxa-two">
          <label class="bxa-label">IP[:port]<input class="bxa-input" v-model="manual.address" placeholder="192.168.1.50" /></label>
          <label class="bxa-label">Device ID<input class="bxa-input" type="number" v-model="manual.deviceId" placeholder="option." /></label>
        </div>
        <label class="bxa-label">Réseau MS/TP routé <span class="bxa-muted">DNET:MAC</span>
          <input class="bxa-input" v-model="manual.sadr" placeholder="ex. 2001:12" />
        </label>
        <md-button class="md-dense" :disabled="!manual.address" @click="addManual"><md-icon>add</md-icon> Ajouter</md-button>
      </aside>

      <!-- automates -->
      <section class="bxa-devices">
        <div class="bxa-toolbar">
          <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (nom, IP, ID, constructeur)…" />
          <md-button class="md-dense" :disabled="!state.devices.length || scanningAll" @click="scanAll">
            <md-icon>playlist_add_check</md-icon> {{ scanningAll ? "Inventaire…" : "Inventorier tout" }}
          </md-button>
        </div>
        <div class="bxa-table-wrap">
          <table class="bxa-table">
            <thead>
              <tr><th>ID</th><th>Nom</th><th>Adresse</th><th>Constructeur / modèle</th><th>Services</th><th>Comm.</th><th class="num">Points</th><th></th></tr>
            </thead>
            <tbody>
              <tr v-for="d in filtered" :key="d.key">
                <td class="num"><b>{{ d.deviceId }}</b></td>
                <td>
                  {{ d.name }} <span class="bxa-tag crit" v-if="d.enrichError" :title="d.enrichError">injoignable</span>
                  <br /><small>{{ d.location || d.description }}</small>
                </td>
                <td>{{ d.address }}{{ d.port ? ":" + d.port : "" }}<br v-if="d.sadr" /><small v-if="d.sadr">MS/TP {{ d.sadr.net }}:{{ (d.sadr.adr || []).join(".") }}</small></td>
                <td>{{ d.vendorName || (d.vendorId != null ? "#" + d.vendorId : "") }}<br /><small>{{ d.modelName }} {{ d.firmwareRevision }}</small></td>
                <td>
                  <span class="bxa-tag ok" v-if="d.supportsRpm">RPM</span>
                  <span class="bxa-tag warn" v-else-if="d.enriched" title="ReadPropertyMultiple non supporté">RP</span>
                  <span class="bxa-tag ok" v-if="d.supportsCov">COV</span>
                  <span class="bxa-tag" v-else-if="d.supportsCov === false">pas de COV</span>
                  <span class="bxa-tag warn" v-if="isMute(d)" title="Ne répond pas au Who-Is">muet</span>
                </td>
                <td><span class="bxa-pill" :class="comm(d).cls" :title="comm(d).title">{{ comm(d).label }}</span></td>
                <td class="num">
                  <span v-if="state.scanProgress[d.key]">{{ state.scanProgress[d.key].done }}/{{ state.scanProgress[d.key].total }}</span>
                  <span v-else>{{ d.points == null ? "—" : d.points }}</span>
                </td>
                <td class="num">
                  <button class="bxa-link" @click="$emit('open-points', d.key)">Points →</button>
                  <md-button class="md-icon-button md-dense" title="Relire les informations" @click="refresh(d)"><md-icon>refresh</md-icon></md-button>
                  <md-button class="md-icon-button md-dense" title="Retirer du projet" @click="remove(d)"><md-icon>close</md-icon></md-button>
                </td>
              </tr>
            </tbody>
          </table>
          <div class="bxa-empty" v-if="!state.devices.length">Aucun automate. Choisissez une méthode puis « Découvrir ».</div>
        </div>
      </section>
    </div>
  </div>
</template>

<script>
export default {
  name: "DiscoverTab",
  props: { store: { type: Object, required: true } },
  data() {
    this.METHODS = [
      { id: "broadcast", label: "Broadcast", hint: "Who-Is global, rapide" },
      { id: "unicast", label: "Unicast", hint: "Who-Is ciblé par IP" },
      { id: "probe", label: "ReadProperty", hint: "Automates muets au Who-Is" },
      { id: "bbmd", label: "Via BBMD", hint: "Autre sous-réseau" },
    ];
    return {
      state: this.store.state,
      methods: ["broadcast"],
      targets: "",
      lowLimit: "",
      highLimit: "",
      maxWaitMs: 10000,
      quietMs: 1500,
      rangeSplit: "",
      globalBroadcast: false,
      filter: "",
      scanningAll: false,
      manual: { address: "", deviceId: "", sadr: "" },
    };
  },
  computed: {
    filtered() {
      const f = this.filter.toLowerCase();
      return [...this.state.devices]
        .sort((a, b) => a.deviceId - b.deviceId)
        .filter((d) => !f || [d.name, d.address, d.deviceId, d.vendorName, d.modelName].join(" ").toLowerCase().includes(f));
    },
  },
  methods: {
    num(v) {
      return v === "" || v === null || v === undefined ? undefined : Number(v);
    },
    isMute(d) {
      return Array.isArray(d.foundBy) && d.foundBy.length > 0 && d.foundBy.every((m) => m === "probe" || m === "manual");
    },
    comm(d) {
      const s = d.stats;
      if (!s || !s.requests) return { cls: "", label: "—", title: "" };
      const rate = s.success / s.requests;
      return {
        cls: rate > 0.97 ? "ok" : rate > 0.8 ? "warn" : "crit",
        label: `${Math.round(rate * 100)} %${s.p50 != null ? " · " + s.p50 + " ms" : ""}`,
        title: `${s.requests} requêtes, ${s.timeouts} timeouts`,
      };
    },
    async discover() {
      const store = this.store;
      if (!this.methods.length) return store.notify("Choisissez au moins une méthode", true);
      this.state.discovering = true;
      this.state.discoveryProgress = null;
      this.state.discoveryMsg = "Recherche des automates…";
      const t0 = Date.now();
      await store.run(async () => {
        const list = await store.api("POST", "/api/discover", {
          method: this.methods,
          targets: this.targets.trim() || undefined,
          lowLimit: this.num(this.lowLimit),
          highLimit: this.num(this.highLimit),
          maxWaitMs: this.num(this.maxWaitMs),
          quietMs: this.num(this.quietMs),
          rangeSplit: this.num(this.rangeSplit),
          globalBroadcast: this.globalBroadcast,
        });
        this.state.discoveryMsg = `${list.length} automate(s) trouvé(s) en ${((Date.now() - t0) / 1000).toFixed(1)} s.`;
      });
      this.state.discovering = false;
      await store.run(() => store.loadDevices());
    },
    stop() {
      this.store.run(() => this.store.api("POST", "/api/discover/stop"));
    },
    async addManual() {
      const store = this.store;
      await store.run(async () => {
        let sadr = null;
        if (this.manual.sadr.trim()) {
          const [net, mac] = this.manual.sadr.trim().split(":");
          sadr = { net: Number(net), adr: String(mac || "").split(".").map(Number) };
        }
        const d = await store.api("POST", "/api/devices", { address: this.manual.address.trim(), deviceId: this.manual.deviceId, sadr });
        store.notify(`Automate #${d.deviceId} ajouté`);
        this.manual = { address: "", deviceId: "", sadr: "" };
        await store.loadDevices();
      });
    },
    async scanAll() {
      const store = this.store;
      this.scanningAll = true;
      await store.run(async () => {
        const res = await store.api("POST", "/api/scan-all");
        const errors = Object.values(res).filter((v) => typeof v === "string").length;
        store.notify(`Inventaire terminé${errors ? ` — ${errors} automate(s) en erreur` : ""}`, errors > 0);
        await store.loadDevices();
        for (const d of this.state.devices) if (d.points) await store.loadPoints(d.key);
      });
      this.scanningAll = false;
    },
    refresh(d) {
      const store = this.store;
      store.run(async () => {
        await store.api("POST", `/api/devices/${encodeURIComponent(d.key)}/refresh`);
        await store.loadDevices();
      });
    },
    remove(d) {
      if (!confirm(`Retirer « ${d.name || d.deviceId} » du projet (et de la supervision) ?`)) return;
      const store = this.store;
      store.run(async () => {
        await store.api("DELETE", `/api/devices/${encodeURIComponent(d.key)}`);
        this.$delete(this.state.points, d.key);
        await Promise.all([store.loadDevices(), store.loadMonitor()]);
      });
    },
  },
};
</script>

<style>
.bxa-discover-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: 290px 1fr; gap: 10px; }
.bxa-discover-grid > aside { min-height: 0; }
.bxa-devices { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.bxa-methods { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 6px; }
.bxa-methods label { display: flex; gap: 6px; align-items: flex-start; padding: 6px; border: 1px solid var(--bxa-line); border-radius: 6px; cursor: pointer; }
.bxa-methods label.on { border-color: var(--bxa-accent); background: rgba(68, 138, 255, 0.1); }
.bxa-methods small { display: block; color: var(--bxa-muted); font-size: 11px; }
.bxa-two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8px; }
.bxa-check { display: flex; gap: 6px; align-items: center; margin: 6px 0; color: var(--bxa-muted); }
.bxa-mt { margin-top: 12px !important; }
.bxa details summary { cursor: pointer; margin: 6px 0; }
@media (max-width: 860px) { .bxa-discover-grid { grid-template-columns: 1fr; overflow: auto; } }
</style>
