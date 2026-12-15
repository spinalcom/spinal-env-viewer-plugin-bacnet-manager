<template>
  <div class="bxa-tab">
    <div class="bxa-kpis">
      <div class="bxa-kpi"><b>{{ list.length }}</b><span>points supervisés</span></div>
      <div class="bxa-kpi ok"><b>{{ count((m) => m.status === "ok") }}</b><span>à jour</span></div>
      <div class="bxa-kpi"><b>{{ count((m) => m.mode !== "poll" && m.covSubscribed) }}</b><span>abonnements COV</span></div>
      <div class="bxa-kpi" :class="{ crit: count(isError) > 0 }"><b>{{ count(isError) }}</b><span>en erreur / périmés</span></div>
      <div class="bxa-kpi warn"><b>{{ count((m) => m.status === "cov-fallback") }}</b><span>COV refusés → polling</span></div>
    </div>

    <div class="bxa-toolbar">
      <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (point, automate)…" />
      <md-button class="md-dense" @click="readNow"><md-icon>refresh</md-icon> Lire maintenant</md-button>
      <md-button class="md-dense md-accent" :disabled="!selected.length" @click="removeSelected"><md-icon>delete</md-icon> Retirer</md-button>
    </div>

    <div class="bxa-table-wrap">
      <table class="bxa-table">
        <thead>
          <tr>
            <th><input type="checkbox" :checked="allChecked" @change="toggleAll($event.target.checked)" /></th>
            <th>Automate</th><th>Point</th><th class="num">Valeur</th><th>Tendance</th><th>Mode / intervalle</th><th>Statut</th><th>Mise à jour</th><th class="num">Lect. / err.</th><th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in filtered" :key="m.id" :class="{ sel: selected.includes(m.id) }">
            <td><input type="checkbox" :value="m.id" v-model="selected" /></td>
            <td>{{ deviceName(m.deviceKey) }}</td>
            <td><b>{{ m.name || m.objectId.type + ":" + m.objectId.instance }}</b><br /><small>{{ m.objectId.type }}:{{ m.objectId.instance }}</small></td>
            <td class="num"><b :key="m.lastUpdate" class="bxa-flash">{{ fmt(m.value, m.units) }}</b></td>
            <td><svg class="bxa-spark" viewBox="0 0 110 24"><path :d="spark(m.history)" /></svg></td>
            <td class="bxa-nowrap">
              <select class="bxa-inline" :value="m.mode" @change="patch(m, { mode: $event.target.value })">
                <option value="poll">Polling</option>
                <option value="cov">COV</option>
                <option value="cov+poll">COV + poll</option>
              </select>
              <input class="bxa-input bxa-inline" style="width: 58px" type="number" min="0.5" step="0.5" :value="(m.intervalMs || 10000) / 1000"
                @change="patch(m, { intervalMs: Math.max(500, Number($event.target.value) * 1000) })" title="Intervalle (s)" /> s
            </td>
            <td><span class="bxa-pill" :class="status(m)[0]" :title="m.lastError || m.covError || ''">{{ status(m)[1] }}</span></td>
            <td class="bxa-muted">{{ ago(m.lastUpdate) }}</td>
            <td class="num bxa-muted">{{ m.reads }}/{{ m.errors }}<span v-if="m.covNotifications"> · {{ m.covNotifications }} cov</span></td>
            <td><button class="bxa-link" @click="open(m)">Détail</button></td>
          </tr>
        </tbody>
      </table>
      <div class="bxa-empty" v-if="!list.length">Aucun point supervisé : sélectionnez des points dans l'onglet « Points ».</div>
    </div>

    <details class="bxa-card bxa-audit">
      <summary>Journal des commandes ({{ state.audit.length }})</summary>
      <div class="bxa-scroll" style="max-height: 180px">
        <table class="bxa-table">
          <thead><tr><th>Date</th><th>Automate</th><th>Objet</th><th>Valeur</th><th>Prio.</th><th>Résultat</th></tr></thead>
          <tbody>
            <tr v-for="(w, i) in state.audit.slice(0, 50)" :key="i">
              <td>{{ new Date(w.at).toLocaleString("fr-FR") }}</td>
              <td>{{ deviceName(w.deviceKey) }}</td>
              <td>{{ w.object }}</td>
              <td>{{ w.requested === null ? "relâcher" : w.requested }}</td>
              <td>{{ w.priority }}</td>
              <td>
                <span class="bxa-tag" :class="w.ok ? 'ok' : 'crit'">{{ w.ok ? "OK" : "échec" }}</span>
                <span v-if="w.ok && w.readBack !== undefined">relu {{ w.readBack }}</span>
                <span class="bxa-tag warn" v-if="w.maskedBy">masqué par P{{ w.maskedBy }}</span>
                <span v-if="!w.ok">{{ w.error }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<script>
import { fmtValue, ago, sparkPath } from "./store";

const STATUS = { ok: ["ok", "OK"], pending: ["pending", "attente"], stale: ["warn", "périmé"], error: ["crit", "erreur"], "cov-fallback": ["warn", "COV refusé → polling"] };

export default {
  name: "MonitorTab",
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, filter: "", selected: [], now: Date.now() };
  },
  computed: {
    list() {
      return this.state.monitor;
    },
    filtered() {
      const f = this.filter.toLowerCase();
      return this.list.filter((m) => !f || [m.name, this.deviceName(m.deviceKey), m.objectId.type + ":" + m.objectId.instance].join(" ").toLowerCase().includes(f));
    },
    allChecked() {
      return this.filtered.length > 0 && this.filtered.every((m) => this.selected.includes(m.id));
    },
  },
  created() {
    this.store.run(() => this.store.loadMonitor());
    this.store.run(() => this.store.loadAudit());
    this.ticker = setInterval(() => (this.now = Date.now()), 5000); // rafraîchit « mise à jour il y a … »
  },
  beforeDestroy() {
    clearInterval(this.ticker);
  },
  methods: {
    fmt: fmtValue,
    spark: sparkPath,
    ago(t) {
      void this.now;
      return ago(t);
    },
    isError(m) {
      return m.status === "error" || m.status === "stale";
    },
    count(fn) {
      return this.list.filter(fn).length;
    },
    status(m) {
      return STATUS[m.status] || ["", m.status];
    },
    deviceName(key) {
      const d = this.store.device(key);
      return d ? `${d.name || "?"} #${d.deviceId}` : key;
    },
    toggleAll(on) {
      const ids = this.filtered.map((m) => m.id);
      this.selected = on ? Array.from(new Set(this.selected.concat(ids))) : this.selected.filter((id) => !ids.includes(id));
    },
    patch(m, body) {
      const store = this.store;
      store.run(async () => {
        await store.api("PATCH", `/api/monitor/${encodeURIComponent(m.id)}`, body);
        store.notify("Supervision mise à jour");
        await store.loadMonitor();
      });
    },
    readNow() {
      const store = this.store;
      store.run(async () => {
        await store.api("POST", "/api/monitor/read-now", { ids: this.selected.length ? this.selected : this.list.map((m) => m.id) });
        await store.loadMonitor();
      });
    },
    removeSelected() {
      const store = this.store;
      store.run(async () => {
        await store.api("POST", "/api/monitor/remove", { ids: this.selected });
        this.selected = [];
        await store.loadMonitor();
      });
    },
    open(m) {
      this.state.drawer = { deviceKey: m.deviceKey, key: `${m.objectId.type}:${m.objectId.instance}` };
    },
  },
};
</script>

<style>
.bxa-nowrap { white-space: nowrap; }
.bxa-audit { flex: 0 0 auto; }
.bxa-audit summary { cursor: pointer; color: var(--bxa-muted); }
</style>
