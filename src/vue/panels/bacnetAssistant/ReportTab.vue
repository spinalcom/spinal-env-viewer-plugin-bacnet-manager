<template>
  <div class="bxa-tab">
    <div class="bxa-toolbar">
      <select class="bxa-inline" v-if="!state.scope" v-model="scope">
        <option value="">Tous les réseaux</option>
        <option v-for="n in state.networks" :key="n.id" :value="n.id">{{ n.name }}</option>
      </select>
      <input class="bxa-input bxa-inline" v-model="title" placeholder="Titre du rapport" />
      <input class="bxa-input bxa-inline" v-model="author" placeholder="Auteur / entreprise" />
      <md-button class="md-raised md-primary md-dense" :disabled="loading || !state.devices.length" @click="analyse">
        <md-icon>assignment_turned_in</md-icon> {{ loading ? progressLabel : analysed ? "Réanalyser" : "Analyser" }}
      </md-button>
      <span class="bxa-spacer"></span>
      <template v-if="report">
        <md-button class="md-dense" @click="print"><md-icon>print</md-icon> Rapport</md-button>
        <md-button class="md-dense" @click="exportPoints"><md-icon>file_download</md-icon> Points</md-button>
        <md-button class="md-dense" @click="exportFindings"><md-icon>file_download</md-icon> Constats</md-button>
      </template>
    </div>
    <div class="bxa-progress" v-if="loading"><div :style="{ width: progress + '%' }"></div></div>

    <template v-if="report">
      <div class="bxa-kpis">
        <div class="bxa-kpi" :class="scoreClass"><b>{{ report.score }}/100</b><span>score</span></div>
        <div class="bxa-kpi"><b>{{ report.s.devicesWithPoints }}/{{ report.s.devices }}</b><span>automates inventoriés</span></div>
        <div class="bxa-kpi"><b>{{ report.s.pointsWithValue }}/{{ report.s.points }}</b><span>points avec valeur</span></div>
        <div class="bxa-kpi"><b>{{ report.s.monitored }}/{{ report.s.devices }}</b><span>automates supervisés</span></div>
        <div class="bxa-kpi" :class="{ crit: report.crit }"><b>{{ report.crit }}</b><span>critiques</span></div>
        <div class="bxa-kpi" :class="{ warn: report.warn }"><b>{{ report.warn }}</b><span>avertissements</span></div>
      </div>

      <div class="bxa-card bxa-checklist">
        <div v-for="c in report.checklist" :key="c.label">
          <md-icon :class="c.ok ? 'bxa-ok' : 'bxa-warn'">{{ c.ok ? "check_circle" : "warning" }}</md-icon> {{ c.label }}
        </div>
      </div>

      <div class="bxa-table-wrap">
        <table class="bxa-table">
          <thead><tr><th>Niveau</th><th>Automate</th><th>Constat</th></tr></thead>
          <tbody>
            <tr v-for="(f, i) in report.findings" :key="i">
              <td><span class="bxa-tag" :class="f.level">{{ LEVELS[f.level] }}</span></td>
              <td>{{ f.device }}</td>
              <td>{{ f.message }}</td>
            </tr>
          </tbody>
        </table>
        <div class="bxa-empty" v-if="!report.findings.length">Aucun constat : l'intégration est conforme.</div>
      </div>
      <div class="bxa-small bxa-muted">Analyse du {{ new Date(report.at).toLocaleString("fr-FR") }} — données du graphe Spinal.</div>
    </template>
    <div class="bxa-empty" v-else>
      Le rapport vérifie les automates du graphe : identifiants, inventaire des points, valeurs,<br />
      profils et supervision, indicateurs de communication de l'organ et commandes testées.<br /><br />
      Choisissez la portée puis « Analyser ».
    </div>
  </div>
</template>

<script>
import { objectType, commHealth, commStatus, downloadCsv } from "./store";

