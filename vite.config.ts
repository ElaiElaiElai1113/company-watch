import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  base: "./",
  build: { assetsInlineLimit: 0 },
  plugins:
    mode === "workspace"
      ? []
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
