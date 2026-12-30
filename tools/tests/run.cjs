/*
 * Tests du plugin (modules sans dépendance Studio : profils, cibles, formatage).
 * Les sources sont des modules ES : chaque test est regroupé avec esbuild (celui de tools/panel-preview)
 * puis lancé avec le lanceur de tests de Node.
 *   cd tools/panel-preview && npm install   (une fois)
 *   npm test                                 (depuis la racine du plugin)
 */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");

let esbuild;
try {
	esbuild = require(require.resolve("esbuild", { paths: [path.join(__dirname, "../panel-preview")] }));
} catch (e) {
	console.error("esbuild introuvable : lancez « npm install » dans tools/panel-preview");
	process.exit(1);
}

const tests = fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.js"));
const out = fs.mkdtempSync(path.join(os.tmpdir(), "bacnet-plugin-tests-"));
try {
	const files = tests.map((f) => {
		const outfile = path.join(out, f.replace(/\.js$/, ".cjs"));
		esbuild.buildSync({ entryPoints: [path.join(__dirname, f)], bundle: true, platform: "node", format: "cjs", outfile, logLevel: "error", external: ["node:*"], nodePaths: [path.join(__dirname, "../panel-preview/node_modules")] });
		return outfile;
	});
	const r = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
	process.exitCode = r.status === null ? 1 : r.status;
} finally {
	fs.rmSync(out, { recursive: true, force: true });
}
