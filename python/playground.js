const byId = id => document.getElementById(id);
const source = byId("source");
const output = byId("output");
const runtime = byId("runtime");
const result = byId("result");
const runButton = byId("run");
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
const example = `# Edit the code and press Run
def fibonacci(count):
    a, b = 0, 1
    numbers = []
    for _ in range(count):
        numbers.append(a)
        a, b = b, a + b
    return numbers


print("Fibonacci sequence:")
print(fibonacci(10))
`;

function readSetting(key) {
    try {
        return localStorage.getItem("python." + key);
    } catch {
        return null;
    }
}

function storeSetting(key, value) {
    try {
        localStorage.setItem("python." + key, value);
        return true;
    } catch {
        return false;
    }
}

let editor;
let dark = readSetting("theme") === "dark";
let worker;
let pending;

function code() {
    return editor ? editor.getValue() : source.value;
}

function save() {
    byId("save").textContent = storeSetting("code", code()) ? "Saved locally" : "Not saved";
}

function applyTheme() {
    document.documentElement.classList.toggle("dark", dark);
    byId("theme").title = dark ? "Use light theme" : "Use dark theme";
    if (editor) monaco.editor.setTheme(dark ? "night" : "day");
}

byId("theme").onclick = () => {
    dark = !dark;
    applyTheme();
    storeSetting("theme", dark ? "dark" : "light");
};

byId("download").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([code()], { type: "text/x-python" }));
    link.download = "main.py";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

function showInput(input) {
    byId("input-tab").setAttribute("aria-pressed", input);
    byId("output-tab").setAttribute("aria-pressed", !input);
    byId("input-pane").hidden = !input;
    byId("output-pane").hidden = input;
    byId("clear").hidden = input;
}

byId("input-tab").onclick = () => showInput(true);
byId("output-tab").onclick = () => showInput(false);

function status(text, style = "") {
    result.textContent = text;
    result.className = style;
}

function clearOutput() {
    output.replaceChildren();
    byId("duration").textContent = "";
    byId("empty").hidden = !!pending;
    if (!pending) status("Waiting to run");
}

byId("clear").onclick = clearOutput;

function appendOutput(text, error) {
    byId("empty").hidden = true;
    const line = document.createElement("span");
    if (error) line.className = "error";
    line.textContent = text;
    output.append(line);
    output.scrollTop = output.scrollHeight;
}

function updateButton() {
    runButton.classList.toggle("running", !!pending);
    runButton.querySelector("span").textContent = pending ? "Stop" : "Run";
    runButton.title = pending ? "Stop execution" : "Run (" + (mac ? "⌘" : "Ctrl") + " + Enter)";
}

function finish(text, style) {
    pending = null;
    updateButton();
    status(text, style);
}

function unavailable(text) {
    worker?.terminate();
    worker = null;
    runtime.className = "error";
    runtime.textContent = "Python unavailable";
    finish("Press Run to retry", "error");
    appendOutput("Could not start Python. Check your connection and try again." + (text ? "\n" + text : ""), true);
}

function execute() {
    status("Running…");
    worker.postMessage(pending);
}

function startWorker() {
    runtime.className = "";
    runtime.textContent = "Loading Python…";
    try {
        worker = new Worker("runner.js", { type: "module" });
    } catch (error) {
        unavailable(error.message);
        return;
    }
    worker.onerror = event => unavailable(event.message);
    worker.onmessage = ({ data }) => {
        switch (data.type) {
            case "ready":
                runtime.textContent = "Python " + data.version;
                runtime.className = "ready";
                if (pending) execute();
                break;
            case "progress":
                status(data.text);
                break;
            case "output":
                appendOutput(data.text, data.error);
                break;
            case "done":
                byId("duration").textContent = data.ms + " ms";
                if (data.failed) finish("Execution failed", "error");
                else finish(output.textContent ? "Completed" : "Completed without output", "success");
                break;
            case "failure":
                unavailable(data.text);
                break;
        }
    };
}

