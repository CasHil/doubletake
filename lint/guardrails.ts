interface Comment {
  value: string;
  loc: unknown;
}

interface RuleContext {
  sourceCode: { getAllComments(): Comment[] };
  report(problem: { loc: unknown; messageId: string }): void;
}

const ALLOWED = /https?:\/\/\S+\.\S+|^[\s*]*(Copyright\b|SPDX-License-Identifier|prettier-ignore|@vitest-environment|\/ <reference|Stryker disable next-line \w+: \S)/;
const SILENCER = /^\s*(oxlint|eslint)-disable/;
const FILE_START = { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } };

const noComments = {
  meta: {
    type: "suggestion",
    docs: { description: "Code explains itself through names, types and tests, not comments." },
    messages: {
      comment:
        "No comments. WHY: comments go stale and give an agent a place to justify a shortcut instead of fixing it. FIX: say it in a name (extract a function or constant), a type or a test. Only a comment about something outside this code (a vendor, platform or protocol) may stay, with a link to the docs, issue or RFC that shows it. Silencing a lint or type error needs such a link too.",
    },
  },
  create(context: RuleContext) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (ALLOWED.test(comment.value)) continue;
          context.report({ loc: SILENCER.test(comment.value) ? FILE_START : comment.loc, messageId: "comment" });
        }
      },
    };
  },
};

export default {
  meta: { name: "guardrails" },
  rules: { "no-comments": noComments },
};