const LEVELS = { crit: "critique", warn: "avertissement", info: "info" };
const esc = (s) => String(s === undefined || s === null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export default {
  name: "ReportTab",
  props: { store: { type: Object, required: true } },
  data() {
    this.LEVELS = LEVELS;
    return { state: this.store.state, scope: "", title: "Rapport de commissioning BACnet", author: "", loading: false, progress: 0, progressLabel: "", analysed: false, report: null };
  },
  computed: {
    scoreClass() {
      const s = this.report.score;
      return s >= 80 ? "ok" : s >= 50 ? "warn" : "crit";
    },
  },
  watch: {
    scope() {
      if (this.analysed) this.report = this.compute();
    },
  },
  methods: {
    async analyse() {
      const store = this.store;
      this.loading = true;
      this.progress = 0;
      this.progressLabel = "Points…";
      await store.loadAllPoints((done, total) => (this.progress = (done / total) * 70));
      this.progressLabel = "Supervision…";
      await store.run(() => store.loadMonitoring());
      this.progress = 85;
      this.progressLabel = "Communication…";
      await store.run(() => store.loadCommunication());
      this.progress = 100;
      this.loading = false;
      this.analysed = true;
      this.report = this.compute();
    },

    devices() {
      return this.state.devices.filter((d) => !this.scope || d.networkId === this.scope);
    },

    compute() {
      const devices = this.devices();
      const findings = [];
      const add = (level, d, message) => findings.push({ level, device: d ? `${d.name || "(sans nom)"} #${d.deviceId}` : "—", deviceId: d ? d.deviceId : "", message });
      const s = { devices: devices.length, devicesWithPoints: 0, points: 0, pointsWithValue: 0, monitored: 0, withProfile: 0, commKo: 0, commKnown: 0 };

      const byId = new Map();
      const byName = new Map();
      for (const d of this.state.devices) {
        byId.set(d.deviceId, (byId.get(d.deviceId) || []).concat([d]));
        if (d.name) byName.set(d.name, (byName.get(d.name) || []).concat([d]));
      }

      for (const d of devices) {
        const points = this.state.points[d.id] || [];
        const m = this.state.monitoring[d.id] || {};
        const c = this.state.communication[d.id] || {};
        const empty = points.filter((p) => p.value === "" || p.value === null || p.value === undefined).length;

        s.points += points.length;
        s.pointsWithValue += points.length - empty;
        if (points.length) s.devicesWithPoints++;
        if (m.monitored) s.monitored++;
        if (m.profile) s.withProfile++;

        if ((byId.get(d.deviceId) || []).length > 1) add("crit", d, `Device ID ${d.deviceId} utilisé par ${byId.get(d.deviceId).length} automates`);
        if (!d.name) add("warn", d, "Automate sans nom (Object_Name vide)");
        else if ((byName.get(d.name) || []).length > 1) add("warn", d, `Nom « ${d.name} » partagé par plusieurs automates`);
        if (!d.address) add("crit", d, "Adresse IP absente : l'organ ne peut pas joindre l'automate");

        const health = commHealth(c);
        const st = commStatus("bacnet", c.bacnetStatus) || commStatus("ping", c.pingStatus);
        if (health !== "unknown") s.commKnown++;
        if (health === "crit") {
          s.commKo++;
          add("crit", d, `Communication en défaut (${st ? st.label : "?"})`);
        } else if (health === "warn" || Number(c.failedPoints) > 0) add("warn", d, `Communication dégradée${c.failedPoints ? ` : ${c.failedPoints} point(s) en échec` : ""}`);

        if (!points.length) add("warn", d, "Aucun point dans le graphe : lancez « Récupérer les variables »");
        else if (empty) add("warn", d, `${empty} point(s) sur ${points.length} sans valeur`);
        if (!m.profile) add("warn", d, "Aucun profil de supervision lié");
        else if (!m.monitored) add("info", d, `Supervision arrêtée (profil « ${m.profile} »)`);
      }

      const order = { crit: 0, warn: 1, info: 2 };
      findings.sort((a, b) => order[a.level] - order[b.level] || String(a.device).localeCompare(String(b.device)));
      const crit = findings.filter((f) => f.level === "crit").length;
      const warn = findings.filter((f) => f.level === "warn").length;
      const writes = this.state.writes.filter((w) => devices.some((d) => d.deviceId === w.deviceId));
      const has = (re) => findings.some((f) => re.test(f.message));

      return {
        at: Date.now(),
        s,
        crit,
        warn,
        findings,
        writes,
        score: Math.max(0, Math.round(100 - (crit * 60 + warn * 15) / Math.max(1, devices.length))),
        checklist: [
          { ok: !has(/^Device ID/), label: "Device ID uniques" },
          { ok: !has(/sans nom|partagé/), label: "Noms d'automates renseignés et uniques" },
          { ok: !has(/Adresse IP absente/), label: "Adresses renseignées" },
          { ok: s.devices > 0 && s.devicesWithPoints === s.devices, label: "Tous les automates inventoriés" },
          { ok: s.points > 0 && s.pointsWithValue === s.points, label: "Tous les points ont une valeur" },
          { ok: s.devices > 0 && s.withProfile === s.devices, label: "Profils de supervision liés" },
          { ok: s.devices > 0 && s.monitored === s.devices, label: "Supervision démarrée partout" },
          { ok: s.commKnown > 0 && s.commKo === 0, label: "Communication OK (indicateurs de l'organ)" },
          { ok: writes.some((w) => w.result === "success"), label: "Commandes testées (pilotage)" },
        ],
      };
    },

    exportPoints() {
      const rows = [["Réseau", "Automate", "Device ID", "Adresse", "Objet", "Type", "Instance", "Nom", "Description", "Groupe", "Valeur", "Unité"]];
      for (const d of this.devices()) {
        for (const p of this.state.points[d.id] || []) {
          const t = objectType(p.typeId);
          rows.push([d.networkName, d.name, d.deviceId, d.address, t.short + p.instance, t.label, p.instance, p.name, p.description, p.group, p.value, p.unit]);
        }
      }
      downloadCsv("points_bacnet.csv", rows);
    },

    exportFindings() {
      downloadCsv("constats_bacnet.csv", [["Niveau", "Automate", "Device ID", "Constat"]].concat(this.report.findings.map((f) => [LEVELS[f.level], f.device, f.deviceId, f.message])));
    },

    print() {
      const r = this.report;
      const net = this.scope ? (this.state.networks.find((n) => n.id === this.scope) || {}).name : this.state.scope ? this.state.scope.name : "tous les réseaux";
      const devices = this.devices();
      const rows = devices
        .map((d) => {
          const m = this.state.monitoring[d.id] || {};
          const pts = this.state.points[d.id] || [];
          return `<tr><td>${esc(d.deviceId)}</td><td>${esc(d.name)}</td><td>${esc(d.address)}</td><td>${esc(d.networkName)}</td><td>${pts.length}</td><td>${esc(m.profile || "—")}</td><td>${m.monitored ? "oui" : "non"}</td></tr>`;
        })
        .join("");
      const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(this.title)}</title><style>
        body{font:13px/1.45 system-ui,sans-serif;color:#222;margin:32px}h1{margin:0 0 4px}h2{margin:24px 0 8px;font-size:16px}
        .muted{color:#666}.kpis{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}.kpi{border:1px solid #ddd;border-radius:6px;padding:8px 12px;min-width:120px}
        .kpi b{display:block;font-size:20px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e5e5e5;padding:5px 8px;text-align:left}
        th{background:#f5f5f5}.crit{color:#c62828}.warn{color:#e65100}.info{color:#1565c0}ul.check{columns:2;padding-left:18px}
        @media print{body{margin:12mm}}</style></head><body>
        <h1>${esc(this.title)}</h1>
        <div class="muted">Organ ${esc(this.state.organ.name)} — ${esc(net)} — ${new Date(r.at).toLocaleString("fr-FR")}${this.author ? " — " + esc(this.author) : ""}</div>
        <div class="kpis">
          <div class="kpi"><b>${r.score}/100</b>score</div>
          <div class="kpi"><b>${r.s.devicesWithPoints}/${r.s.devices}</b>automates inventoriés</div>
          <div class="kpi"><b>${r.s.pointsWithValue}/${r.s.points}</b>points avec valeur</div>
          <div class="kpi"><b>${r.s.monitored}/${r.s.devices}</b>automates supervisés</div>
          <div class="kpi"><b class="crit">${r.crit}</b>critiques</div><div class="kpi"><b class="warn">${r.warn}</b>avertissements</div>
        </div>
        <h2>Points de contrôle</h2><ul class="check">${r.checklist.map((c) => `<li class="${c.ok ? "" : "warn"}">${c.ok ? "✔" : "✘"} ${esc(c.label)}</li>`).join("")}</ul>
        <h2>Constats (${r.findings.length})</h2>
        <table><tr><th>Niveau</th><th>Automate</th><th>Constat</th></tr>${r.findings.map((f) => `<tr><td class="${f.level}">${LEVELS[f.level]}</td><td>${esc(f.device)}</td><td>${esc(f.message)}</td></tr>`).join("") || '<tr><td colspan="3">Aucun constat</td></tr>'}</table>
        <h2>Automates (${devices.length})</h2>
        <table><tr><th>Device ID</th><th>Nom</th><th>Adresse</th><th>Réseau</th><th>Points</th><th>Profil</th><th>Supervisé</th></tr>${rows}</table>
        <h2>Commandes testées (${r.writes.length})</h2>
        <table><tr><th>Heure</th><th>Automate</th><th>Objet</th><th>Valeur</th><th>Priorité</th><th>Résultat</th></tr>${r.writes.map((w) => `<tr><td>${new Date(w.t).toLocaleTimeString("fr-FR")}</td><td>${esc(w.device)} #${esc(w.deviceId)}</td><td>${esc(w.object)} ${esc(w.point)}</td><td>${esc(w.value)}</td><td>P${esc(w.priority)}</td><td class="${w.result === "success" ? "" : "crit"}">${w.result === "success" ? "OK" : esc(w.error || w.result)}</td></tr>`).join("") || '<tr><td colspan="6">Aucune commande testée pendant la session</td></tr>'}</table>
        </body></html>`;
      const win = window.open("", "_blank");
      if (!win) return this.store.notify("Fenêtre bloquée par le navigateur : autorisez les pop-ups", true);
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 300);
    },
  },
};
</script>

<style>
.bxa-checklist { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 4px 12px; flex: 0 0 auto; }
.bxa-checklist > div { display: flex; align-items: center; gap: 6px; }
.bxa-checklist .md-icon { font-size: 18px !important; width: 18px; min-width: 18px; height: 18px; margin: 0; }
.bxa-ok { color: var(--bxa-ok) !important; }
.bxa-warn { color: var(--bxa-warn) !important; }
</style>