function run() {
    if (pending) return;
    pending = { code: code(), input: byId("stdin").value };
    showInput(false);
    clearOutput();
    updateButton();
    if (!worker) startWorker();
    if (runtime.className === "ready") execute();
    else if (pending) status("Loading Python…");
}

runButton.onclick = () => {
    if (!pending) return run();
    worker.terminate();
    finish("Stopped");
    startWorker();
};

document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) run();
    }
}, true);

function position(line, column) {
    byId("position").textContent = "Ln " + line + ", Col " + column;
}

function textPosition() {
    if (editor) return;
    const before = source.value.slice(0, source.selectionStart);
    position(before.split("\n").length, before.length - before.lastIndexOf("\n"));
}

function loadEditor() {
    // Keep the native editor available on touch devices and if the CDN is offline.
    if (matchMedia("(pointer: coarse)").matches) return;
    const vs = "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs";
    const loader = document.createElement("script");
    loader.src = vs + "/loader.js";
    loader.onload = () => {
        window.MonacoEnvironment = {
            getWorkerUrl: () => "editor-worker.js",
        };
        require.config({ paths: { vs } });
        require(["vs/editor/editor.main"], () => {
            for (const [name, base, background] of [["day", "vs", "#ffffff"], ["night", "vs-dark", "#1d1f23"]]) {
                const night = name === "night";
                monaco.editor.defineTheme(name, {
                    base, inherit: true,
                    rules: [
                        { token: "comment", foreground: night ? "989fab" : "687385" },
                        { token: "keyword", foreground: night ? "c7a4ff" : "763bbe" },
                        { token: "string", foreground: night ? "83d5b0" : "087055" },
                        { token: "number", foreground: night ? "ffbb89" : "b0451b" },
                    ],
                    colors: {
                        "editor.background": background,
                        "editor.foreground": night ? "#e6eaf1" : "#232a38",
                        "editorLineNumber.foreground": night ? "#8991a0" : "#828998",
                    },
                });
            }
            const container = byId("editor");
            container.hidden = false;
            editor = monaco.editor.create(container, {
                value: source.value,
                language: "python",
                ariaLabel: "Python code",
                theme: dark ? "night" : "day",
                automaticLayout: true,
                minimap: { enabled: false },
                padding: { top: 18, bottom: 12 },
                fontSize: 16,
                lineHeight: 26,
                lineNumbersMinChars: 4,
                lineDecorationsWidth: 20,
                overviewRulerLanes: 0,
                hideCursorInOverviewRuler: true,
                folding: false,
                scrollBeyondLastLine: false,
                renderLineHighlight: "none",
                wordWrap: "on",
                tabSize: 4,
                insertSpaces: true,
            });
            editor.onDidChangeModelContent(save);
            editor.onDidChangeCursorPosition(({ position: p }) => position(p.lineNumber, p.column));
            if (document.activeElement === source) {
                editor.setPosition(editor.getModel().getPositionAt(source.selectionStart));
                editor.focus();
            } else position(1, 1);
            // Once Monaco takes over, only the editor used by Run should be editable.
            source.remove();
        });
    };
    document.head.append(loader);
}

const saved = readSetting("code");
source.value = saved ?? example;
source.setSelectionRange(0, 0);
if (saved !== null) byId("save").textContent = "Saved locally";
source.oninput = event => {
    if (event.inputType === "insertLineBreak") {
        const before = source.value.slice(0, source.selectionStart - 1);
        const line = before.slice(before.lastIndexOf("\n") + 1);
        const indent = line.match(/^\s*/)[0] + (line.trimEnd().endsWith(":") ? "    " : "");
        if (indent) source.setRangeText(indent, source.selectionStart, source.selectionEnd, "end");
    }
    save();
};
document.addEventListener("selectionchange", textPosition);
position(1, 1);
if (mac) runButton.querySelector("kbd").textContent = "⌘ ↵";
updateButton();
applyTheme();
startWorker();
loadEditor();
