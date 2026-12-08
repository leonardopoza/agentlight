Add a new check to agentlight: $ARGUMENTS

1. Pick its category and redistribute the weight so the category still adds up to the same total (see `src/engine/index.ts`).
2. Create the `CheckDefinition` in the matching file in `src/engine/checks/`, with a `why` explaining why it matters for an agent.
3. Always return a concrete `fix` when it does not pass, and `noInstructions()` if it depends on the instructions and there are none.
4. Add a passing case and a failing case to `test/engine.test.ts`.
5. Run `npm run check` and `node dist/cli.js analyze .`.
