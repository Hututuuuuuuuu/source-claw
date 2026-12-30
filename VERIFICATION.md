# Source Claw verification

Date: 2026-12-30. Pi source snapshot: `d9f5a45b39` at `D:/GitWarehouse/pi-reading/pi-lab`.

## Unit tests — 7 passed

From `D:/GitWarehouse/pi-reading/claw`:

```powershell
node --test --test-isolation=none tests/state.test.ts tests/extension.test.ts
```

Result: 7 tests passed, 0 failed.

- `state.test.ts` (4): begin → finish → restore; invalid lifecycle and malformed snapshots; last-valid-snapshot restore; status formatting.
- `extension.test.ts` (3): registrations; `/claw start` + all three tools + persisted state + `before_agent_start`; `session_start` restore and busy guard.

`--test-isolation=none` avoids the Node test runner spawning child processes, which this Windows sandbox blocks.

## Strict TypeScript check — exit 0

From the `claw` directory, using the Pi working copy's TypeScript and type definitions:

```powershell
node D:/GitWarehouse/pi-reading/pi-lab/node_modules/typescript/bin/tsc -p tsconfig.local.json --noEmit
```

`tsconfig.local.json` maps the host packages to the nearby pi source checkout for local development only. The published `tsconfig.json` expects normally installed packages.

## Biome check — passed

Five source/test files were formatted and checked with Biome 2.3.5 using this package's `biome.json`.

## Real Pi CLI load — command registered

Pi was started from the source checkout with:

```text
node --import ./packages/coding-agent/src/experimental/source-resolver.ts \
  ./packages/coding-agent/src/cli.ts \
  -e D:/GitWarehouse/pi-reading/claw --no-session --offline --mode rpc
```

`PI_CODING_AGENT_DIR` pointed to an isolated directory in the reading workspace so the global `~/.pi` was not modified.
The RPC request `{"type":"get_commands"}` returned success, including:

```json
{
  "name": "claw",
  "description": "Source Claw 源码学习助手：/claw start [源码目录] | /claw status | /claw help",
  "source": "extension",
  "sourceInfo": {
    "path": "D:\\GitWarehouse\\pi-reading\\claw\\src\\index.ts",
    "source": "cli",
    "scope": "temporary",
    "origin": "top-level"
  }
}
```

Also, `pi --help` with the same `-e ...\claw` exited 0 and printed normal help.

## GitHub publication

- Created public repository: https://github.com/Hututuuuuuuuu/source-claw
- Pushed `main`; the initial publication commit was `454b3bcdcf1c9065274a334ae632db86f133a7c7`, matching local and remote HEAD at that moment.
- Repository topics: `pi-package`, `pi-extension`, `source-code-learning`, `tutor`.

## Not yet verified

- A full model-driven lesson with a real LLM and credentials.
- Installing this package through the GitHub URL with `pi install ...` (the repository is pushed; the install path itself has not been exercised).
