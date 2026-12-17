import solidPlugin from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

const rendererPort = readRendererPort(process.env.ZOYA_DEV_RENDERER_PORT);

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ["@zoya/contracts"] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: ["@zoya/contracts"] })],
    build: {
      rollupOptions: {
        output: {
          format: "cjs",
          entryFileNames: "[name].cjs",
        },
      },
    },
  },
  renderer: {
    plugins: [solidPlugin(), tailwindcss({ optimize: false })],
    server: rendererPort ? { port: rendererPort, strictPort: true } : undefined,
  },
});

function readRendererPort(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1_024 || port > 65_535) {
    throw new Error("ZOYA_DEV_RENDERER_PORT must be an integer from 1024 to 65535.");
  }
  return port;
}
