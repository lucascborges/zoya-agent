# Privacy

Zoya is local-first and has no Zoya-operated account, cloud backend, telemetry service, or
remote conversation store.

## Data stored on your Mac

- `~/Zoya/Bots` contains one workspace per agent.
- `~/Zoya/Shared` contains managed transfers shared between agents.
- `~/Zoya/Downloads` contains files downloaded by the embedded browser.
- `~/Library/Application Support/Zoya` contains agent metadata, message queues, attachment drafts,
  the shared browser profile, cookies, and application preferences.
- `~/.codex` is owned by Codex CLI and contains its login and thread data. Zoya does not copy or
  manage Codex credentials.
- `~/.claude` is owned by Claude CLI and contains its login and session data. Zoya does not copy
  or manage Claude credentials.

Attachments copied into Zoya remain in managed storage after their original file is moved or
deleted. All agents share the embedded browser profile, including cookies and website sessions.

## Network connections

Zoya itself does not open a listening HTTP port. Network traffic may still occur when:

- the local Codex App Server connects to OpenAI;
- the local Claude Agent SDK connects to Anthropic through Claude CLI;
- you or an agent visits a page in the embedded browser;
- a locally installed Codex plugin connects to its service;
- an installed build checks GitHub Releases for updates;
- you open an explicitly labeled external support or setup link.

Account usage shown in Zoya is requested through the local Codex App Server. Zoya does not send
that usage to its maintainer.

## Agent access

Agents currently use `danger-full-access` with `approvalPolicy: never`. They can read and modify local
files, run programs, use the network, and control the embedded browser without an Zoya confirmation
dialog. This is an explicit product behavior, not a host security boundary. Keep backups and do not
give an agent a task you would not allow a local command-line tool to perform.

On first launch, Zoya explains this access and does not start the agent services until you
explicitly accept it. The acceptance record stays in Zoya's local application-support directory.

Computer Use is provided by a separately installed local Codex plugin. macOS permission prompts and
any plugin safety hand-offs remain controlled by macOS and that plugin.

## Exports

The account menu can export a local ZIP containing agent profiles, conversation snapshots, queues,
and managed message attachments. It intentionally excludes CLI credentials, browser cookies, and
agent workspace files.

The diagnostics export contains application and CLI versions, capability states, and aggregate queue
counts. It contains no conversations, visited URLs, account email, file contents, or local file paths.

## Delete your data

Quit Zoya, then remove the Zoya folders listed above. Removing
`~/Library/Application Support/Zoya` also removes the embedded browser's cookies and logins.
Removing `~/Zoya` removes agent workspaces, transfers, and downloads. Zoya does not delete
`~/.codex` or `~/.claude`; use each CLI's own controls if you also want to remove its local data.

Review folders before deleting them and keep a backup of anything you need. Deleted Zoya data is
not recoverable through an Zoya cloud service because no such service exists.

## Questions

Use [GitHub Discussions](https://github.com/lucascborges/zoya-agent/discussions) for privacy questions.
Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), without attaching
credentials, conversations, or unrelated private files.
