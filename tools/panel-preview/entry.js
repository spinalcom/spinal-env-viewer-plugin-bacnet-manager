import Vue from "vue";
import VueMaterial from "vue-material";
import Panel from "../../src/vue/panels/bacnetAssistant/BacnetAssistantPanel.vue";
Vue.use(VueMaterial);
const Ctor = Vue.extend(Panel);
const vm = new Ctor().$mount("#panel");
window.__vm = vm;
// le Hub est simulé par mock-hub.js : l'organ et le contexte ne sont que des jetons
// ?net=net-b : ouvert depuis un sous-réseau
const net = new URLSearchParams(location.search).get("net");
const names = { "net-a": "GTB Bâtiment A", "net-b": "Chaufferie" };
vm.opened({ graph: {}, context: {}, organ: { id: "organ-1" }, networkInfo: net ? { id: net, name: names[net] || net } : null });
