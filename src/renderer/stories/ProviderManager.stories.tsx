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
      apis: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          providerId: "demo",
          name: "API de demonstração",
          url: "http://localhost:1234/v1",
          hasKey: true,
          models: [{ id: "00000000-0000-4000-8000-000000000002", model: "chat", name: "Chat" }],
        },
      ],
    }),
  },
} satisfies Meta<typeof ProviderManager>;
export default meta;
export const Custom: StoryObj<typeof meta> = {};
export const Clean: StoryObj<typeof meta> = { args: { provider: null, selectable: true } };
