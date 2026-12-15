import { SpinalContextApp, spinalContextMenuService } from "spinal-env-viewer-context-menu-service";
import { SpinalGraphService } from "spinal-env-viewer-graph-service";
const { spinalPanelManagerService } = require("spinal-env-viewer-panel-manager-service");
import { BACNET_ORGAN_TYPE } from "spinal-model-bacnet";
import { SpinalBmsNetwork } from "spinal-model-bmsnetwork";
import { SIDEBAR } from "../constants";
import utilities from "../../js/utilities";

class IntegrationAssistantBtn extends SpinalContextApp {
   constructor() {
      super("Assistant d'intégration BACnet", "Découverte rapide, inventaire, supervision, pilotage et rapport de commissioning", {
         icon: "assignment_turned_in",
         icon_type: "in",
         backgroundColor: "#FF0000",
         fontColor: "#FFFFFF",
      });
   }

   async isShown(option) {
      const type = option.selectedNode.type.get();
      if (type === BACNET_ORGAN_TYPE) return true;
      if (type !== SpinalBmsNetwork.nodeTypeName) return -1;
      const node = SpinalGraphService.getRealNode(option.selectedNode.id.get());
      const context = SpinalGraphService.getRealNode(option.context.id.get());
      const organ = await utilities.getOrgan(node, context);
      return organ && organ.getType().get() == BACNET_ORGAN_TYPE ? true : -1;
   }

   async action(option) {
      const selectedNode = SpinalGraphService.getRealNode(option.selectedNode.id.get());
      const context = SpinalGraphService.getRealNode(option.context.id.get());
      const isOrgan = selectedNode.getType().get() === BACNET_ORGAN_TYPE;
      // sur l'organ lui-même, le nœud sélectionné EST l'organ ; sur un réseau BMS on remonte à l'organ parent
      const organ = isOrgan ? selectedNode : await utilities.getOrgan(selectedNode, context);
      const networkInfo = selectedNode.getType().get() === SpinalBmsNetwork.nodeTypeName ? selectedNode.info.get() : null;
      spinalPanelManagerService.openPanel("bacnetAssistantPanel", { graph: SpinalGraphService.getGraph(), context, organ, networkInfo });
   }
}

const integrationAssistantBtn = new IntegrationAssistantBtn();
spinalContextMenuService.registerApp(SIDEBAR, integrationAssistantBtn, [3]);

export default integrationAssistantBtn;
