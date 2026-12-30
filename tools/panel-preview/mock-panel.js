// barre de titre du panneau (DockingPanel du Viewer)
const title = document.querySelector(".dockingPanel .title");
const bacnetAssistantPanel = { panel: { title, setTitle: (text) => { title.textContent = text; } } };
module.exports = { spinalPanelManagerService: { panels: { bacnetAssistantPanel }, openPanel: (name, params) => { window.__opened = { name, params }; } } };
