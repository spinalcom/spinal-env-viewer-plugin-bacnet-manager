<!--
Copyright 2021 SpinalCom - www.spinalcom.com

This file is part of SpinalCore.

Please read all of the following terms and conditions
of the Free Software license Agreement ("Agreement")
carefully.

This Agreement is a legally binding contract between
the Licensee (as defined below) and SpinalCom that
sets forth the terms and conditions that govern your
use of the Program. By installing and/or using the
Program, you agree to abide by all the terms and
conditions stated or referenced herein.

If you do not agree to abide by these terms and
conditions, do not demonstrate your acceptance and do
not install or use the Program.
You should have received a copy of the license along
with this file. If not, see
<http://resources.spinalcom.com/licenses.pdf>.
-->

<template>
  <div class="manage_panel_container">
    <div class="manage_container" v-if="pageSelected === PAGES.selection">
      <div class="bulk-toolbar">
        <div class="bulk-monitoring">
          <span class="bulk-title">All devices</span>

          <div class="monitoring-actions">
            <md-button class="md-icon-button md-dense md-primary" aria-label="Start all devices"
              v-tooltip="'Start all devices'" @click="startAllMonitoring">
              <md-icon>play_arrow</md-icon>
            </md-button>

            <md-button class="md-icon-button md-dense" aria-label="Restart all devices"
              v-tooltip="'Restart all devices'" @click="restartAllMonitoring">
              <md-icon>replay</md-icon>
            </md-button>

            <md-button class="md-icon-button md-dense md-accent" aria-label="Stop all devices"
              v-tooltip="'Stop all devices'" @click="stopAllMonitoring">
              <md-icon>stop</md-icon>
            </md-button>
          </div>
        </div>

        <div class="bulk-time-series">
          <span class="bulk-label">Time series</span>
          <md-field class="all-devices-time-series-select" md-inline>
            <label>Apply to all…</label>
            <md-select v-model="allDevicesTimeSeriesMode">
              <md-option :value="null" disabled>Apply to all…</md-option>
              <md-option v-for="option in TIME_SERIES_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </md-option>
            </md-select>
          </md-field>
        </div>
      </div>

      <div class="devices-header" aria-hidden="true">
        <span>Device</span>
        <span>Status</span>
        <span>Actions</span>
        <span>Time series</span>
      </div>

      <div class="devices_list">
        <device-monitoring v-for="item in devices" :ref="item.device.getId().get()" :key="item.device.getId().get()"
          :device="item.device" :profile="item.profile" :context="context" :graph="graph" :network="network"
          :organ="organ" @time-series-change="clearGlobalTimeSeriesMode"></device-monitoring>
      </div>
    </div>

    <div class="state" v-else-if="pageSelected === PAGES.loading">
      <md-progress-spinner md-mode="indeterminate"></md-progress-spinner>
    </div>

    <div class="state" v-else-if="pageSelected === PAGES.error">
      <md-icon class="md-size-5x">close</md-icon>
    </div>
  </div>
</template>

<script>
import DeviceMonitoring from "../components/monitoring/devicemonitor.vue";
import { spinalEventEmitter } from "spinal-env-viewer-plugin-event-emitter";
import utilities from "../../js/utilities";
import { TIME_SERIES_OPTIONS } from "../../js/timeSeriesModes";

const { spinalPanelManagerService } = require("spinal-env-viewer-panel-manager-service");

