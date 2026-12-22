import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { ProviderManager } from "../src/components/ProviderManager";

const meta = {
  title: "Setup/ProviderManager",
  component: ProviderManager,
  args: {
    provider: "opencode",
    manage: async () => ({
      windows: true,
      tools: {},
      apis: [{ id: "demo", name: "API de demonstração", model: "chat", url: "http://localhost:1234/v1" }],
    }),
  },
} satisfies Meta<typeof ProviderManager>;
export default meta;
export const Custom: StoryObj<typeof meta> = {};
export const Clean: StoryObj<typeof meta> = { args: { provider: null, selectable: true } };
