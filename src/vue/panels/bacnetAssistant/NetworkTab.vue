<template>
  <div class="bxa-tab bxa-scroll">
    <div class="bxa-card bxa-network">
      <h4>Client BACnet/IP de l'assistant</h4>
      <p class="bxa-muted">
        Interface et port utilisés pour dialoguer avec les automates. Quand l'assistant tourne dans l'organ, il utilise
        un port local séparé ({{ form.localPort || "—" }}) pour cohabiter avec spinal-bacnet-service.
      </p>
      <div class="bxa-grid2">
        <label class="bxa-label">Nom du site<input class="bxa-input" v-model="form.site" placeholder="ex. Siège – Bâtiment A" /></label>
        <label class="bxa-label">Interface (IP locale)<input class="bxa-input" v-model="form.interface" placeholder="auto" /></label>
        <label class="bxa-label">Port BACnet des automates<input class="bxa-input" type="number" v-model="form.port" placeholder="47808" /></label>
        <label class="bxa-label">Port UDP local<input class="bxa-input" type="number" v-model="form.localPort" placeholder="identique" /></label>
        <label class="bxa-label">Adresse de broadcast<input class="bxa-input" v-model="form.broadcastAddress" placeholder="255.255.255.255" /></label>
        <label class="bxa-label">APDU timeout (ms)<input class="bxa-input" type="number" v-model="form.apduTimeout" placeholder="3000" /></label>
        <label class="bxa-label">BBMD (foreign device)<input class="bxa-input" v-model="form.bbmdAddress" placeholder="10.0.0.1" /></label>
        <label class="bxa-label">Port / TTL BBMD
          <span class="bxa-row"><input class="bxa-input" type="number" v-model="form.bbmdPort" placeholder="47808" style="flex: 1" /><input class="bxa-input" type="number" v-model="form.bbmdTtl" placeholder="300" style="flex: 1" /></span>
        </label>
      </div>
      <div class="bxa-row bxa-mt">
        <md-button class="md-raised md-primary" @click="apply"><md-icon>check</md-icon> Appliquer</md-button>
        <span class="bxa-muted">{{ msg }}</span>
      </div>
    </div>

    <div class="bxa-card" v-if="state.status && state.status.pollGroups && state.status.pollGroups.length">
      <h4>Groupes de polling actifs</h4>
      <table class="bxa-table">
        <thead><tr><th>Automate</th><th class="num">Intervalle</th><th class="num">Points</th><th class="num">Durée dernier cycle</th><th class="num">Cycles sautés</th></tr></thead>
        <tbody>
          <tr v-for="g in state.status.pollGroups" :key="g.deviceKey + g.intervalMs">
            <td>{{ deviceName(g.deviceKey) }}</td>
            <td class="num">{{ g.intervalMs / 1000 }} s</td>
            <td class="num">{{ g.points }}</td>
            <td class="num">{{ g.lastDurationMs == null ? "—" : g.lastDurationMs + " ms" }}</td>
            <td class="num">{{ g.overruns }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script>
export default {
  name: "NetworkTab",
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state, form: {}, msg: "" };
  },
  created() {
    this.store.run(async () => {
      await this.store.loadStatus();
      this.fill();
    });
  },
  methods: {
    fill() {
      const s = this.state.status || {};
      const n = s.network || {};
      this.form = {
        site: s.site || "",
        interface: n.interface || "",
        port: n.port || "",
        localPort: n.localPort || "",
        broadcastAddress: n.broadcastAddress || "",
        apduTimeout: n.apduTimeout || "",
        bbmdAddress: (n.bbmd && n.bbmd.address) || "",
        bbmdPort: (n.bbmd && n.bbmd.port) || "",
        bbmdTtl: (n.bbmd && n.bbmd.ttl) || "",
      };
    },
    deviceName(key) {
      const d = this.store.device(key);
      return d ? `${d.name} #${d.deviceId}` : key;
    },
    apply() {
      const f = this.form;
      const num = (v) => (v === "" || v === null ? undefined : Number(v));
      this.store.run(async () => {
        await this.store.api("PUT", "/api/network", {
          interface: f.interface || undefined,
          port: num(f.port),
          localPort: num(f.localPort),
          broadcastAddress: f.broadcastAddress || undefined,
          apduTimeout: num(f.apduTimeout),
          bbmd: f.bbmdAddress ? { address: f.bbmdAddress, port: num(f.bbmdPort) || 47808, ttl: num(f.bbmdTtl) || 300 } : null,
        });
        await this.store.api("PUT", "/api/site", { site: f.site });
        await this.store.loadStatus();
        this.fill();
        this.msg = "Paramètres appliqués, abonnements COV recréés.";
        this.store.notify("Client BACnet reconfiguré");
      });
    },
  },
};
</script>

<style>
.bxa-network { max-width: 820px; }
.bxa-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.bxa-tab > .bxa-card + .bxa-card { margin-top: 10px; }
</style>
