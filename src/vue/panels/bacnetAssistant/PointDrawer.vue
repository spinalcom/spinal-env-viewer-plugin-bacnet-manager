<template>
  <aside class="bxa-drawer">
    <div class="bxa-drawer-head">
      <div>
        <b>{{ point ? point.name || drawer.key : drawer.key }}</b>
        <span class="bxa-muted"> {{ point ? point.short + point.objectId.instance : "" }}</span>
        <div class="bxa-muted bxa-small">{{ meta }}</div>
      </div>
      <md-button class="md-icon-button md-dense" @click="close"><md-icon>close</md-icon></md-button>
    </div>

    <div class="bxa-drawer-body">
      <div class="bxa-big">{{ valueLabel }}</div>
      <svg class="bxa-chart" viewBox="0 0 400 110" preserveAspectRatio="none">
        <path v-if="chart.d" :d="chart.d" />
        <text v-if="chart.d" x="4" y="12">{{ chart.max }}</text>
        <text v-if="chart.d" x="4" y="106">{{ chart.min }}</text>
        <text v-else x="10" y="58">{{ monitored ? "En attente de valeurs…" : "Supervisez ce point pour voir sa tendance" }}</text>
      </svg>

      <div class="bxa-card" v-if="canWrite">
        <h4>Piloter</h4>
        <div class="bxa-row">
          <select v-if="kind === 'binary'" class="bxa-inline" v-model="value">
            <option value="1">{{ (point && point.activeText) || "Actif" }}</option>
            <option value="0">{{ (point && point.inactiveText) || "Inactif" }}</option>
          </select>
          <select v-else-if="kind === 'multistate' && point && point.stateText && point.stateText.length" class="bxa-inline" v-model="value">
            <option v-for="(s, i) in point.stateText" :key="i" :value="String(i + 1)">{{ i + 1 }} – {{ s }}</option>
          </select>
          <input v-else class="bxa-input bxa-inline" style="width: 120px" type="number" step="any" v-model="value" placeholder="valeur" />
          <select class="bxa-inline" v-model.number="priority" title="Priorité d'écriture">
            <option v-for="p in PRIORITIES" :key="p" :value="p">P{{ p }}{{ PRIO_LABELS[p] ? " – " + PRIO_LABELS[p] : "" }}</option>
          </select>
        </div>
        <div class="bxa-row bxa-mt">
          <md-button class="md-raised md-primary md-dense" :disabled="value === '' || sending" @click="send(value)"><md-icon>send</md-icon> Envoyer</md-button>
          <md-button class="md-dense" :disabled="sending" @click="send(null)"><md-icon>undo</md-icon> Relâcher</md-button>
        </div>
        <p class="bxa-small" v-if="result">
          <span class="bxa-tag" :class="result.ok ? 'ok' : 'crit'">{{ result.ok ? "OK" : "échec" }}</span>
          <template v-if="result.ok">{{ result.tag }} en {{ result.durationMs }} ms<span v-if="result.readBack !== undefined"> — relu : <b>{{ result.readBack }}</b></span></template>
          <template v-else>{{ result.error }}</template>
          <span class="bxa-tag warn" v-if="result.maskedBy">masqué par la priorité {{ result.maskedBy }}</span>
        </p>

        <h4 class="bxa-mt">Priority_Array</h4>
        <div class="bxa-prio" v-if="priorityArray">
          <div v-for="(v, i) in priorityArray" :key="i" :class="{ active: v !== null, win: i === winner }" :title="PRIO_LABELS[i + 1] || ''">
            P{{ i + 1 }}<b>{{ v === null ? "—" : v === true ? "1" : v === false ? "0" : v }}</b>
          </div>
        </div>
        <p class="bxa-muted" v-else>Non commandable (pas de Priority_Array).</p>
      </div>

      <details class="bxa-mt" @toggle="loadProps">
        <summary class="bxa-muted">Toutes les propriétés</summary>
        <table class="bxa-table">
          <tbody>
            <tr v-for="row in props" :key="row[0]"><td class="bxa-muted">{{ row[0] }}</td><td>{{ row[1] }}</td></tr>
          </tbody>
        </table>
      </details>
    </div>
  </aside>
</template>

<script>
import { fmtValue } from "./store";

const PRIO_LABELS = { 1: "Sécurité vie", 2: "Sécurité auto", 5: "Process critique", 8: "Manuel opérateur", 16: "Défaut" };

