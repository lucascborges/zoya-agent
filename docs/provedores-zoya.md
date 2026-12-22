# Zoya | Provedores de IA no Windows x64

**Implementação inicial · Base Zoya 0.1.18 · 21/12/2026**

## Como usar

No computador que executa os agentes, abra **Providers & permissions** na barra lateral ou escolha a configuração local nas boas-vindas. Selecione Codex, Claude ou OpenCode. Ao salvar, esse provedor passa a ser o padrão de novos agentes.

1. No Windows x64, escolha **Instalação limpa** para baixar a versão fixada pela Zoya. Para aproveitar um programa existente, use **Detectar instalada** ou **Localizar arquivo**. OpenCode requer executável nativo.
2. Para Codex e Claude, use **Entrar no navegador**. No Windows, a Zoya abre uma janela de terminal para iniciar o fluxo oficial da ferramenta; conclua o login no navegador e a Zoya detectará a conta conectada. Para Claude, a primeira execução inicia o login da conta.
3. Para uma API própria, abra **Custom** em **Provedores** e adicione um ID do provedor, nome de exibição, endereço base (inclua o caminho da versão, por exemplo `http://127.0.0.1:1234/v1`), chave opcional e um ou mais modelos. **Encontrar modelos** consulta `GET /models`; também é possível inserir IDs e nomes manualmente. A chave fica protegida pelo Electron safeStorage. Essas conexões são executadas pelo OpenCode.
4. Escolha a conexão padrão para novos agentes. Feche e reabra a Zoya após alterar conexões para atualizar o catálogo do OpenCode, especialmente se ele ainda não estava conectado. No seletor de cada agente, escolha o modelo da conexão personalizada ou de outro provedor. O OpenCode recebe a configuração salva por uma ponte local; não é necessário informar novamente endpoint, chave ou modelo na instalação do OpenCode. Só uma mensagem real confirma compatibilidade com respostas progressivas e chamadas de ferramentas e pode gerar cobranças.

A configuração fica em `providers/settings.json` sob os dados locais do aplicativo. Chaves são protegidas pelo Electron safeStorage e aplicadas pelo processo principal em uma ponte local. O OpenCode recebe apenas um endereço temporário local por sessão. O perfil separado não é uma barreira de acesso aos arquivos do computador. A troca de perfil de Codex ou Claude desativa sessões anteriores ao reiniciar, preservando a conversa local. Reinstalar mantém o perfil. Remover uma cópia gerenciada descarta os binários na próxima abertura e preserva o perfil e o programa pessoal.

## Escopo e validação

