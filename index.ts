import { Plugin } from "@opencode/plugin";
import { makeStrategy } from "./strategy.ts";

export default Plugin.define({
  id: "user.worktrees.worktrunk",
  async setup(ctx) {
    const strategy = makeStrategy(ctx.location.project.canonical);
    await ctx.worktree.transform((editor) => {
      editor.add(strategy);
    });
  },
});
