const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");
const { parse, compileTemplate } = require("vue/compiler-sfc");
const vuePlugin = {
  name: "vue2",
  setup(b) {
    b.onLoad({ filter: /\.vue$/ }, (args) => {
      const src = fs.readFileSync(args.path, "utf8");
      const r = parse({ source: src, filename: args.path }); const descriptor = r.descriptor || r; const errors = r.errors;
      if (errors && errors.length) throw new Error(errors.join("\n"));
      const tpl = compileTemplate({ source: descriptor.template.content, filename: args.path });
      if (tpl.errors.length) throw new Error(args.path + "\n" + tpl.errors.join("\n"));
      const script = (descriptor.script ? descriptor.script.content : "export default {}").replace(/export default/, "const __sfc__ =");
      const css = descriptor.styles.map((s) => s.content).join("\n");
      const code = `${script}\n${tpl.code}\n__sfc__.render = render; __sfc__.staticRenderFns = staticRenderFns;\n` +
        `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s);})();\nexport default __sfc__;`;
      return { contents: code, loader: "js", resolveDir: path.dirname(args.path) };
    });
    b.onResolve({ filter: /^spinal-env-viewer-panel-manager-service$/ }, () => ({ path: path.resolve("mock-panel.js") }));
    // l'accès au Hub (graphe + modèles de l'organ) est remplacé par des données simulées
    b.onResolve({ filter: /^\.\/hub$/ }, () => ({ path: path.resolve("mock-hub.js") }));
    b.onResolve({ filter: /^spinal-env-viewer-plugin-excel-manager-service$/ }, () => ({ path: path.resolve("mock-excel.js") }));
    b.onResolve({ filter: /^exceljs\/dist\/exceljs\.min\.js$/ }, () => ({ path: path.resolve(__dirname, "../../../../../node_modules/exceljs/dist/exceljs.min.js") }));
    b.onResolve({ filter: /^vue$/ }, () => ({ path: require.resolve("vue/dist/vue.runtime.common.js") }));
  },
};
esbuild.build({ entryPoints: ["entry.js"], bundle: true, outfile: "public/bundle.js", format: "iife", plugins: [vuePlugin], define: { "process.env.NODE_ENV": '"development"' }, nodePaths: [path.resolve("node_modules")] })
  .then(() => console.log("built")).catch((e) => { console.error(e.message); process.exit(1); });
