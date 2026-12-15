<template>
  <div class="bxa-tab">
    <div class="bxa-toolbar">
      <select class="bxa-inline" v-model="scope">
        <option value="">Tout le réseau</option>
        <option v-for="d in devices" :key="d.key" :value="d.key">{{ d.name }} #{{ d.deviceId }}</option>
      </select>
      <input class="bxa-input bxa-inline" v-model="title" placeholder="Titre (option.)" />
      <input class="bxa-input bxa-inline" v-model="author" placeholder="Auteur / entreprise" />
      <md-button class="md-raised md-primary md-dense" :disabled="loading" @click="generate">
        <md-icon>assignment_turned_in</md-icon> {{ loading ? "Génération…" : "Générer" }}
      </md-button>
      <span class="bxa-spacer"></span>
      <a class="md-button md-dense bxa-a" :href="store.withToken('/api/report.html?' + query)" target="_blank" rel="noopener">HTML / PDF</a>
      <a class="md-button md-dense bxa-a" :href="store.withToken('/api/points.csv' + (scope ? '?device=' + encodeURIComponent(scope) : ''))">Points CSV</a>
      <a class="md-button md-dense bxa-a" :href="store.withToken('/api/findings.csv?' + query)">Constats CSV</a>
    </div>

    <template v-if="report">
      <div class="bxa-kpis">
        <div class="bxa-kpi" :class="scoreClass"><b>{{ report.summary.score }}/100</b><span>score</span></div>
        <div class="bxa-kpi"><b>{{ report.summary.devicesOnline }}/{{ report.summary.devices }}</b><span>automates en ligne</span></div>
        <div class="bxa-kpi"><b>{{ report.summary.pointsReadable }}/{{ report.summary.points }}</b><span>points lisibles</span></div>
        <div class="bxa-kpi"><b>{{ report.summary.monitored }}</b><span>points supervisés</span></div>
        <div class="bxa-kpi" :class="{ crit: report.summary.critical }"><b>{{ report.summary.critical }}</b><span>critiques</span></div>
        <div class="bxa-kpi" :class="{ warn: report.summary.warning }"><b>{{ report.summary.warning }}</b><span>avertissements</span></div>
      </div>
      <div class="bxa-card bxa-checklist">
        <div v-for="c in checklist" :key="c.label"><md-icon :class="c.ok ? 'bxa-ok' : 'bxa-warn'">{{ c.ok ? "check_circle" : "warning" }}</md-icon> {{ c.label }}</div>
      </div>
      <iframe class="bxa-report" :srcdoc="html" title="Aperçu du rapport"></iframe>
    </template>
    <div class="bxa-empty" v-else>
      Le rapport s'appuie sur la découverte, l'inventaire, la supervision et les commandes testées.<br />
      Choisissez la portée puis « Générer ».
    </div>
  </div>
</template>

<script>
export default {
  name: "ReportTab",
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, scope: "", title: "", author: "", report: null, html: "", loading: false };
  },
  computed: {
    devices() {
      return [...this.state.devices].sort((a, b) => a.deviceId - b.deviceId);
    },
    query() {
      const p = new URLSearchParams();
      if (this.scope) p.set("device", this.scope);
      if (this.title) p.set("title", this.title);
      if (this.author) p.set("author", this.author);
      return p.toString();
    },
    scoreClass() {
      const s = this.report.summary.score;
      return s >= 80 ? "ok" : s >= 50 ? "warn" : "crit";
    },
    checklist() {
      const r = this.report;
      const s = r.summary;
      const codes = new Set(r.findings.concat(...r.devices.map((d) => d.findings)).map((f) => f.code));
      return [
        { ok: !codes.has("DUPLICATE_DEVICE_ID"), label: "Device ID uniques" },
        { ok: !codes.has("DUPLICATE_DEVICE_NAME") && !codes.has("NO_DEVICE_NAME"), label: "Noms d'automates renseignés et uniques" },
        { ok: r.devices.every((d) => d.status !== "offline"), label: "Tous les automates répondent" },
        { ok: !codes.has("NO_WHOIS_ANSWER"), label: "Who-Is / broadcast opérationnel" },
        { ok: !codes.has("COMM_QUALITY") && !codes.has("SLOW_RESPONSE"), label: "Qualité de communication" },
        { ok: s.points > 0, label: "Inventaire des points réalisé" },
        { ok: s.points > 0 && s.pointsReadable === s.points, label: "Tous les points lisibles" },
        { ok: !codes.has("POINT_FAULT"), label: "Aucun capteur en défaut" },
        { ok: !codes.has("OUT_OF_SERVICE") && !codes.has("OVERRIDDEN"), label: "Aucun forçage / hors service" },
        { ok: !codes.has("IN_ALARM"), label: "Aucune alarme active" },
        { ok: s.monitored > 0, label: "Supervision testée" },
        { ok: r.writes.some((w) => w.ok), label: "Commandes testées (pilotage)" },
      ];
    },
  },
  methods: {
    async generate() {
      const store = this.store;
      this.loading = true;
      await store.run(async () => {
        this.report = await store.api("GET", `/api/report?${this.query}`);
        const res = await fetch(store.withToken(`/api/report.html?${this.query}`));
        this.html = await res.text();
      });
      this.loading = false;
    },
  },
};
</script>

<style>
.bxa-a { color: inherit !important; text-decoration: none !important; margin: 0 !important; }
.bxa-checklist { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 4px 12px; flex: 0 0 auto; }
.bxa-checklist > div { display: flex; align-items: center; gap: 6px; }
.bxa-checklist .md-icon { font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; margin: 0; }
.bxa-ok { color: var(--bxa-ok) !important; }
.bxa-warn { color: var(--bxa-warn) !important; }
.bxa-report { flex: 1; min-height: 240px; width: 100%; border: 1px solid var(--bxa-line); border-radius: 6px; background: #fff; }
</style>
