# opencode-plugin-worktrunk

An OpenCode V2 plugin that uses [Worktrunk](https://worktrunk.dev) to create, remove, and discover worktrees through OpenCode's existing worktree tools.

## Requirements

OpenCode V2 and Worktrunk must be installed. The `wt` executable must be on the OpenCode server's `PATH`.

The plugin targets OpenCode 2.1.3 and Worktrunk's schema-2 JSON output.

## Installation

Add the plugin to `~/.config/opencode/opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:xilis/opencode-plugin-worktrunk"]
}
```

The private GitHub repository must be accessible through your Git credentials. Append `#<tag>` or a full commit hash to pin a revision. For local development, replace the GitHub reference with the absolute path to this directory.

## Behavior

Creation uses Worktrunk's configured directory layout, default base, and hooks. An explicit starting ref from OpenCode overrides the default base. The new branch name comes from OpenCode's suggested directory name.

Removal preserves branches and runs hooks. Dirty worktrees require force confirmation. Repository roots and unknown worktrees cannot be removed. Approve trusted hooks through Worktrunk before unattended use; the plugin does not approve them automatically.

Discovery uses `wt list --format=json`. Refresh OpenCode's worktree inventory to discover worktrees created outside OpenCode. Existing entries retain their recorded strategy.

## Development

Use Bun 1.4.4 for development:

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
```

OpenCode loads the TypeScript entrypoint directly. No build step is required.
