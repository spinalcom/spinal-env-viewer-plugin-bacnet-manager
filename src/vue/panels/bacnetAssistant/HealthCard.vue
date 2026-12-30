<!-- Santé de l'organ et du service BACnet, lue à la demande -->
<template>
  <div class="bxa-card">
    <div class="bxa-row">
      <h4>Santé</h4>
      <span class="bxa-spacer"></span>
      <span class="bxa-small bxa-muted" v-if="h">lue à {{ new Date(h.readAt).toLocaleTimeString("fr-FR") }}</span>
      <button v-if="supported" class="bxa-link" type="button" :disabled="health.loading" @click="store.loadHealth()">{{ health.loading ? "lecture…" : "actualiser" }}</button>
    </div>
    <p class="bxa-small bxa-muted" v-if="!supported">Disponible avec un organ à jour.</p>
    <p class="bxa-small bxa-error" v-if="health.error">Lecture impossible : {{ health.error }}</p>
    <table class="bxa-table bxa-props" v-if="h">
      <tbody>
        <tr><td class="bxa-muted">Organ</td><td>version {{ h.organ.version }} · démarré depuis {{ duration(h.organ.uptimeS) }}</td></tr>
        <tr>
          <td class="bxa-muted">Mémoire</td>
          <td>
            <span class="bxa-pill" :class="memTone">{{ h.organ.memory.heapMB }} / {{ h.organ.memory.heapLimitMB }} Mo</span>
            <small> · {{ h.organ.memory.rssMB }} Mo au total</small>
          </td>
        </tr>
        <tr>
          <td class="bxa-muted">Service BACnet</td>
          <td>
            <span class="bxa-pill" :class="h.service.ok ? 'ok' : 'crit'">{{ h.service.ok ? `répond en ${h.service.responseMs} ms` : "ne répond pas" }}</span>
            <div class="bxa-small bxa-muted">version {{ h.service.version || "inconnue" }}{{ h.service.uptimeS !== undefined ? " · démarré depuis " + duration(h.service.uptimeS) : "" }} · {{ h.service.hostedHere ? "hébergé par cet organ" : "hébergé par un autre programme" }}</div>
            <div class="bxa-small bxa-warn" v-if="h.service.outdated">plus ancien que la version attendue par l'organ ({{ h.service.expectedVersion }}) : mettez à jour spinal-bacnet-service puis redémarrez</div>
            <div class="bxa-small bxa-error" v-if="h.service.error">{{ h.service.error }}</div>
          </td>
        </tr>
        <tr v-if="access">
          <td class="bxa-muted">Accès au service</td>
          <td>
            <span class="bxa-pill" :class="access.tone">{{ access.label }}</span>
            <div class="bxa-small bxa-warn" v-if="access.programs.length">sans la clé : {{ access.programs.join(", ") }}</div>
            <div class="bxa-small bxa-muted">{{ access.help }}</div>
          </td>
        </tr>
        <tr v-if="h.service.ok"><td class="bxa-muted">Requêtes BACnet</td><td>{{ sum(h.service.running) }} en cours · {{ sum(h.service.queued) }} en attente</td></tr>
        <tr v-if="h.service.reducedPackets">
          <td class="bxa-muted">Réseau</td>
          <td v-if="!h.service.reducedPackets.length"><span class="bxa-pill ok">aucune grande réponse perdue</span></td>
          <td v-else>
            <span class="bxa-pill warn">grandes réponses perdues : {{ h.service.reducedPackets.length }} automate(s)</span>
            <div class="bxa-small bxa-muted" :title="h.service.reducedPackets.map((r) => r.address).join(', ')">Lus en paquets de 1024 octets. Vérifiez la taille des paquets (MTU) du VPN ou du routeur : {{ h.service.reducedPackets.slice(0, 4).map((r) => r.address).join(", ") }}{{ h.service.reducedPackets.length > 4 ? "…" : "" }}</div>
          </td>
        </tr>
        <tr><td class="bxa-muted">Supervision</td><td>{{ h.monitoring.devices }} automate(s) · {{ h.monitoring.intervals }} fréquence(s) de lecture</td></tr>
        <tr><td class="bxa-muted">Lecture d'objets</td><td>{{ h.objectReads.running }} en cours · {{ h.objectReads.waiting }} en file</td></tr>
        <tr><td class="bxa-muted">Temporaires</td><td>{{ h.timedReleases }} commande(s) à relâcher</td></tr>
      </tbody>
    </table>
  </div>
</template>

<script>
import { serviceAccess } from "./format";

export default {
  name: "HealthCard",
  props: { store: { type: Object, required: true } },
  computed: {
    health() {
      return this.store.state.health;
    },
    h() {
      return this.health.data;
    },
    access() {
      return serviceAccess(this.h.service);
    },
    supported() {
      return this.store.has("health");
    },
    memTone() {
      const m = this.h.organ.memory;
      const ratio = m.heapMB / (m.heapLimitMB || 1);
      return ratio > 0.9 ? "crit" : ratio > 0.75 ? "warn" : "ok";
    },
  },
  created() {
    if (this.supported && !this.h && !this.health.loading) this.store.loadHealth();
  },
  methods: {
    /** nombre, liste de travaux, ou nombres par file { interactive: 1, bulk: 3 } */
    sum(value) {
      if (typeof value === "number") return value;
      if (Array.isArray(value)) return value.length;
      return Object.values(value || {}).reduce((a, n) => a + (Number(n) || 0), 0);
    },
    duration(s) {
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : m ? `${m} min` : `${s} s`;
    },
  },
};
</script>