export default {
  name: "manageDevicesPanel",
  components: {
    "device-monitoring": DeviceMonitoring,
  },
  data() {
    this.PAGES = {
      selection: 0,
      loading: 1,
      creation: 2,
      success: 3,
      error: 4,
    };

    this.context;
    this.graph;
    this.selectedNode;
    this.network;
    this.organ;
    this.TIME_SERIES_OPTIONS = TIME_SERIES_OPTIONS;

    return {
      devices: [],
      pageSelected: this.PAGES.creation,
      allDevicesTimeSeriesMode: null,
    };
  },
  created() {
    spinalEventEmitter.on("deviceProfileContext-ChangeSupervision", () => { });
  },

  methods: {
    async opened({ context, graph, selectedNode }) {
      this.pageSelected = this.PAGES.loading;
      this.allDevicesTimeSeriesMode = null;
      this.setPanelTitle(selectedNode.getName().get()); // change panel title

      try {

        this.context = context;
        this.graph = graph;
        this.selectedNode = selectedNode;
        this.network = await utilities.getNetwork(this.selectedNode, this.context);
        this.organ = await utilities.getOrgan(this.network, this.context);

        this.devices = await this.getBmsDevices(context, selectedNode);


        this.pageSelected = this.PAGES.selection;
      } catch (error) {
        console.error(error);
        this.pageSelected = this.PAGES.error;
      }
    },

    closed() { },

    async getBmsDevices(context, selectedNode) {
      const devices = await utilities.getBmsDevices(context, selectedNode);

      const promises = devices.map(async (device) => {
        const profile = await utilities.getProfilLinkedToDevice(device);
        return { device, profile };
      });

      return Promise.all(promises);
    },

    getReferences() {
      return this.devices.reduce((acc, { device }) => {
        const deviceId = device.getId().get();
        const reference = this.$refs[deviceId] ? this.$refs[deviceId][0] : null;
        if (reference) acc.push(reference);
        return acc;
      }, [])
    },

    async startAllMonitoring() {
      const references = this.getReferences();
      const promisesFunc = [];

      // we create an array of functions to execute them in batch to avoid freezing the UI
      for (const ref of references) {
        const func = async () => {
          const model = await ref.startMonitoring();
          await utilities.waitModelReady(model);
        };

        promisesFunc.push(func);
      }

      // execute them in batch to avoid freezing the UI
      await utilities.consumeBatch(promisesFunc, 30);

    },

    async restartAllMonitoring() {
      const references = this.getReferences();
      const promisesFunc = [];

      for (const ref of references) {
        const func = async () => {
          const model = await ref.restartMonitoring();
          await utilities.waitModelReady(model);
        };

        promisesFunc.push(func);
      }

      await utilities.consumeBatch(promisesFunc, 30);
    },

    async stopAllMonitoring() {

      const references = this.getReferences();
      const promisesFunc = [];

      for (const ref of references) {
        const func = async () => {
          const model = await ref.stopMonitoring();
          await utilities.waitModelReady(model);
        };

        promisesFunc.push(func);
      }

      await utilities.consumeBatch(promisesFunc, 30);
    },



    changeTimeSeries(mode) {
      for (const reference of this.getReferences()) {
        reference.updateTimeSeries(mode);
      }
    },

    clearGlobalTimeSeriesMode() {
      this.allDevicesTimeSeriesMode = null;
    },

    setPanelTitle(title) {
      const titlePrefix = "Manage devices monitoring";
      spinalPanelManagerService.panels.manageDevicesPanel.panel.setTitle(`${titlePrefix} : ${title}`);
    },

    execFunction(array, callback) {
      const promises = array.map((el) => callback(el));
      return Promise.all(promises);
    },
  },
  watch: {
    allDevicesTimeSeriesMode(mode) {
      if (mode === null) return;
      this.changeTimeSeries(mode);
    },
  },
};
</script>

<style scoped>
.manage_panel_container {
  width: 100%;
  height: calc(100% - 15px);
  overflow: hidden;
  --panel-divider: rgba(255, 255, 255, 0.12);
  --panel-muted: rgba(255, 255, 255, 0.64);
}

.manage_panel_container .manage_container {
  width: 100%;
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.manage_panel_container .manage_container .bulk-toolbar {
  width: 100%;
  flex: 0 0 auto;
  min-height: 72px;
  padding: 12px 16px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  border-bottom: 1px solid var(--panel-divider);
  background-color: rgba(0, 0, 0, 0.08);
}

.manage_panel_container .manage_container .bulk-monitoring,
.manage_panel_container .manage_container .bulk-time-series {
  display: flex;
  align-items: center;
}

.manage_panel_container .manage_container .bulk-monitoring {
  gap: 14px;
  flex: 0 0 auto;
}

.manage_panel_container .manage_container .bulk-title {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
}

.manage_panel_container .manage_container .monitoring-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.manage_panel_container .manage_container .monitoring-actions .md-button {
  width: 38px;
  min-width: 38px;
  height: 38px;
  margin: 0;
}

.manage_panel_container .manage_container .bulk-time-series {
  min-width: 250px;
  max-width: 350px;
  flex: 1 1 350px;
  gap: 12px;
  padding-left: 20px;
  border-left: 1px solid var(--panel-divider);
}

.manage_panel_container .manage_container .bulk-label {
  color: var(--panel-muted);
  font-size: 13px;
  white-space: nowrap;
}

.manage_panel_container .manage_container .all-devices-time-series-select {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 40px;
  margin: 0;
  padding-top: 8px;
}

.manage_panel_container .manage_container .devices-header {
  width: 100%;
  min-height: 42px;
  flex: 0 0 42px;
  display: grid;
  grid-template-columns: minmax(120px, 1.3fr) minmax(76px, 0.72fr) 132px minmax(170px, 1.35fr);
  column-gap: 12px;
  align-items: center;
  padding: 0 16px;
  box-sizing: border-box;
  color: var(--panel-muted);
  border-bottom: 1px solid var(--panel-divider);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  background-color: rgba(0, 0, 0, 0.13);
}

.manage_panel_container .manage_container .devices_list {
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.manage_panel_container .state {
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
}

@media (max-width: 560px) {
  .manage_panel_container .manage_container .bulk-toolbar {
    align-items: stretch;
    flex-direction: column;
    gap: 8px;
  }

  .manage_panel_container .manage_container .bulk-monitoring {
    justify-content: space-between;
  }

  .manage_panel_container .manage_container .bulk-time-series {
    width: 100%;
    min-width: 0;
    max-width: none;
    flex-basis: auto;
    padding: 8px 0 0;
    border-top: 1px solid var(--panel-divider);
    border-left: 0;
  }

  .manage_panel_container .manage_container .devices-header {
    grid-template-columns: minmax(105px, 1.1fr) 72px 112px minmax(140px, 1.2fr);
    column-gap: 8px;
    padding: 0 10px;
  }
}
</style>

<style>
.manage_panel_container .manage_container .md-button .md-ripple {
  padding: unset;
}
</style>
