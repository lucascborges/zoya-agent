import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import type { ZoyaDesktopApi } from "@zoya/contracts/ipc";
import { expect, it, vi } from "vitest";
import { ProviderManager } from "./ProviderManager";

type Manage = NonNullable<ZoyaDesktopApi["providerManager"]>;

it("offers custom endpoints as a distinct provider and discovers models for OpenCode", async () => {
  const manage = vi.fn<Manage>(async (input) => ({
    tools: {},
    windows: false,
    apis: [],
    ...(input.action === "discover" ? { discoveredModels: [{ model: "local-chat", name: "Local Chat" }] } : {}),
  }));
  render(() => <ProviderManager manage={manage} provider={null} selectable />);

  const customTab = await screen.findByRole("button", { name: "Custom" });
  await waitFor(() => expect(customTab).not.toBeDisabled());
  await fireEvent.click(customTab);
  expect(await screen.findByText(/Runtime: OpenCode/)).toBeInTheDocument();

  await fireEvent.input(screen.getByRole("textbox", { name: "Provider ID" }), {
    target: { value: "local-llm" },
  });
  await fireEvent.input(screen.getByRole("textbox", { name: "Nome de exibição" }), {
    target: { value: "Local model server" },
  });
  await fireEvent.input(screen.getByRole("textbox", { name: "URL base" }), {
    target: { value: "http://localhost:1234/v1" },
  });
  await fireEvent.click(screen.getByRole("button", { name: "Encontrar modelos" }));

  expect(await screen.findByDisplayValue("local-chat")).toBeInTheDocument();
  expect(screen.getByDisplayValue("Local Chat")).toBeInTheDocument();
  await fireEvent.click(screen.getByRole("button", { name: "Remover modelo 1" }));
  await fireEvent.click(screen.getByRole("button", { name: "Salvar provedor" }));
  await waitFor(() => expect(manage).toHaveBeenCalledWith(expect.objectContaining({ action: "add" })));
  const save = manage.mock.calls.find(([input]) => input.action === "add")?.[0];
  expect(save?.provider).toBe("opencode");
  expect(save?.providerId).toBe("local-llm");
  expect(JSON.parse(save?.models ?? "[]")).toEqual([{ model: "local-chat", name: "Local Chat" }]);
});

it("lists configured custom providers with edit and remove controls", async () => {
  const entry = {
    id: "00000000-0000-4000-8000-000000000001",
    providerId: "local-llm",
    name: "Local model server",
    url: "http://localhost:1234/v1",
    hasKey: true,
    models: [{ id: "00000000-0000-4000-8000-000000000001", model: "chat", name: "Chat" }],
  };
  const manage: Manage = vi.fn(async () => ({ tools: {}, windows: false, apis: [entry] }));
  render(() => <ProviderManager manage={manage} provider="custom" />);

  expect(await screen.findByText("Local model server")).toBeInTheDocument();
  await fireEvent.click(screen.getByRole("button", { name: "Editar" }));
  expect(screen.getByRole("textbox", { name: "Provider ID" })).toHaveValue("local-llm");
  expect(screen.getByRole("textbox", { name: "ID do modelo 1" })).toHaveValue("chat");
  await fireEvent.click(screen.getByRole("button", { name: "Cancelar edição" }));
  await fireEvent.click(screen.getByRole("button", { name: "Remover" }));
  await fireEvent.click(screen.getByRole("button", { name: "Confirmar remoção" }));
  await waitFor(() => expect(manage).toHaveBeenCalledWith(expect.objectContaining({ action: "remove", id: entry.id })));
});
