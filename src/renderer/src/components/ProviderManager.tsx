import type { AgentProviderId, ZoyaDesktopApi } from "@zoya/contracts/ipc";
import { createSignal, For, onSettled, Show } from "solid-js";
import { Button, Input } from "./ui";

type Manage = NonNullable<ZoyaDesktopApi["providerManager"]>;
export function ProviderManager(props: { manage: Manage; provider: AgentProviderId | null; selectable?: boolean }) {
  const [data, setData] = createSignal<Awaited<ReturnType<Manage>>>();
  const [busy, setBusy] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [remove, setRemove] = createSignal("");
  const [name, setName] = createSignal("");
  const [url, setUrl] = createSignal("");
  const [model, setModel] = createSignal("");
  const [key, setKey] = createSignal("");
  const [selected, setSelected] = createSignal<AgentProviderId>("codex");
  const provider = () => props.provider ?? selected();
  const labels = { codex: "Codex", claude: "Claude Code", opencode: "OpenCode" };
  const label = () => labels[provider()];
  const tool = () => data()?.tools[provider()];
  async function act(action: string, id = "") {
    setNotice("");
    setBusy(action);
    const target = provider();
    try {
      const result = await props.manage({
        action,
        provider: provider(),
        id,
        ...(action === "add" || action === "test" ? { name: name(), url: url(), model: model(), key: key() } : {}),
      });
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
      if (action === "add") {
        setName("");
        setUrl("");
        setModel("");
        setKey("");
      }
      if (action !== "list")
        setNotice(
          action === "test"
            ? "Modelo encontrado. O teste não enviou mensagens."
            : "Feche e reabra a Zoya para aplicar as alterações.",
        );
    } catch (e) {
      if (target === provider()) setNotice(e instanceof Error ? e.message : "Operação indisponível.");
    } finally {
      setBusy("");
      setRemove("");
    }
  }
  onSettled(() => {
    void act("list");
  });
  return (
    <section class="provider-manager" aria-label="Gerenciar provedores">
      <Show when={props.selectable}>
        <div class="provider-actions">
          <For each={["codex", "claude", "opencode"] as const}>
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
                }}
              >
                {labels[id]}
              </Button>
            )}
          </For>
        </div>
      </Show>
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
          <Button type="button" size="sm" variant="primary" disabled={!!busy()} onClick={() => void act("install")}>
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
      <Show when={provider() === "opencode"}>
        <strong>API personalizada · OpenCode</strong>
        <small>Compatível com OpenAI Chat Completions. Cada conexão aparece como um modelo no agente.</small>
        <For each={data()?.apis}>
          {(api) => (
            <div class="provider-actions">
              <span>
                {api.name} · {api.model}
              </span>
              <Show when={api.id !== data()?.apis[0]?.id} fallback={<small>Padrão do OpenCode</small>}>
                <Button type="button" size="xs" disabled={!!busy()} onClick={() => void act("default", api.id)}>
                  Usar como padrão
                </Button>
              </Show>
              <Button
                type="button"
                size="xs"
                disabled={!!busy()}
                onClick={() => (remove() === api.id ? void act("remove", api.id) : setRemove(api.id))}
              >
                {remove() === api.id ? "Confirmar remoção" : "Remover"}
              </Button>
            </div>
          )}
        </For>
        <label>
          Nome da conexão
          <Input value={name()} onInput={(e) => setName(e.currentTarget.value)} placeholder="Minha API" />
        </label>
        <label>
          URL base
          <Input
            value={url()}
            onInput={(e) => setUrl(e.currentTarget.value)}
            placeholder="https://api.exemplo.com/v1"
          />
        </label>
        <label>
          Modelo
          <Input value={model()} onInput={(e) => setModel(e.currentTarget.value)} placeholder="ID do modelo" />
        </label>
        <label>
          Chave da API · opcional
          <Input type="password" autocomplete="off" value={key()} onInput={(e) => setKey(e.currentTarget.value)} />
        </label>
        <div class="provider-actions">
          <Button
            type="button"
            size="sm"
            disabled={!!busy() || !name() || !url() || !model()}
            onClick={() => void act("test")}
          >
            Consultar modelos
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!!busy() || !name() || !url() || !model()}
            onClick={() => void act("add")}
          >
            Salvar conexão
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
