import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const gate = fileURLToPath(
    new URL('./typecheck-libs-gate.sh', import.meta.url),
);

/** Runs the gate against a fake `tsc` that prints `output` and exits with `exit`. */
const run = (
    output,
    exit,
    cmd = 'printf "%s\\n" "$FAKE_TSC_OUTPUT"; exit "$FAKE_TSC_EXIT"',
) =>
    spawnSync('bash', [gate], {
        encoding: 'utf8',
        env: {
            ...process.env,
            TYPECHECK_CMD: cmd,
            FAKE_TSC_OUTPUT: output,
            FAKE_TSC_EXIT: String(exit),
        },
    });

/** The `--diagnostics` tail `tsc` prints only after checking finished. */
const DONE = 'Check time:             0.005s\nTotal time:             1.297s';
const WEB_BACKLOG =
    "apps/web/src/page.tsx(3,7): error TS2322: Type 'string' is not assignable to type 'number'.";

test('a clean type check passes', () => {
    assert.equal(run(DONE, 0).status, 0);
});

test('pre-existing errors outside libs/ pass', () => {
    const r = run(`${WEB_BACKLOG}\n${DONE}`, 2);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /✅/);
});

test('a diagnostic that quotes a crash message passes', () => {
    const r = run(
        `apps/web/src/a.ts(1,1): error TS2322: Type '"FATAL ERROR"' is not assignable to type 'never'.\n  FATAL ERROR: JavaScript heap out of memory\n${DONE}`,
        1,
    );
    assert.equal(r.status, 0, r.stdout);
});

test('a tsc killed by SIGKILL fails', () => {
    const r = run('', 0, 'kill -9 $$');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /killed by signal 9 \(exit 137/);
});

for (const exit of [137, 143]) {
    test(`a signal exit ${exit} fails even with diagnostics printed`, () => {
        const r = run(`${WEB_BACKLOG}\n${DONE}`, exit);
        assert.equal(r.status, 1);
        assert.match(r.stdout, /killed by signal/);
    });
}

for (const exit of [126, 127]) {
    test(`a tsc that cannot run (exit ${exit}) fails`, () => {
        const r = run('sh: tsc: command not found', exit);
        assert.equal(r.status, 1);
        assert.match(r.stdout, /could not be run/);
    });
}

test('a Node heap OOM fails', () => {
    const r = run(
        'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
        1,
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout, /stopped before it finished \(exit 1/);
});

test('an unrecognized failure after some diagnostics fails', () => {
    const r = run(`${WEB_BACKLOG}\nsomething went wrong`, 1);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /stopped before it finished/);
});

test('a missing tsconfig fails', () => {
    const r = run(
        "error TS5058: The specified path does not exist: 'tsconfig.json'.",
        1,
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout, /stopped before it finished/);
});

test('a project-level error fails even when tsc finished', () => {
    const r = run(
        `error TS6053: File 'libs/missing.ts' not found.\n  Part of 'files' list in tsconfig.json\n${DONE}`,
        1,
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout, /project-level error/);
});

test('TS2304 under libs/ fails', () => {
    const r = run(
        `${WEB_BACKLOG}\nlibs/core/a.ts(4,2): error TS2304: Cannot find name 'googleKey'.\n${DONE}`,
        2,
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout, /undeclared-name \(TS2304\)/);
});

test('any error in libs/llm fails', () => {
    const r = run(
        `libs/llm/a.ts(4,2): error TS2339: Property 'min' does not exist on type 'X'.\n${DONE}`,
        2,
    );
    assert.equal(r.status, 1);
    assert.match(r.stdout, /clean zone/);
});