| Issue | Implementado localmente | Validação restante |
|---|---|---|
| [#8](https://github.com/lucascborges/zoya-agent/issues/8) | Diretórios e variáveis separados por ferramenta | Login real e plugins em máquina Windows com perfil anterior |
| [#9](https://github.com/lucascborges/zoya-agent/issues/9) | Registro de clientes, conexões, histórico e modelo por agente | Migração em instalação Windows existente |
| [#10](https://github.com/lucascborges/zoya-agent/issues/10) | Download, integridade, cancelamento, reinstalação e remoção de binários gerenciados | Executar teste Windows e simular interrupção. Atualização por reinstalação da versão fixada, sem busca automática de versões |
| [#11](https://github.com/lucascborges/zoya-agent/issues/11) | OpenCode ACP, mensagens de texto, API Chat Completions, ferramentas Zoya, cancelamento e retomada | Validar outros provedores e fluxos de permissão. Comandos nativos do OpenCode ficam bloqueados. Imagens e direção de um turno ativo ficam fora desta versão |
| [#12](https://github.com/lucascborges/zoya-agent/issues/12) | Testes locais e prévia Storybook | Homologação, instalador e publicação |

Para testar o cliente real no Linux com API simulada, defina `ZOYA_TEST_OPENCODE` com o caminho absoluto do OpenCode e execute `bun run vitest run src/backend/opencode-client.test.ts` com Node 24 disponível. O teste simula uma chamada a list_agents e verifica a retomada. Para executar o teste opcional do Windows em PowerShell, use uma máquina de teste com acesso ao registro npm. O teste baixa os três pacotes em uma pasta temporária, verifica a integridade e executa os binários com `--version`. Não efetua login.

```powershell
$env:ZOYA_WINDOWS_PROVIDER_SMOKE = "1"
bun run vitest run src/main/provider-manager.test.ts
```

## Plano de evolução

As seções abaixo descrevem a experiência pretendida e os critérios completos para liberação.

Começar com Codex, Claude Code e OpenCode. Oferecer instalação limpa por padrão em novas configurações. Quem já usa a Zoya mantém o ambiente atual até escolher mudar. Para APIs personalizadas, usar OpenCode como primeiro motor de execução. A configuração fica na máquina que executa o agente.

## Experiência em Configurações → Provedores

| Entrada | O que a pessoa vê | O que a Zoya faz |
|---|---|---|
| Instalar versão limpa · recomendada | Ferramenta, versão, origem, progresso, login e teste | Baixa uma versão validada e cria um perfil privado, sem importar login, plugins ou configurações pessoais. |
| Usar instalação existente | Caminho, versão, estado do login e opção de localizar manualmente | Detecta o programa, verifica compatibilidade e explica quais configurações pessoais serão usadas. Não atualiza nem remove essa cópia. |
| Conectar API personalizada | Nome, endereço base, formato da API, chave protegida, modelo e motor | Usa OpenCode com perfil separado. Se faltar o programa, oferece instalar ou localizar. Permite adicionar várias conexões sem reinstalar. |

Após o teste, oferecer **Usar neste agente** e **Definir como padrão para novos agentes**. Mostrar conexão e modelo na conversa. Na remoção, listar agentes afetados e solicitar nova escolha. Manter o histórico. Nunca trocar conta ou modelo silenciosamente.

**Exemplo fictício** — Dois agentes podem usar o mesmo OpenCode. Um acessa um servidor local e outro uma API paga. Ambos podem ter um modelo chamado `chat`. A identidade da conexão distingue os dois.

## O que os repositórios mostram

- O OpenBot separa o [gerenciador de instalações](https://github.com/openbot-hub/openbot/blob/83f47828987bcc5991a2ad539b8903e1e9278e78/src/main/provider-runtime-manager.ts) da [configuração das conexões](https://github.com/openbot-hub/openbot/blob/83f47828987bcc5991a2ad539b8903e1e9278e78/src/main/custom-provider-store.ts). A [arquitetura](https://github.com/openbot-hub/openbot/blob/83f47828987bcc5991a2ad539b8903e1e9278e78/docs/architecture/providers.md) descreve instalações gerenciadas e locais, além de sessões, ferramentas e permissões via ACP. O [contrato de APIs personalizadas](https://github.com/openbot-hub/openbot/blob/83f47828987bcc5991a2ad539b8903e1e9278e78/packages/contracts/src/ipc-custom-providers.ts#L23) aceita OpenCode e Pi.
- Na Zoya, o [contrato](https://github.com/lucascborges/zoya-agent/blob/v0.1.18/packages/contracts/src/ipc-conversation.ts) só admite Codex e Claude. A [detecção](https://github.com/lucascborges/zoya-agent/blob/v0.1.18/src/backend/cli.ts) já procura os executáveis e aceita caminhos configurados. O [serviço](https://github.com/lucascborges/zoya-agent/blob/v0.1.18/src/backend/agent-service.ts#L717) encaminha a segunda opção para Claude. Reaproveitar a interface [AgentClient](https://github.com/lucascborges/zoya-agent/blob/v0.1.18/src/backend/agent-client.ts).
- Entre os projetos homônimos, [OpenMuseAgent/OpenMuse](https://github.com/OpenMuseAgent/OpenMuse/blob/main/README.md) é a referência usada para endereço, chave e modelo. Seu [teste de provedor](https://github.com/OpenMuseAgent/OpenMuse/blob/main/scripts/provider_check.py) inspira o teste de ferramentas. Não confirmei ali o mesmo instalador ou a escolha de motor.
- Manter implementação própria na base Apache da Zoya. Usar a versão atual do [OpenBot](https://github.com/openbot-hub/openbot/blob/83f47828987bcc5991a2ad539b8903e1e9278e78/LICENSE) como referência de comportamento, sem incorporar seu código PolyForm Noncommercial. Verificar termos e canais oficiais de distribuição de cada ferramenta antes de habilitar o download.

## Ordem de implementação e aceite

### 1. Provar a instalação limpa com Codex

Em uma máquina Windows descartável, criar um perfil com login e um plugin de teste e iniciar uma segunda cópia com diretório de configuração próprio. Separar credenciais, cache, extensões e variáveis de ambiente. Verificar também configurações herdadas do diretório de trabalho. Repetir com Claude e OpenCode antes de anunciar suporte a cada um.

**Aceite** — A cópia limpa pede login próprio, ignora o plugin pessoal e não altera arquivos do perfil original. A instalação existente continua utilizável. Se a ferramenta não permitir isolamento suficiente, deixar a opção limpa indisponível para ela e explicar o motivo. Isolar configurações não restringe por si só o acesso a arquivos.

### 2. Separar ferramenta, instalação e conexão

Substituir as decisões binárias no serviço por um registro de adaptadores com detecção, autenticação, modelos, criação de cliente e capacidades. Revisar contratos, validação de mensagens entre processos, persistência, seletores e retomada. Rejeitar identificadores desconhecidos.

| Registro | Campos essenciais |
|---|---|
| Instalação | Identificador, ferramenta, origem gerenciada ou local, caminho, versão, estado |
| Conexão | Identificador estável, instalação, perfil, tipo de autenticação, endereço e referência protegida da chave |
| Agente e conversa | Conexão, modelo e identificador da sessão no motor |

Migrar cadastros antigos uma única vez, preservando caminhos explícitos e modelos. Registrar a escolha em cada conversa. Mudança de motor inicia nova sessão com histórico visível, sem reutilizar identificador incompatível.

**Aceite** — Atualizar uma instalação 0.1.18, reiniciar duas vezes e retomar conversas de Codex e Claude sem download, novo login indevido ou mudança de modelo.

### 3. Entregar o gerenciador Windows

No processo principal do Electron, usar catálogo por ferramenta e arquitetura com versão aprovada, origem oficial e resumo SHA-256 confiável. Baixar para pasta temporária, validar integridade e versão, testar inicialização e só então ativar. Preservar versão anterior em caso de erro. Aguardar sessões ativas antes de substituir uma versão. Oferecer cancelar, reparar, atualizar e remover apenas cópias gerenciadas. Não mudar o PATH global.

Reutilizar ProviderPicker e ProviderModelPicker no visual da Zoya. Exibir separadamente programa encontrado, autenticação e conexão testada. Não travar a tela enquanto detecta ou baixa.

**Aceite** — Windows sem ferramentas prévias, caminhos com espaços, versão antiga, download interrompido, arquivo adulterado e falta de rede. Nenhuma falha deve substituir uma instalação funcional.

### 4. Integrar OpenCode e API personalizada

Criar adaptador para [OpenCode via ACP](https://opencode.ai/docs/cli/acp/), protocolo que liga a Zoya ao processo do agente. Traduzir mensagens parciais, pedidos de permissão, ferramentas, cancelamento, erros e retomada para AgentClient. Testar a ponte com as ferramentas da Zoya antes de liberar automações. Proibir ações sem suporte à aprovação exigida.

Começar com [APIs compatíveis com OpenAI Chat Completions](https://opencode.ai/docs/providers/). Aceitar modelos por descoberta ou entrada manual. Usar HTTPS por padrão e permitir HTTP apenas no próprio computador. Guardar chaves com a proteção do sistema já usada no processo principal. Não persistir chaves em conversas, diagnósticos ou arquivos do projeto. Fornecer somente a credencial daquela conexão ao motor. Bloquear transferência de credenciais para outro host em redirecionamentos.

**Teste de conexão** — Validar endereço e autenticação. Separar listagem de modelos de uma mensagem de teste com possível cobrança. Verificar resposta progressiva e chamada de ferramenta inofensiva. Distinguir chave inválida, limite de uso, modelo ausente e API sem suporte a ferramentas.

**Aceite** — Duas conexões simultâneas com nomes de modelos iguais permanecem separadas. Testar recusa de permissão, cancelamento, reinício e remoção de chave. Verificar que logs e exportações não contêm a chave de teste.

### 5. Liberar por etapas

Primeira entrega com gerenciamento de Codex e Claude. Segunda com OpenCode e API personalizada. Em cada etapa, rodar testes unitários, integração com servidor simulado, análise estática, checagem de tipos, Storybook, aplicativo de desenvolvimento e instalador Windows em máquina limpa e atualizada. Comparar falhas com a base antes de publicar. Manter opção de desativar o novo fluxo sem apagar os perfis.

Depois de validar essas entregas, avaliar Pi como segundo motor, Gemini CLI, outros formatos de API e macOS. A ordem proposta prioriza corrigir conflitos do ambiente pessoal e permitir múltiplas APIs com um único motor.

## Resultado da verificação local

Em Linux, o build de produção, as verificações de tipos e o Biome dos arquivos modificados passaram. Na seleção de 11 arquivos de teste, 163 testes passaram, 3 foram ignorados e 4 falharam. Os quatro testes de App.test.tsx falham também na base 0.1.18 pelos mesmos motivos. A verificação de padrões da interface ainda aponta os mesmos problemas da base em SettingsModal e nos estilos. O teste adicional de configurações que excedeu o tempo durante uma execução concorrente passou tanto na última suíte quanto isoladamente.

O teste com OpenCode nativo usou um servidor HTTP local simulado e verificou autenticação de teste, chamada de ferramenta, resposta incremental e retomada. A migração SQLite para a versão 4 aceita OpenCode e preservou o vínculo entre um turno e sua sessão Codex no banco de teste. Nenhum banco de produção foi migrado. Instalação no Windows, login real e uma API externa paga não foram testados.
