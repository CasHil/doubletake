interface Comment {
  value: string;
  loc: unknown;
}

interface RuleContext {
  sourceCode: { getAllComments(): Comment[] };
  report(problem: { loc: unknown; messageId: string }): void;
}

const DIRECTIVE = /^\s*(oxlint-disable|eslint-disable|@ts-expect-error|@vitest-environment|\/ <reference|Stryker disable next-line \w+: \S)/;

const noComments = {
  meta: {
    type: "suggestion",
    docs: { description: "Code explains itself through names, types and tests, not comments." },
    messages: {
      comment:
        "No comments. WHY: comments go stale and give an agent a place to justify a shortcut instead of fixing it. FIX: say it in a name (extract a function or constant), a type or a test. A real exception goes on the line as `// oxlint-disable-next-line guardrails/no-comments -- <reason>`.",
    },
  },
  create(context: RuleContext) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (DIRECTIVE.test(comment.value)) continue;
          context.report({ loc: comment.loc, messageId: "comment" });
        }
      },
    };
  },
};

export default {
  meta: { name: "guardrails" },
  rules: { "no-comments": noComments },
};
