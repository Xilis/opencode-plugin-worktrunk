import { execFile } from "node:child_process";
import { basename, isAbsolute, resolve } from "node:path";
import { promisify } from "node:util";
import { Worktree } from "@opencode/plugin";
import type { WorktreeDefinition } from "@opencode/plugin/promise/worktree";

export type CommandRunner = (directory: string, args: string[], signal: AbortSignal) => Promise<string>;

type WorktreeChanges = {
  staged: boolean;
  modified: boolean;
  untracked: boolean;
  renamed: boolean;
  deleted: boolean;
  conflicted: boolean | null;
};

type WorktreeInfo = {
  path: string;
  main: boolean;
  changes: WorktreeChanges | null;
};

type WorktreeList = {
  schema: number;
  items: { worktree?: WorktreeInfo | null }[];
};

const execute = promisify(execFile);
const flagsChanges = ["staged", "modified", "untracked", "renamed", "deleted", "conflicted"] as const;

const runWorktrunk: CommandRunner = async (directory, args, signal) => {
  const { stdout } = await execute("wt", ["-C", directory, ...args], { signal });
  return stdout;
};

export function makeStrategy(directoryCanonical: string, run: CommandRunner = runWorktrunk): WorktreeDefinition {
  async function readWorktrees(directory: string, signal: AbortSignal): Promise<WorktreeInfo[]> {
    const result = JSON.parse(await run(directory, ["list", "--format=json"], signal)) as WorktreeList;
    if (result.schema !== 2 || !Array.isArray(result.items)) {
      throw new Error("Expected Worktrunk list JSON schema 2.");
    }
    return result.items.flatMap((item) => item.worktree ? [item.worktree] : []);
  }

  return {
    id: "worktrunk",
    async create(input, { signal }) {
      const args = ["switch", "--create", "--no-cd", "--format=json"];
      if (input.branch !== undefined) args.push("--base", input.branch);
      args.push(basename(input.directory));

      const result = JSON.parse(await run(input.sourceDirectory, args, signal)) as { path?: unknown };
      if (typeof result.path !== "string" || !isAbsolute(result.path)) {
        throw new Error("Worktrunk did not return an absolute worktree path.");
      }
      return { directory: result.path };
    },
    async remove({ directory, force }, { signal }) {
      const entries = await readWorktrees(directoryCanonical, signal);
      const target = entries.find((entry) => resolve(entry.path) === resolve(directory));
      if (!target || target.main) {
        throw new Error("Refusing to remove a repository root or an unknown worktree.");
      }
      if (!force) {
        const changes = target.changes;
        if (!changes) {
          throw new Error("Worktrunk could not determine the worktree's status.");
        }
        if (flagsChanges.some((flag) => changes[flag])) {
          throw new Worktree.OperationError({
            message: "Worktree has uncommitted changes.",
            forceRequired: true,
          });
        }
      }

      const args = ["remove", "--foreground", "--no-delete-branch"];
      if (force) args.push("--force");
      args.push(directory);
      await run(directoryCanonical, args, signal);
    },
    async list(directory, { signal }) {
      const entries = await readWorktrees(directory, signal);
      return entries.map((entry) => ({
        directory: entry.path,
        type: entry.main ? "root" : "worktree",
      }));
    },
  };
}
