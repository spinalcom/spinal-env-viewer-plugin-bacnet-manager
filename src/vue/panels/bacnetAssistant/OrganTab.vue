<template>
  <div class="bxa-tab bxa-scroll">
    <div class="bxa-organ-grid">
      <rules-card :store="store" />

      <health-card :store="store" />

      <div class="bxa-card">
        <h4>Organ</h4>
        <table class="bxa-table bxa-props">
          <tbody>
            <tr><td class="bxa-muted">Nom</td><td><b>{{ state.organ.name }}</b></td></tr>
            <tr><td class="bxa-muted">Type</td><td>{{ state.organ.type }}</td></tr>
            <tr v-for="a in attributes" :key="a.key"><td class="bxa-muted">{{ a.key }}</td><td>{{ a.value }}</td></tr>
            <tr><td class="bxa-muted">Nœud</td><td class="bxa-small">{{ state.organ.id }}</td></tr>
          </tbody>
        </table>
        <div class="bxa-row bxa-mt">
          <md-button class="md-dense md-accent" :disabled="!state.organ.canRestart" @click="restart">
            <md-icon>replay</md-icon> Redémarrer l'organ
          </md-button>
          <span class="bxa-small bxa-muted" v-if="!state.organ.canRestart">Disponible quand l'organ tourne sous pm2.</span>
        </div>
      </div>

      <div class="bxa-card">
        <h4>Réseaux ({{ state.networks.length }})</h4>
        <table class="bxa-table">
          <thead><tr><th>Réseau</th><th class="num">Automates</th><th class="num">Points chargés</th></tr></thead>
          <tbody>
            <tr v-for="n in state.networks" :key="n.id">
              <td>{{ n.name }}</td>
              <td class="num">{{ n.devices }}</td>
              <td class="num">{{ pointsOf(n.id) }}</td>
            </tr>
          </tbody>
        </table>
        <div class="bxa-empty" v-if="!state.networks.length">Aucun réseau dans ce contexte.</div>
      </div>

      <div class="bxa-card bxa-howto">
        <h4>Fonctionnement</h4>
        <p>L'assistant ne communique jamais directement avec le réseau BACnet : il dépose des demandes dans le Hub, que l'organ
          <b>{{ state.organ.name }}</b> traite puis met à jour.</p>
        <ul>
          <li><b>Découverte</b> — modèle de découverte (Who-Is broadcast ou ciblé), puis création des automates choisis.</li>
          <li><b>Récupérer les variables</b> — l'organ lit la liste des objets de l'automate et crée / met à jour les endpoints.</li>
          <li><b>Supervision</b> — listener lié au profil de l'automate : intervalles, COV et historisation définis par le profil.</li>
          <li><b>Écrire</b> — demande de pilotage (valeur + priorité) exécutée par l'organ ; la valeur relue remonte dans le graphe.</li>
        </ul>
        <p class="bxa-muted">Si rien ne se passe, vérifiez que l'organ est démarré et connecté au Hub (panneau « Monitor connector »).</p>
      </div>
    </div>
  </div>
</template>

<script>
import RulesCard from "./RulesCard.vue";
import HealthCard from "./HealthCard.vue";

const HIDDEN = new Set(["name", "type", "id", "restart", "bacnetFeatures"]);

export default {
  name: "OrganTab",
  components: { RulesCard, HealthCard },
  props: { store: { type: Object, required: true } },
  data() {
    return { state: this.store.state };
  },
  computed: {
    attributes() {
      return this.state.organ.attributes.filter((a) => !HIDDEN.has(a.key));
    },
  },
  methods: {
    pointsOf(networkId) {
      return this.state.devices.filter((d) => d.networkId === networkId).reduce((n, d) => n + (this.state.pointsLoaded[d.id] ? this.state.pointCounts[d.id] || 0 : 0), 0);
    },
    restart() {
      if (!confirm(`Redémarrer l'organ « ${this.state.organ.name} » ? La supervision sera interrompue quelques secondes.`)) return;
      this.store.run(() => this.store.restartOrgan());
    },
  },
};
</script>

<style>
.bxa-organ-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 10px; align-items: start; }
.bxa-props td:first-child { width: 110px; }
.bxa-howto p, .bxa-howto li { font-size: 12.5px; line-height: 1.5; }
.bxa-howto ul { padding-left: 18px; margin: 6px 0; }
</style>
