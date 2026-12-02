# AppFlowy (self-hosted) for Codex

Work in the workspaces on your own AppFlowy server from Codex: pages, documents, databases and
their views and dashboards (also embedded in documents), forms, comments, tasks and reminders.
The plugin bundles your server's MCP server and a skill that teaches the model how to use
AppFlowy's tools: find pages by title, read long documents page by page, describe every change
and wait for your approval, and refuse document edits that would overwrite someone else's.

Codex has no install-time setting, so the server URL is part of this folder. `.mcp.json` ships with
the placeholder `https://appflowy.example.com/mcp`; point it at your server in your own copy of
this repository before you install:

```sh
python3 scripts/set-server-url.py https://appflowy.example.com
git commit -am "Point the AppFlowy self-hosted plugins at our server"
codex plugin marketplace add <your-org>/<your-copy>
codex plugin add appflowy-self-hosted@appflowy-plugins
codex mcp login appflowy-self-hosted
```

Your server needs MCP turned on (the default) and an AppFlowy One, Team or Enterprise license.

**What data it sends.** The plugin contains no code. When the model calls an AppFlowy tool, Codex
sends that tool's arguments (search terms, page and database IDs, and any text you asked it to
write) to the AppFlowy server in `.mcp.json`, with the access token from your sign-in. Your server
answers with the workspace data the tool reads: page titles and content, database rows (form
responses among them), view and form settings, form sharing links (the form URLs that
`get-form-share`, `create-form-share`, `update-form-share` and `reset-form-share` return; anyone who
has a public form's link can answer it), comments, tasks, your own reminders, and the names and
email addresses of workspace members. That data becomes part of your conversation, which OpenAI
processes under its terms. If you ask Codex to share a form publicly, anyone with its link can
submit answers, which your server saves as new rows in the form's database.

Setup, the network requirements and troubleshooting:
[github.com/AppFlowy-IO/appflowy-ai-plugins](https://github.com/AppFlowy-IO/appflowy-ai-plugins#self-hosted-appflowy).
