import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  base: "./",
  build: { assetsInlineLimit: 0 },
  plugins:
    mode === "workspace"
      ? [
          {
            name: "local-pdf-license",
            async generateBundle() {
              const { readFile } = await import("node:fs/promises");
              this.emitFile({
                type: "asset",
                fileName: "PDF.js-LICENSE.txt",
                source: await readFile("node_modules/pdfjs-dist/LICENSE"),
              });
            },
          },
        ]
      : [
          {
            name: "isolate-static-demo",
            apply: "build",
            transformIndexHtml() {
              return [
                {
                  tag: "meta",
                  attrs: {
                    "http-equiv": "Content-Security-Policy",
                    content:
                      "default-src 'self'; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'",
                  },
                  injectTo: "head-prepend",
                },
              ];
            },
          },
        ],
}));
