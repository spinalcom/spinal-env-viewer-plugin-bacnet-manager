<template>
  <div class="bxa-tab">
    <div class="bxa-toolbar">
      <select class="bxa-inline bxa-device-select" v-model="state.currentDevice">
        <option v-for="d in devices" :key="d.key" :value="d.key">{{ d.name || "(sans nom)" }} — #{{ d.deviceId }} — {{ d.address }}{{ d.port ? ":" + d.port : "" }}</option>
      </select>
      <md-button class="md-dense" :disabled="!state.currentDevice || scanning" @click="scan">
        <md-icon>refresh</md-icon> {{ scanning ? "Lecture…" : "Lire les points" }}
      </md-button>
      <input class="bxa-input bxa-search" type="search" v-model="filter" placeholder="Filtrer (nom, type, description)…" />
      <select class="bxa-inline" v-model="type">
        <option value="">Tous types</option>
        <option value="analog">Analogiques</option>
        <option value="binary">Binaires</option>
        <option value="multistate">Multi-états</option>
        <option value="cmd">Commandables</option>
        <option value="issue">Anomalies</option>
      </select>
    </div>

    <div class="bxa-toolbar bxa-selbar">
      <span class="bxa-muted">{{ selected.length }} sélectionné(s)</span>
      <span class="bxa-spacer"></span>
      <span class="bxa-muted">Superviser en</span>
      <select class="bxa-inline" v-model="mode">
        <option value="poll">Polling</option>
        <option value="cov">COV</option>
        <option value="cov+poll">COV + polling de sécurité</option>
      </select>
      <input class="bxa-input bxa-inline" style="width: 70px" type="number" min="0.5" step="0.5" v-model="interval" title="Intervalle de polling (s)" />
      <span class="bxa-muted">s</span>
      <md-button class="md-raised md-primary md-dense" :disabled="!selected.length" @click="monitorSelected">
        <md-icon>show_chart</md-icon> Superviser
      </md-button>
    </div>

    <div class="bxa-progress" v-if="progress"><div :style="{ width: progress + '%' }"></div></div>

    <div class="bxa-table-wrap">
      <table class="bxa-table">
        <thead>
          <tr>
            <th><input type="checkbox" :checked="allChecked" @change="toggleAll($event.target.checked)" /></th>
            <th>Objet</th><th>Nom</th><th>Description</th><th class="num">Valeur</th><th>Unité / états</th><th>État</th><th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in filtered" :key="p.key" :class="{ sel: selected.includes(p.key) }">
            <td><input type="checkbox" :value="p.key" v-model="selected" /></td>
            <td><b>{{ p.short }}{{ p.objectId.instance }}</b> <span class="bxa-tag info" v-if="p.commandable" title="Commandable (Priority_Array)">cmd</span></td>
            <td>{{ p.name }}</td>
            <td class="bxa-muted">{{ p.description }}</td>
            <td class="num">{{ fmt(p.presentValue, p.units) }}</td>
            <td class="bxa-muted">{{ unitsLabel(p) }}</td>
            <td>
              <span v-for="(t, i) in issues(p)" :key="i" class="bxa-tag" :class="t[0]">{{ t[1] }}</span>
              <span class="bxa-tag ok" v-if="!issues(p).length">ok</span>
              <span class="bxa-tag info" v-if="monitored.has(p.key)">supervisé</span>
            </td>
            <td><button class="bxa-link" @click="open(p)">Détail</button></td>
          </tr>
        </tbody>
      </table>
      <div class="bxa-empty" v-if="!points.length">
        {{ state.currentDevice ? "Points non lus pour cet automate : « Lire les points »." : "Aucun automate : lancez d'abord une découverte." }}
      </div>
    </div>
  </div>
</template>

<script>
import { fmtValue, pointIssues } from "./store";

export default {
  name: "PointsTab",
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, filter: "", type: "", selected: [], mode: "poll", interval: 10, scanning: false };
  },
  computed: {
    devices() {
      return [...this.state.devices].sort((a, b) => a.deviceId - b.deviceId);
    },
    points() {
      return this.state.points[this.state.currentDevice] || [];
    },
    filtered() {
      const f = this.filter.toLowerCase();
      const t = this.type;
      return this.points.filter(
        (p) =>
          (!f || [p.short + p.objectId.instance, p.name, p.description, p.typeName].join(" ").toLowerCase().includes(f)) &&
          (!t || (t === "cmd" ? p.commandable : t === "issue" ? pointIssues(p).length > 0 : p.kind === t)),
      );
    },
    allChecked() {
      return this.filtered.length > 0 && this.filtered.every((p) => this.selected.includes(p.key));
    },
    monitored() {
      const prefix = this.state.currentDevice + "|";
      return new Set(this.state.monitor.filter((m) => m.id.startsWith(prefix)).map((m) => m.id.slice(prefix.length)));
    },
    progress() {
      const p = this.state.scanProgress[this.state.currentDevice];
      return p ? (p.done / p.total) * 100 : this.scanning ? 5 : 0;
    },
  },
  watch: {
    "state.currentDevice": {
      immediate: true,
      handler(key) {
        this.selected = [];
        if (key && !this.state.points[key]) this.store.run(() => this.store.loadPoints(key));
      },
    },
  },
  methods: {
    fmt: fmtValue,
    issues: pointIssues,
    unitsLabel(p) {
      if (p.units) return p.units;
      if (p.stateText && p.stateText.length) return p.stateText.length + " états";
      if (p.activeText) return `${p.inactiveText} / ${p.activeText}`;
      return "";
    },
    toggleAll(on) {
      const keys = this.filtered.map((p) => p.key);
      this.selected = on ? Array.from(new Set(this.selected.concat(keys))) : this.selected.filter((k) => !keys.includes(k));
    },
    async scan() {
      const store = this.store;
      const key = this.state.currentDevice;
      this.scanning = true;
      await store.run(async () => {
        const pts = await store.api("POST", `/api/devices/${encodeURIComponent(key)}/scan`, {});
        this.$set(this.state.points, key, pts);
        store.notify(`${pts.length} points lus`);
        await store.loadDevices();
      });
      this.scanning = false;
    },
    async monitorSelected() {
      const store = this.store;
      const intervalMs = Math.max(500, Number(this.interval) * 1000);
      await store.run(async () => {
        const body = this.selected.map((k) => ({ deviceKey: this.state.currentDevice, objectId: k, mode: this.mode, intervalMs }));
        const res = await store.api("POST", "/api/monitor", body);
        store.notify(`${res.length} point(s) en supervision`);
        this.selected = [];
        await store.loadMonitor();
      });
    },
    open(p) {
      this.state.drawer = { deviceKey: this.state.currentDevice, key: p.key };
    },
  },
};
</script>

<style>
.bxa-device-select { max-width: 360px; }
.bxa-selbar { padding: 4px 8px; border: 1px solid var(--bxa-line); border-radius: 6px; }
</style>
