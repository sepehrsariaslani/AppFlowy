# AppFlowy for ChatGPT and Codex

Work in your AppFlowy Cloud workspace from ChatGPT and Codex: pages, documents, databases and
their views and dashboards (also embedded in documents), forms, comments, tasks and reminders.
The plugin bundles AppFlowy's MCP server at `https://beta.appflowy.cloud/mcp` and a skill that
teaches the model how to use AppFlowy's tools: find pages by title, read long documents page by
page, describe every change and wait for your approval, and refuse document edits that would
overwrite someone else's.

This folder is the package submitted to OpenAI's plugin directory. To install it before it is
listed, use this repository's Codex marketplace:

```sh
codex plugin marketplace add AppFlowy-IO/appflowy-ai-plugins
codex plugin add appflowy@appflowy-plugins
codex mcp login appflowy
```

Sign in to AppFlowy in your browser, then choose one workspace and what the app may do there:
**View and search** (read), **Create and add** (write), and **Edit and delete** (admin).

**What data it sends.** The plugin contains no code. When the model calls an AppFlowy tool, the
app sends that tool's arguments (search terms, page and database IDs, and any text you asked it to
write) to AppFlowy Cloud at `beta.appflowy.cloud`, with the access token from your sign-in.
AppFlowy answers with the workspace data the tool reads: page titles and content, database rows
(form responses among them), view and form settings, form sharing links (the form URLs that
`get-form-share`, `create-form-share`, `update-form-share` and `reset-form-share` return; anyone who
has a public form's link can answer it), comments, tasks, your own reminders, and the names and
email addresses of workspace members. That data becomes part of your conversation, which OpenAI
processes under its terms. AppFlowy processes it under the
[AppFlowy privacy policy](https://appflowy.com/privacy). If you ask the app to share a form
publicly, anyone with its link can submit answers, which AppFlowy saves as new rows in the form's
database.

Setup for every app and troubleshooting:
[github.com/AppFlowy-IO/appflowy-ai-plugins](https://github.com/AppFlowy-IO/appflowy-ai-plugins#readme).
