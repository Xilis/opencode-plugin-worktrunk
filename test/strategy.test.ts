import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Worktree } from "@opencode/plugin";
import { makeStrategy, type CommandRunner } from "../strategy.ts";

const changesClean = {
  staged: false,
  modified: false,
  untracked: false,
  renamed: false,
  deleted: false,
  conflicted: false,
};

function inventory(changes: typeof changesClean | null = changesClean) {
  return JSON.stringify({
    schema: 2,
    items: [
      { worktree: { path: "/repo", main: true, changes: changesClean } },
      { worktree: { path: "/repo.task", main: false, changes } },
      { branch: "branch-only" },
      { branch: "unresolved", worktree: null },
    ],
  });
}

function commandFake(...outputs: (string | Error)[]) {
  const calls: { directory: string; args: string[]; signal: AbortSignal }[] = [];
  const run: CommandRunner = async (directory, args, signal) => {
    calls.push({ directory, args, signal });
    const output = outputs.shift();
    if (output instanceof Error) throw output;
    assert.ok(typeof output === "string", "Unexpected Worktrunk command");
    return output;
  };
  return { run, calls };
}

function context() {
  return { signal: new AbortController().signal };
}

describe("creation", () => {
  it("lets Worktrunk choose its base and layout and returns its actual path", async () => {
    const command = commandFake(JSON.stringify({ path: "/actual layout/task" }));
    const strategy = makeStrategy("/repo", command.run);
    const operation = context();

    const result = await strategy.create({ sourceDirectory: "/repo source", directory: "/suggested/task" }, operation);

    assert.deepEqual(result, { directory: "/actual layout/task" });
    assert.deepEqual(command.calls, [{
      directory: "/repo source",
      args: ["switch", "--create", "--no-cd", "--format=json", "task"],
      signal: operation.signal,
    }]);
  });

  it("passes an explicit starting ref without using it as the new branch name", async () => {
    const command = commandFake(JSON.stringify({ path: "/repo.task" }));
    const strategy = makeStrategy("/repo", command.run);
    const operation = context();

    await strategy.create({ sourceDirectory: "/repo", directory: "/suggested/task", branch: "release" }, operation);

    assert.deepEqual(command.calls, [{
      directory: "/repo",
      args: ["switch", "--create", "--no-cd", "--format=json", "--base", "release", "task"],
      signal: operation.signal,
    }]);
  });
});

describe("discovery", () => {
  it("maps roots and worktrees and excludes branch-only entries", async () => {
    const command = commandFake(inventory());
    const strategy = makeStrategy("/repo", command.run);
    const operation = context();

    assert.deepEqual(await strategy.list("/other checkout", operation), [
      { directory: "/repo", type: "root" },
      { directory: "/repo.task", type: "worktree" },
    ]);
    assert.deepEqual(command.calls, [{
      directory: "/other checkout",
      args: ["list", "--format=json"],
      signal: operation.signal,
    }]);
  });
});

describe("removal", () => {
  it("requests foreground removal without deleting branches or skipping hooks", async () => {
    const command = commandFake(inventory(), "");
    const strategy = makeStrategy("/repo", command.run);
    const operation = context();

    await strategy.remove({ directory: "/repo.task", force: false }, operation);

    assert.deepEqual(command.calls, [
      { directory: "/repo", args: ["list", "--format=json"], signal: operation.signal },
      {
        directory: "/repo",
        args: ["remove", "--foreground", "--no-delete-branch", "/repo.task"],
        signal: operation.signal,
      },
    ]);
  });

  for (const flag of Object.keys(changesClean)) {
    it(`requires force confirmation for ${flag} changes`, async () => {
      const command = commandFake(inventory({ ...changesClean, [flag]: true }));
      const strategy = makeStrategy("/repo", command.run);

      await assert.rejects(
        strategy.remove({ directory: "/repo.task", force: false }, context()),
        (error) => error instanceof Worktree.OperationError && error.forceRequired === true,
      );
      assert.equal(command.calls.length, 1);
    });
  }

  it("only adds force when OpenCode explicitly requests it", async () => {
    const command = commandFake(inventory({ ...changesClean, modified: true }), "");
    const strategy = makeStrategy("/repo", command.run);
    const operation = context();

    await strategy.remove({ directory: "/repo.task", force: true }, operation);

    assert.deepEqual(command.calls.at(-1), {
      directory: "/repo",
      args: ["remove", "--foreground", "--no-delete-branch", "--force", "/repo.task"],
      signal: operation.signal,
    });
  });

  for (const directory of ["/repo", "/unknown"]) {
    it(`refuses root or unknown targets even with force: ${directory}`, async () => {
      const command = commandFake(inventory());
      await assert.rejects(
        makeStrategy("/repo", command.run).remove({ directory, force: true }, context()),
        /repository root or an unknown worktree/,
      );
      assert.equal(command.calls.length, 1);
    });
  }

  it("does not remove a worktree when its status is unknown", async () => {
    const command = commandFake(inventory(null));
    await assert.rejects(
      makeStrategy("/repo", command.run).remove({ directory: "/repo.task", force: false }, context()),
      /determine the worktree's status/,
    );
    assert.equal(command.calls.length, 1);
  });
});
