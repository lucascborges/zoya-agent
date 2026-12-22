import type { QueueSnapshot } from "@zoya/contracts/ipc";
import { createSignal, For, Show } from "solid-js";
import type { BotProfile } from "../data";
import { AgentAvatar } from "./AgentAvatar";
import { ProviderManager } from "./ProviderManager";
import { Button, Input } from "./ui";
import { ArrowRight, Plus, Search, Settings } from "./ui/icons";

const wordmark = new URL("../assets/zoya-wordmark.png", import.meta.url).href;

export type StudioPage = "Central" | "Galeria de Agentes" | "Automações" | "Provedores";
const pages: StudioPage[] = ["Central", "Galeria de Agentes", "Automações", "Provedores"];
export function Studio(props: {
  page: StudioPage;
  mac: boolean;
  bots: BotProfile[];
  queues: Record<string, QueueSnapshot>;
  waiting: (id: string) => boolean;
  working: (id: string) => boolean;
  onPage: (page: StudioPage) => void;
  onNew: () => void;
  onSearch: () => void;
  onChat: (id: string) => void;
  onEdit: (id: string) => void;
  creating: boolean;
  loading: boolean;
  partial: boolean;
}) {
  const [query, setQuery] = createSignal("");
  const filtered = () =>
    props.bots.filter((b) =>
      [b.name, b.role, b.description].join(" ").toLowerCase().includes(query().trim().toLowerCase()),
    );
  const status = (id: string) =>
    props.waiting(id)
      ? "Aguardando resposta"
      : props.working(id)
        ? "Em missão"
        : props.queues[id]?.paused
          ? "Fila pausada"
          : "Disponível";
  const count = (id: string) => props.queues[id]?.deliveries.filter((d) => d.status === "queued").length ?? 0;
  const metrics = () => [
    ["Em missão", props.bots.filter((b) => props.working(b.id)).length],
    ["Aguardando resposta", props.bots.filter((b) => props.waiting(b.id)).length],
    ["Na fila", props.bots.reduce((sum, b) => sum + count(b.id), 0)],
  ];
  return (
    <>
      <header class={["studio-bar window-drag", { "studio-mac": props.mac }]}>
        <span class="studio-logo" role="img" aria-label="Zoya">
          <img src={wordmark} alt="" />
          <img src={wordmark} alt="" aria-hidden="true" />
        </span>
        <nav class="no-drag" aria-label="Navegação principal">
          <For each={pages}>
            {(page) => (
              <Button
                type="button"
                aria-pressed={props.page === page ? "true" : "false"}
                onClick={() => {
                  setQuery("");
                  props.onPage(page);
                }}
              >
                {page}
              </Button>
            )}
          </For>
        </nav>
        <div class="studio-tools">
          <Button type="button" class="studio-search" aria-label="Pesquisar conversas" onClick={props.onSearch}>
            <Search size={18} />
          </Button>
          <Button type="button" class="studio-primary" disabled={props.creating} onClick={props.onNew}>
            <Plus size={17} />
            Novo agente
          </Button>
        </div>
      </header>
      <Show when={props.page === "Provedores"}>
        <main class="studio-page" aria-label="Provedores">
          <div class="studio-content studio-providers">
            <h1>Provedores de IA</h1>
            <p>Instale e conecte as ferramentas neste computador. Escolha o modelo de cada agente na conversa.</p>
            <Show
              when={window.zoya?.providerManager}
              fallback={<p>Abra a Zoya para desktop para gerenciar provedores.</p>}
            >
              {(manage) => <ProviderManager manage={manage()} provider={null} selectable />}
            </Show>
          </div>
        </main>
      </Show>
      <Show when={props.page === "Galeria de Agentes" || props.page === "Automações"}>
        <main class="studio-page" aria-label={props.page}>
          <div class="studio-content">
            <Show
              when={props.page === "Galeria de Agentes"}
              fallback={
                <>
                  <h1>Painel de Automações</h1>
                  <p>Acompanhe as missões dos seus agentes e revise pedidos pendentes.</p>
                  <Show when={props.loading || props.partial}>
                    <p role="status">
                      {props.loading ? "Atualizando filas…" : "Algumas filas não puderam ser carregadas."}
                    </p>
                  </Show>
                  <div class="studio-metrics">
                    <For each={metrics()}>
                      {(m) => (
                        <section>
                          <span>{m[0]}</span>
                          <strong>{m[1]}</strong>
                        </section>
                      )}
                    </For>
                  </div>
                  <h2>Missões por agente</h2>
                  <div class="studio-tasks">
                    <For each={props.bots} fallback={<p>Crie um agente para acompanhar suas missões.</p>}>
                      {(b) => {
                        const task = () =>
                          props.queues[b.id]?.deliveries.find(
                            (d) => d.status === "running" || d.status === "starting" || d.status === "queued",
                          );
                        return (
                          <article>
                            <AgentAvatar bot={b} />
                            <div>
                              <h3>{b.name}</h3>
                              <p>{task()?.text || b.role || b.model}</p>
                            </div>
                            <span class="studio-chip">
                              {status(b.id)} · {count(b.id)} na fila
                            </span>
                            <Button type="button" onClick={() => props.onChat(b.id)}>
                              {props.waiting(b.id) ? "Revisar" : "Abrir chat"}
                              <ArrowRight size={16} />
                            </Button>
                          </article>
                        );
                      }}
                    </For>
                  </div>
                </>
              }
            >
              <h1>Galeria de Agentes</h1>
              <p>Escolha um agente para conversar ou personalize seu perfil.</p>
              <Input
                class="studio-filter"
                aria-label="Filtrar agentes"
                placeholder="Buscar por nome ou especialidade"
                value={query()}
                onInput={(e) => setQuery(e.currentTarget.value)}
              />
              <div class="studio-gallery">
                <For
                  each={filtered()}
                  fallback={<p>{props.bots.length ? "Nenhum agente encontrado." : "Use Novo agente para começar."}</p>}
                >
                  {(b) => (
                    <article>
                      <header>
                        <AgentAvatar bot={b} />
                        <div>
                          <h2>{b.name}</h2>
                          <p>{b.role || b.model}</p>
                        </div>
                      </header>
                      <span class="studio-chip">{status(b.id)}</span>
                      <p>{b.description || b.preview || "Sem descrição"}</p>
                      <footer>
                        <Button type="button" onClick={() => props.onEdit(b.id)}>
                          <Settings size={16} />
                          Customizar
                        </Button>
                        <Button class="studio-primary" type="button" onClick={() => props.onChat(b.id)}>
                          Abrir chat
                          <ArrowRight size={16} />
                        </Button>
                      </footer>
                    </article>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </main>
      </Show>
    </>
  );
}
