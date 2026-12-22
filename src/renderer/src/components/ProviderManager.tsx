import type { AgentProviderId, ZoyaDesktopApi } from "@zoya/contracts/ipc";
import { createSignal, For, onSettled, Show } from "solid-js";
import { Button, Input } from "./ui";

type Manage = NonNullable<ZoyaDesktopApi["providerManager"]>;
type ProviderChoice = AgentProviderId | "custom";
type ModelDraft = { id?: string; model: string; name: string };
type ApiEntry = Awaited<ReturnType<Manage>>["apis"][number];

export function ProviderManager(props: { manage: Manage; provider: ProviderChoice | null; selectable?: boolean }) {
  const [data, setData] = createSignal<Awaited<ReturnType<Manage>>>();
  const [busy, setBusy] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [remove, setRemove] = createSignal("");
  const [name, setName] = createSignal("");
  const [url, setUrl] = createSignal("");
  const [key, setKey] = createSignal("");
  const [clearKey, setClearKey] = createSignal(false);
  const [providerId, setProviderId] = createSignal("");
  const [models, setModels] = createSignal<ModelDraft[]>([{ model: "", name: "" }]);
  const [editing, setEditing] = createSignal("");
  const [selected, setSelected] = createSignal<ProviderChoice>("codex");
  const provider = () => props.provider ?? selected();
  const runtimeProvider = () => (provider() === "custom" ? "opencode" : provider());
  const labels: Record<AgentProviderId, string> = { codex: "Codex", claude: "Claude Code", opencode: "OpenCode" };
  const label = () => {
    const activeProvider = provider();
    return activeProvider === "custom" ? "Custom provider" : labels[activeProvider];
  };
  const tool = () => (provider() === "custom" ? undefined : data()?.tools[provider()]);
  const apiEdit = () => data()?.apis.find((api) => api.id === editing());

  function resetForm() {
    setEditing("");
    setProviderId("");
    setName("");
    setUrl("");
    setKey("");
    setClearKey(false);
    setModels([{ model: "", name: "" }]);
  }

  function editApi(api: ApiEntry) {
    setEditing(api.id);
    setProviderId(api.providerId);
    setName(api.name);
    setUrl(api.url);
    setKey("");
    setClearKey(false);
    setModels(api.models.map(({ id, model, name }) => ({ id, model, name })));
    setNotice("");
  }

  async function act(action: string, id = "") {
    setNotice("");
    setBusy(action);
    const target = provider();
    try {
      const request: Record<string, string> = { action, provider: runtimeProvider() };
      if (id) request.id = id;
      if (action === "add" || action === "edit") {
        if (action === "edit") request.id = editing();
        request.providerId = providerId();
        request.name = name();
        request.url = url();
        request.key = key();
        request.clearKey = String(clearKey());
        request.models = JSON.stringify(models());
      }
      if (action === "discover") {
        request.url = url();
        request.key = key();
      }
      const result = await props.manage(request);
      setData(result);
      if (target !== provider()) return;
      if (action === "login" || action === "status") {
        setNotice(
          result.connected
            ? "Conta conectada. Se mudou a instalação, reabra a Zoya para aplicá-la."
            : "Login não confirmado. Entre pelo navegador e verifique novamente.",
        );
        return;
      }
      if (action === "install" && target !== "opencode") {
        setNotice("Instalação verificada. Entre pelo navegador e depois reabra a Zoya.");
        return;
      }
      if (action === "discover") {
        const discovered = result.discoveredModels ?? [];
        const existing = new Map(models().map((model) => [model.model, model]));
        for (const model of discovered) {
          if (!existing.has(model.model)) existing.set(model.model, { model: model.model, name: model.name });
        }
        setModels([...existing.values()]);
        setNotice(`${discovered.length} modelo(s) encontrado(s). Revise e salve.`);
        return;
      }
      if (action === "add" || action === "edit") {
        resetForm();
        setNotice("Provedor salvo. Reabra a Zoya para atualizar a lista de modelos do OpenCode.");
        return;
      }
      if (target === "custom" && action === "remove") {
        setNotice("Endpoint personalizado removido.");
        return;
      }
      if (target === "custom" && action === "default") {
        setNotice("Conexão padrão atualizada para novos agentes OpenCode.");
        return;
      }
      if (action !== "list")
        setNotice(
          action === "test"
            ? "Modelo encontrado. O teste não enviou mensagens."
            : "Feche e reabra a Zoya para aplicar as alterações.",
        );
    } catch (error) {
      if (target === provider()) setNotice(error instanceof Error ? error.message : "Operação indisponível.");
    } finally {
      setBusy("");
      setRemove("");
    }
  }

  function validModels() {
    return models().length > 0 && models().every((model) => model.model.trim() && model.name.trim());
  }

  onSettled(() => {
    void act("list");
  });

  return (
    <section class="provider-manager" aria-label="Gerenciar provedores">
      <Show when={props.selectable}>
        <div class="provider-actions">
          <For each={["codex", "claude", "opencode", "custom"] as const}>
            {(id) => (
              <Button
                type="button"
                aria-pressed={provider() === id ? "true" : "false"}
                disabled={!!busy()}
                onClick={() => {
                  setSelected(id);
                  setNotice("");
                  setRemove("");
                  setKey("");
                  if (id !== "custom") resetForm();
                }}
              >
                {id === "custom" ? "Custom" : labels[id]}
              </Button>
            )}
          </For>
        </div>
      </Show>

      <Show
        when={provider() === "custom"}
        fallback={
          <>
            <strong>Configurar {label()}</strong>
            <Show when={data() && !data()?.windows}>
              <small>
                A instalação gerenciada está disponível no Windows x64. Neste sistema, use uma instalação existente.
              </small>
            </Show>
            <small>
              {tool()
                ? `${tool()?.home ? "Instalação da Zoya" : "Instalação local"} ${tool()?.version ?? ""} · ${tool()?.executable}`
                : "Localize o programa existente ou instale uma cópia separada."}
            </small>
            <div class="provider-actions">
              <Show when={data()?.windows}>
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={!!busy()}
                  onClick={() => void act("install")}
                >
                  {tool()?.home ? `Reinstalar ${label()}` : `Instalar ${label()} · recomendado`}
                </Button>
              </Show>
              <Button type="button" size="sm" disabled={!!busy()} onClick={() => void act("local")}>
                Detectar instalada
              </Button>
              <Button type="button" size="sm" disabled={!!busy()} onClick={() => void act("browse")}>
                Localizar arquivo
              </Button>
              <Show when={tool()?.home}>
                <Button
                  type="button"
                  size="sm"
                  disabled={!!busy()}
                  onClick={() => (remove() === provider() ? void act("uninstall") : setRemove(provider()))}
                >
                  {remove() === provider() ? "Confirmar remoção do programa" : "Remover cópia"}
                </Button>
              </Show>
              <Show when={tool() && provider() !== "opencode"}>
                <Button type="button" size="sm" disabled={!!busy()} onClick={() => void act("login")}>
                  Entrar com {provider() === "codex" ? "ChatGPT" : "Claude"} no navegador
                </Button>
                <Button type="button" size="sm" disabled={!!busy()} onClick={() => void act("status")}>
                  Verificar login
                </Button>
              </Show>
            </div>
            <small>
              A instalação limpa usa um perfil separado e preserva a conta ao reinstalar. A instalação local de Codex ou
              Claude usa suas configurações pessoais.
            </small>
          </>
        }
      >
        <strong>Connected providers</strong>
        <small>Endpoints compatíveis com OpenAI Chat Completions · Runtime: OpenCode</small>
        <For each={data()?.apis ?? []}>
          {(api) => (
            <div class="provider-custom-entry">
              <div>
                <strong>{api.name}</strong>
                <small>
                  {api.providerId} · {api.url} · {api.models.length} modelo(s) ·{" "}
                  {api.hasKey ? "API key saved" : "Sem chave"} · Executa em OpenCode
                </small>
                <small>{api.models.map((model) => model.name).join(", ")}</small>
              </div>
              <div class="provider-actions">
                <Show when={api.id !== data()?.apis[0]?.id}>
                  <Button type="button" size="xs" disabled={!!busy()} onClick={() => void act("default", api.id)}>
                    Definir como padrão
                  </Button>
                </Show>
                <Button type="button" size="xs" disabled={!!busy()} onClick={() => editApi(api)}>
                  Editar
                </Button>
                <Button
                  type="button"
                  size="xs"
                  disabled={!!busy()}
                  onClick={() => (remove() === api.id ? void act("remove", api.id) : setRemove(api.id))}
                >
                  {remove() === api.id ? "Confirmar remoção" : "Remover"}
                </Button>
              </div>
            </div>
          )}
        </For>

        <strong>{apiEdit() ? `Editar ${apiEdit()?.name}` : "Adicionar provedor personalizado"}</strong>
        <label>
          Provider ID
          <Input
            value={providerId()}
            onInput={(event) => setProviderId(event.currentTarget.value.toLowerCase())}
            placeholder="ollama"
          />
        </label>
        <small>Use letras minúsculas, números, hífens ou sublinhados.</small>
        <label>
          Nome de exibição
          <Input value={name()} onInput={(event) => setName(event.currentTarget.value)} placeholder="Ollama" />
        </label>
        <label>
          URL base
          <Input
            value={url()}
            onInput={(event) => setUrl(event.currentTarget.value)}
            placeholder="https://api.example.com/v1"
          />
        </label>
        <label>
          Chave da API · opcional
          <Input
            type="password"
            autocomplete="off"
            value={key()}
            onInput={(event) => setKey(event.currentTarget.value)}
          />
        </label>
        <Show when={apiEdit()?.hasKey}>
          <small>A chave está armazenada com proteção do sistema. Deixe em branco para mantê-la.</small>
          <label>
            <input
              type="checkbox"
              checked={clearKey()}
              onChange={(event) => setClearKey(event.currentTarget.checked)}
            />
            Remover chave armazenada
          </label>
        </Show>
        <div class="provider-custom-models">
          <strong>Modelos</strong>
          <div class="provider-actions">
            <Button type="button" size="sm" disabled={!!busy() || !url()} onClick={() => void act("discover")}>
              Encontrar modelos
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!!busy()}
              onClick={() => setModels([...models(), { model: "", name: "" }])}
            >
              Adicionar modelo
            </Button>
          </div>
          <For each={models()}>
            {(model, index) => (
              <div class="provider-custom-model-row">
                <Input
                  aria-label={`ID do modelo ${index() + 1}`}
                  value={model.model}
                  onInput={(event) =>
                    setModels(
                      models().map((entry, item) =>
                        item === index() ? { ...entry, model: event.currentTarget.value } : entry,
                      ),
                    )
                  }
                  placeholder="ID do modelo"
                />
                <Input
                  aria-label={`Nome do modelo ${index() + 1}`}
                  value={model.name}
                  onInput={(event) =>
                    setModels(
                      models().map((entry, item) =>
                        item === index() ? { ...entry, name: event.currentTarget.value } : entry,
                      ),
                    )
                  }
                  placeholder="Nome de exibição"
                />
                <Button
                  type="button"
                  size="xs"
                  aria-label={`Remover modelo ${index() + 1}`}
                  disabled={!!busy() || models().length < 2}
                  onClick={() => setModels(models().filter((_, item) => item !== index()))}
                >
                  Remover
                </Button>
              </div>
            )}
          </For>
        </div>
        <div class="provider-actions">
          <Show when={apiEdit()}>
            <Button type="button" size="sm" disabled={!!busy()} onClick={resetForm}>
              Cancelar edição
            </Button>
          </Show>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!!busy() || !providerId() || !name() || !url() || !validModels()}
            onClick={() => void act(apiEdit() ? "edit" : "add")}
          >
            {apiEdit() ? "Salvar alterações" : "Salvar provedor"}
          </Button>
        </div>
      </Show>

      <Show when={busy()}>
        <div class="provider-actions">
          <span>
            {busy() === "install"
              ? "Baixando e verificando…"
              : busy() === "login"
                ? "Conclua o login na janela aberta; a Zoya verificará quando terminar…"
                : busy() === "discover"
                  ? "Consultando modelos…"
                  : "Aguarde…"}
          </span>
          <Button type="button" size="xs" onClick={() => void props.manage({ action: "cancel" })}>
            Cancelar
          </Button>
        </div>
      </Show>
      <Show when={notice()}>
        <span role="status">{notice()}</span>
      </Show>
    </section>
  );
}
