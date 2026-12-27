// The worker owns the interpreter so Stop can terminate even a tight loop.
const base = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const outputLimit = 64 * 1024;
let python;
let runScript;
let remaining;
let buffer = "";
let isError = false;
let lastFlush = 0;

function flush() {
    if (!buffer) return;
    postMessage({ type: "output", text: buffer, error: isError });
    lastFlush = performance.now();
    buffer = "";
}

function write(text, error = false) {
    if (remaining <= 0 || !text) return;
    if (error !== isError) flush();
    isError = error;
    buffer += text.slice(0, remaining);
    remaining -= text.length;
    if (remaining <= 0) {
        buffer += "\n[Output limited to 64K characters]\n";
    }
    // Batch frequent prints so they can't monopolize the UI thread.
    if (remaining <= 0 || performance.now() - lastFlush > 30) flush();
}

function stream(error) {
    const decoder = new TextDecoder();
    return {
        write(bytes) {
            if (remaining > 0) write(decoder.decode(bytes, { stream: true }), error);
            return bytes.length;
        },
    };
}

function formatError(error) {
    const message = error.message || String(error);
    // Skip interpreter internals while preserving user frames and line numbers.
    const frame = message.indexOf('  File "main.py"');
    return frame < 0 ? message : message.slice(frame);
}

async function run({ code, input }) {
    remaining = outputLimit;
    lastFlush = 0;
    const lines = input.split("\n");
    if (lines.at(-1) === "") lines.pop();
    let index = 0;
    python.setStdin({ stdin: () => lines[index++] });
    const start = performance.now();
    let failure;
    try {
        await python.loadPackagesFromImports(code, {
            messageCallback: text => postMessage({ type: "progress", text }),
        });
        failure = await runScript(code);
    } catch (error) {
        failure = formatError(error);
    }
    flush();
    if (failure) postMessage({ type: "output", text: failure.slice(0, outputLimit), error: true });
    postMessage({ type: "done", failed: !!failure, ms: Math.round(performance.now() - start) });
}

async function initialize() {
    const { loadPyodide } = await import(base + "pyodide.mjs");
    python = await loadPyodide({ indexURL: base });
    python.setStdout(stream(false));
    python.setStderr(stream(true));
    // Keep script variables local and handle sys.exit() inside Python's event loop.
    runScript = python.runPython(`
import sys
from pyodide.code import eval_code_async

async def run_script(source):
    namespace = {"__name__": "__main__", "__file__": "main.py"}
    stdin, stdout, stderr = sys.stdin, sys.stdout, sys.stderr
    try:
        await eval_code_async(source, globals=namespace, filename="main.py", return_mode="none")
    except SystemExit as exc:
        if exc.code not in (None, 0):
            return f"SystemExit: {exc.code}\\n"
    finally:
        sys.stdin, sys.stdout, sys.stderr = stdin, stdout, stderr
        stdout.flush()
        stderr.flush()

run_script
`);
    const version = python.runPython("sys.version.split()[0]");
    self.onmessage = event => run(event.data).catch(error => {
        postMessage({ type: "failure", text: formatError(error) });
    });
    postMessage({ type: "ready", version });
}

initialize().catch(error => postMessage({ type: "failure", text: error.message }));
