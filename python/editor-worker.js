// Monaco workers must start on the same origin as the page.
self.MonacoEnvironment = {
    baseUrl: "https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/",
};
importScripts(self.MonacoEnvironment.baseUrl + "vs/base/worker/workerMain.js");