export default {
  name: "PointDrawer",
  props: { store: { type: Object, required: true } },
  data() {
    this.PRIO_LABELS = PRIO_LABELS;
    this.PRIORITIES = Array.from({ length: 16 }, (_, i) => i + 1).filter((p) => p !== 6); // 6 = Minimum On/Off, réservée
    return { state: this.store.state, value: "", priority: 8, sending: false, result: null, priorityArray: null, props: [] };
  },
  computed: {
    drawer() {
      return this.state.drawer;
    },
    point() {
      return (this.state.points[this.drawer.deviceKey] || []).find((p) => p.key === this.drawer.key);
    },
    monitored() {
      return this.state.monitor.find((m) => m.id === `${this.drawer.deviceKey}|${this.drawer.key}`);
    },
    type() {
      return Number(this.drawer.key.split(":")[0]);
    },
    kind() {
      if (this.point) return this.point.kind;
      return [3, 4, 5].includes(this.type) ? "binary" : [13, 14, 19].includes(this.type) ? "multistate" : "analog";
    },
    canWrite() {
      if (this.state.status && this.state.status.readOnly) return false;
      return this.point ? this.point.commandable || [2, 5, 19].includes(this.type) : true;
    },
    valueLabel() {
      const m = this.monitored;
      const p = this.point;
      return fmtValue(m && m.value !== undefined ? m.value : p && p.presentValue, (m && m.units) || (p && p.units));
    },
    meta() {
      const d = this.store.device(this.drawer.deviceKey);
      const p = this.point;
      return [d ? `${d.name} #${d.deviceId}` : "", p && p.description, p && p.minValue !== undefined ? `plage ${p.minValue} … ${p.maxValue}` : ""].filter(Boolean).join(" · ");
    },
    winner() {
      return this.priorityArray ? this.priorityArray.findIndex((v) => v !== null) : -1;
    },
    chart() {
      const hist = ((this.monitored && this.monitored.history) || []).filter((x) => typeof x.v === "number" || typeof x.v === "boolean");
      if (hist.length < 2) return { d: "" };
      const vs = hist.map((x) => +x.v);
      const ts = hist.map((x) => x.t);
      const min = Math.min(...vs);
      const max = Math.max(...vs);
      const r = max - min || 1;
      const t0 = ts[0];
      const tr = ts[ts.length - 1] - t0 || 1;
      const d = hist.map((x, i) => `${i ? "L" : "M"}${(4 + ((x.t - t0) / tr) * 392).toFixed(1)},${(104 - ((+x.v - min) / r) * 96).toFixed(1)}`).join("");
      return { d, min: Math.round(min * 100) / 100, max: Math.round(max * 100) / 100 };
    },
  },
  watch: {
    drawer: { immediate: true, handler: "reset" },
  },
  methods: {
    reset() {
      this.result = null;
      this.props = [];
      this.priorityArray = null;
      this.value = this.kind === "binary" ? "1" : this.kind === "multistate" ? "1" : "";
      this.loadPriorityArray();
    },
    close() {
      this.state.drawer = null;
    },
    path(suffix = "") {
      return `/api/devices/${encodeURIComponent(this.drawer.deviceKey)}/objects/${this.drawer.key}${suffix}`;
    },
    async loadPriorityArray() {
      try {
        this.priorityArray = await this.store.api("GET", this.path("/priority-array"));
      } catch (e) {
        this.priorityArray = null;
      }
    },
    async send(value) {
      const store = this.store;
      this.sending = true;
      await store.run(async () => {
        const r = await store.api("POST", "/api/write", { deviceKey: this.drawer.deviceKey, objectId: this.drawer.key, value, priority: this.priority });
        this.result = r;
        if (r.ok && r.readBack !== undefined && this.point) this.point.presentValue = r.readBack;
        if (r.priorityArray) this.priorityArray = r.priorityArray;
        else await this.loadPriorityArray();
      });
      this.sending = false;
    },
    async loadProps(e) {
      if (!e.target.open || this.props.length) return;
      await this.store.run(async () => {
        const raw = await this.store.api("GET", this.path());
        const ids = (this.state.status && this.state.status.enums && this.state.status.enums.PropertyId) || {};
        const names = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k.toLowerCase()]));
        this.props = Object.entries(raw)
          .map(([k, v]) => [names[k] || k, typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)])
          .sort((a, b) => a[0].localeCompare(b[0]));
      });
    },
  },
};
</script>

<style>
.bxa-drawer {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(420px, 100%); z-index: 20;
  background: #2b2b2b; border-left: 1px solid var(--bxa-line); box-shadow: -6px 0 18px rgba(0, 0, 0, 0.4);
  display: flex; flex-direction: column;
}
.bxa-drawer-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--bxa-line); }
.bxa-drawer-body { flex: 1; overflow: auto; padding: 12px; }
.bxa-small { font-size: 12px; }
.bxa-big { font-size: 30px; font-weight: 500; font-variant-numeric: tabular-nums; margin-bottom: 6px; }
.bxa-chart { width: 100%; height: 110px; border: 1px solid var(--bxa-line); border-radius: 6px; margin-bottom: 10px; }
.bxa-chart path { fill: none; stroke: var(--bxa-accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.bxa-chart text { fill: var(--bxa-muted); font-size: 10px; }
.bxa-prio { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
.bxa-prio div { border: 1px solid var(--bxa-line); border-radius: 4px; padding: 3px; text-align: center; font-size: 10px; color: var(--bxa-muted); }
.bxa-prio div b { display: block; color: #fff; font-size: 11px; }
.bxa-prio div.active { border-color: var(--bxa-accent); }
.bxa-prio div.win { border-color: var(--bxa-ok); outline: 1px solid var(--bxa-ok); }
</style>
