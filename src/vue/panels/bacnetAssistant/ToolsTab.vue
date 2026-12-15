<template>
  <div class="bxa-tab bxa-scroll">
    <div class="bxa-cards">
      <div class="bxa-card">
        <h4>Alarmes actives</h4>
        <p class="bxa-muted">GetEventInformation (repli GetAlarmSummary) sur tout le réseau.</p>
        <md-button class="md-dense" @click="alarms"><md-icon>notifications_active</md-icon> Interroger</md-button>
        <table class="bxa-table" v-if="alarmList">
          <thead><tr><th>Automate</th><th>Objet</th><th>État</th></tr></thead>
          <tbody>
            <tr v-for="(a, i) in alarmList" :key="i"><td>{{ a.device }}</td><td>{{ a.label }}</td><td><span class="bxa-tag warn">{{ a.eventState }}</span></td></tr>
          </tbody>
        </table>
        <p class="bxa-muted" v-if="alarmList && !alarmList.length">Aucune alarme active remontée.</p>
      </div>

      <div class="bxa-card">
        <h4>Synchronisation horaire</h4>
        <p class="bxa-muted">TimeSynchronization vers un automate ou tout le réseau, et contrôle de dérive.</p>
        <div class="bxa-row">
          <select class="bxa-inline" v-model="tsDevice">
            <option value="all">Tout le réseau (broadcast)</option>
            <option v-for="d in devices" :key="d.key" :value="d.key">{{ d.name }} #{{ d.deviceId }}</option>
          </select>
          <label class="bxa-check"><input type="checkbox" v-model="tsUtc" /> UTC</label>
        </div>
        <div class="bxa-row">
          <md-button class="md-dense" :disabled="readOnly" @click="timeSync"><md-icon>schedule</md-icon> Synchroniser</md-button>
          <md-button class="md-dense" :disabled="tsDevice === 'all'" @click="clock"><md-icon>av_timer</md-icon> Contrôler la dérive</md-button>
        </div>
        <p class="bxa-muted">{{ tsMsg }}</p>
      </div>

      <div class="bxa-card">
        <h4>Rechercher un objet (Who-Has)</h4>
        <div class="bxa-row">
          <input class="bxa-input bxa-search" v-model="whName" placeholder="Nom exact de l'objet" @keyup.enter="whoHas" />
          <md-button class="md-dense" :disabled="!whName" @click="whoHas"><md-icon>search</md-icon></md-button>
        </div>
        <ul v-if="whList">
          <li v-for="(x, i) in whList" :key="i">Device {{ x.deviceId }} @ {{ x.address }} — {{ x.objectId && x.objectId.type }}:{{ x.objectId && x.objectId.instance }}</li>
          <li class="bxa-muted" v-if="!whList.length">Aucune réponse</li>
        </ul>
      </div>

      <div class="bxa-card">
        <h4>Doublons de Device ID</h4>
        <p class="bxa-muted">Deux automates avec le même Device Instance provoquent des pertes de communication.</p>
        <md-button class="md-dense" @click="duplicates"><md-icon>content_copy</md-icon> Vérifier</md-button>
        <ul v-if="dupList">
          <li v-for="x in dupList" :key="x.deviceId"><b>Device {{ x.deviceId }}</b> : {{ x.addresses.join(", ") }}</li>
          <li class="bxa-muted" v-if="!dupList.length">Aucun doublon</li>
        </ul>
      </div>

      <div class="bxa-card">
        <h4>Lecture libre</h4>
        <div class="bxa-three">
          <label class="bxa-label">Automate
            <select v-model="rd.device"><option v-for="d in devices" :key="d.key" :value="d.key">{{ d.name }} #{{ d.deviceId }}</option></select>
          </label>
          <label class="bxa-label">Objet<input class="bxa-input" v-model="rd.object" placeholder="2:1" /></label>
          <label class="bxa-label">Propriété<input class="bxa-input" v-model="rd.prop" placeholder="85" /></label>
        </div>
        <md-button class="md-dense" :disabled="!rd.device || !rd.object" @click="read"><md-icon>input</md-icon> Lire</md-button>
        <pre class="bxa-out" v-if="rdOut">{{ rdOut }}</pre>
      </div>

      <div class="bxa-card">
        <h4>Redémarrage à distance</h4>
        <p class="bxa-muted">ReinitializeDevice : la régulation est interrompue pendant le redémarrage.</p>
        <div class="bxa-row">
          <select class="bxa-inline" v-model="ri.device"><option v-for="d in devices" :key="d.key" :value="d.key">{{ d.name }} #{{ d.deviceId }}</option></select>
          <select class="bxa-inline" v-model="ri.state"><option value="warmstart">Warm start</option><option value="coldstart">Cold start</option></select>
          <input class="bxa-input bxa-inline" style="width: 140px" type="password" v-model="ri.password" placeholder="Mot de passe" />
          <md-button class="md-dense md-accent" :disabled="!ri.device || readOnly" @click="reinit"><md-icon>power_settings_new</md-icon> Redémarrer</md-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: "ToolsTab",
  props: { store: { type: Object, required: true } },
  data() {
    return {
      state: this.store.state,
      alarmList: null,
      tsDevice: "all",
      tsUtc: false,
      tsMsg: "",
      whName: "",
      whList: null,
      dupList: null,
      rd: { device: "", object: "", prop: "85" },
      rdOut: "",
      ri: { device: "", state: "warmstart", password: "" },
    };
  },
  computed: {
    devices() {
      return [...this.state.devices].sort((a, b) => a.deviceId - b.deviceId);
    },
    readOnly() {
      return !!(this.state.status && this.state.status.readOnly);
    },
  },
  methods: {
    alarms() {
      this.store.run(async () => (this.alarmList = await this.store.api("GET", "/api/alarms")));
    },
    timeSync() {
      this.store.run(async () => {
        const r = await this.store.api("POST", "/api/timesync", { deviceKey: this.tsDevice, utc: this.tsUtc });
        this.tsMsg = `Heure envoyée (${new Date(r.at).toLocaleString("fr-FR")})`;
      });
    },
    clock() {
      this.store.run(async () => {
        const r = await this.store.api("GET", `/api/devices/${encodeURIComponent(this.tsDevice)}/clock`);
        this.tsMsg = r.supported ? `Heure automate ${new Date(r.deviceTime).toLocaleString("fr-FR")} — dérive ${r.driftS > 0 ? "+" : ""}${r.driftS} s` : "Local_Date / Local_Time non disponibles";
      });
    },
    whoHas() {
      this.store.run(async () => (this.whList = await this.store.api("POST", "/api/whohas", { name: this.whName })));
    },
    duplicates() {
      this.store.run(async () => (this.dupList = await this.store.api("GET", "/api/duplicates")));
    },
    read() {
      this.store.run(async () => {
        const r = await this.store.api("POST", "/api/read", { deviceKey: this.rd.device, object: this.rd.object.trim(), propertyId: Number(this.rd.prop || 85) });
        this.rdOut = JSON.stringify(r, null, 2);
      });
    },
    reinit() {
      const d = this.store.device(this.ri.device);
      if (!confirm(`Redémarrer « ${d && d.name} » (#${d && d.deviceId}) en ${this.ri.state} ?`)) return;
      this.store.run(async () => {
        await this.store.api("POST", `/api/devices/${encodeURIComponent(this.ri.device)}/reinitialize`, { state: this.ri.state, password: this.ri.password || undefined, confirm: true });
        this.store.notify("Commande de redémarrage acceptée");
      });
    },
  },
};
</script>

<style>
.bxa-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap: 10px; }
.bxa-cards .bxa-card .bxa-row { margin: 4px 0; }
.bxa-three { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 0 8px; }
.bxa-out { background: var(--bxa-input); border: 1px solid var(--bxa-line); border-radius: 4px; padding: 8px; max-height: 180px; overflow: auto; font-size: 12px; }
</style>
