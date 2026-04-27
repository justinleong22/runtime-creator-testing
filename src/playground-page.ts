/** Self-contained playground UI (served at GET /playground). */
export function getPlaygroundHtml(): string {
  const nl = JSON.stringify("\n");
  const nlnl = JSON.stringify("\n\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Runtime playground</title>
  <style>
    :root { font-family: ui-sans-serif, system-ui, sans-serif; }
    body { margin: 0; background: #0f1419; color: #e6edf3; min-height: 100vh; display: flex; flex-direction: column; }
    header { padding: 12px 16px; border-bottom: 1px solid #30363d; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    header h1 { font-size: 1rem; margin: 0; font-weight: 600; }
    main { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 0; min-height: 0; }
    @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
    label { font-size: 0.75rem; color: #8b949e; display: block; margin-bottom: 4px; }
    .panel { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid #30363d; }
    @media (max-width: 900px) { .panel { border-right: none; border-bottom: 1px solid #30363d; } }
    textarea { flex: 1; margin: 0; padding: 12px; border: none; resize: none; font-family: ui-monospace, monospace;
      font-size: 13px; line-height: 1.45; background: #161b22; color: #e6edf3; min-height: 220px; }
    .out-wrap { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: 12px; background: #0d1117; }
    pre#out { flex: 1; margin: 0; overflow: auto; font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
    .meta { font-size: 12px; color: #8b949e; padding: 8px 12px; border-top: 1px solid #30363d; }
    button { background: #238636; color: #fff; border: none; padding: 8px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; }
    button:hover { background: #2ea043; }
    button.secondary { background: #21262d; color: #e6edf3; }
    button.secondary:hover { background: #30363d; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .err { color: #f85149; }
    .ok { color: #3fb950; }
    label.inline { display: inline-flex; align-items: center; gap: 6px; margin-left: 8px; font-size: 0.8rem; color: #c9d1d9; }
    input[type="checkbox"] { accent-color: #238636; }
    .copy-panel { display: block; padding: 10px 16px; background: #161b22; border-bottom: 1px solid #30363d; }
    .copy-panel .copy-panel-hint { font-size: 11px; color: #8b949e; margin: 0 0 10px 0; line-height: 1.4; }
    .copy-panel h2 { font-size: 12px; margin: 0 0 8px 0; color: #c9d1d9; font-weight: 600; }
    .copy-row { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; flex-wrap: wrap; }
    .copy-row label { min-width: 100px; margin: 0; font-size: 11px; color: #8b949e; }
    .copy-row input { flex: 1; min-width: 180px; background: #0d1117; border: 1px solid #30363d; color: #e6edf3; padding: 6px 8px; font-family: ui-monospace, monospace; font-size: 11px; border-radius: 4px; }
    .copy-row button { flex-shrink: 0; padding: 6px 10px; font-size: 11px; }
    .workspace-panel { display: none; padding: 10px 16px; background: #0d1117; border-bottom: 1px solid #30363d; max-height: 200px; overflow: auto; }
    .workspace-panel.visible { display: block; }
    .workspace-panel h2 { font-size: 12px; margin: 0 8px 0 0; color: #c9d1d9; font-weight: 600; display: inline; }
    .workspace-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
    .workspace-panel .path-label { font-size: 11px; color: #8b949e; font-family: ui-monospace, monospace; word-break: break-all; }
    #workspaceList { margin: 0; padding: 0 0 0 16px; font-size: 12px; font-family: ui-monospace, monospace; line-height: 1.5; color: #e6edf3; }
    #workspaceList li { cursor: default; }
    #workspaceList li.dir { cursor: pointer; color: #58a6ff; }
    #workspaceList li.dir:hover { text-decoration: underline; }
    #workspaceList li.file { cursor: pointer; color: #c9d1d9; }
    #workspaceList li.file:hover { text-decoration: underline; color: #e6edf3; }
    .editor-toolbar { padding: 8px 12px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .editor-toolbar label { margin: 0; font-size: 0.75rem; color: #58a6ff; }
    .issue-banner { display: none; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 16px; background: #21262d; border-bottom: 1px solid #30363d; font-size: 13px; line-height: 1.45; }
    .issue-banner.visible { display: flex; }
    .issue-banner .issue-label { color: #8b949e; font-weight: 600; }
    .issue-banner a { color: #58a6ff; text-decoration: none; }
    .issue-banner a:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <header>
    <h1>Runtime playground</h1>
    <p style="margin:0 0 8px 0;width:100%;font-size:12px;color:#8b949e;line-height:1.4;">
      <strong>New session</strong> clones the default repo; click a file in <strong>Workspace</strong> to edit it. <strong>Save</strong> writes to disk (Ctrl/Cmd+S). <strong>Run</strong> runs the open file with <code>node</code> if it is <code>.js</code> / <code>.mjs</code> / <code>.cjs</code>. Output on the right.
    </p>
    <button type="button" id="btnNew">New session</button>
    <button type="button" id="btnSave" class="secondary">Save</button>
    <button type="button" id="btnRun">Run</button>
    <label class="inline"><input type="checkbox" id="autoRun" /> Run on edit (debounced)</label>
    <span class="meta" id="status" style="border:none;padding:0;margin-left:auto;"></span>
  </header>
  <aside id="issueBanner" class="issue-banner" role="status" aria-label="GitHub issue">
    <span class="issue-label">Working on</span>
    <a id="issueBannerLink" href="#" target="_blank" rel="noopener noreferrer"></a>
  </aside>
  <section id="copyPanel" class="copy-panel" aria-label="Copy commands">
    <h2>Copy for terminal / sharing</h2>
    <p id="copyPanelHint" class="copy-panel-hint">Click <strong>New session</strong>, open <code>?runtime=…</code>, or resume from this browser — then use Copy for each line.</p>
    <div class="copy-row">
      <label for="copyId">Runtime id</label>
      <input id="copyId" type="text" readonly autocomplete="off" />
      <button type="button" class="secondary" data-copy-target="copyId">Copy</button>
    </div>
    <div class="copy-row">
      <label for="copyPath">Workspace path</label>
      <input id="copyPath" type="text" readonly placeholder="(fetch after session)" autocomplete="off" />
      <button type="button" class="secondary" data-copy-target="copyPath">Copy</button>
    </div>
    <div class="copy-row">
      <label for="copyCd">cd into workspace</label>
      <input id="copyCd" type="text" readonly autocomplete="off" />
      <button type="button" class="secondary" data-copy-target="copyCd">Copy</button>
    </div>
    <div class="copy-row">
      <label for="copyDeleteCurl">Delete runtime (curl)</label>
      <input id="copyDeleteCurl" type="text" readonly autocomplete="off" />
      <button type="button" class="secondary" data-copy-target="copyDeleteCurl">Copy</button>
    </div>
    <div class="copy-row">
      <label for="copyPlaygroundUrl">This playground link</label>
      <input id="copyPlaygroundUrl" type="text" readonly autocomplete="off" />
      <button type="button" class="secondary" data-copy-target="copyPlaygroundUrl">Copy</button>
    </div>
  </section>
  <section id="workspacePanel" class="workspace-panel" aria-label="Workspace files">
    <div class="workspace-toolbar">
      <h2>Workspace</h2>
      <button type="button" id="btnWsRefresh" class="secondary">Refresh</button>
      <button type="button" id="btnWsUp" class="secondary" style="display:none;">↑ Parent</button>
      <span id="wsPathLabel" class="path-label"></span>
    </div>
    <ul id="workspaceList"></ul>
  </section>
  <main>
    <section class="panel">
      <div class="editor-toolbar">
        <label for="code" id="codeFileLabel">playground.mjs</label>
        <button type="button" id="btnScratch" class="secondary" title="Reset to sample playground.mjs">Sample playground</button>
      </div>
      <textarea id="code" spellcheck="false"></textarea>
    </section>
    <section class="panel" style="border-right:none;">
      <div class="out-wrap">
        <label>Output (stdout / stderr)</label>
        <pre id="out"></pre>
      </div>
      <div class="meta" id="result"></div>
    </section>
  </main>
  <script>
(function () {
  var NL = ${nl};
  var NLNL = ${nlnl};
  var LS_KEY = "runtimePlaygroundId";
  var defaultCode = [
    "// Edit and click Run (or enable Run on edit)",
    "console.log(1 + 2);",
    "console.error('stderr demo');",
  ].join(NL);

  var codeEl = document.getElementById("code");
  var outEl = document.getElementById("out");
  var resultEl = document.getElementById("result");
  var statusEl = document.getElementById("status");
  var issueBanner = document.getElementById("issueBanner");
  var issueBannerLink = document.getElementById("issueBannerLink");
  var btnNew = document.getElementById("btnNew");
  var btnSave = document.getElementById("btnSave");
  var btnRun = document.getElementById("btnRun");
  var btnScratch = document.getElementById("btnScratch");
  var autoRun = document.getElementById("autoRun");
  var codeFileLabel = document.getElementById("codeFileLabel");

  var runtimeId = null;
  var debounceTimer = null;
  var openFileRel = "playground.mjs";

  function updateFileLabel() {
    if (codeFileLabel) codeFileLabel.textContent = openFileRel || "playground.mjs";
  }

  function canRunCurrentFile() {
    return /\.(mjs|js|cjs)$/i.test(openFileRel || "");
  }

  async function openFileFromRel(rel) {
    if (!runtimeId || !rel) return;
    try {
      var r = await fetch(
        "/runtimes/" +
          encodeURIComponent(runtimeId) +
          "/file?rel=" +
          encodeURIComponent(rel),
      );
      var j = await r.json();
      if (r.status === 404 && rel === "playground.mjs") {
        openFileRel = "playground.mjs";
        codeEl.value = defaultCode;
        updateFileLabel();
        setStatus("playground.mjs not in repo yet — sample loaded", "ok");
        return;
      }
      if (!r.ok) throw new Error(j.error || j.detail || r.status);
      openFileRel = j.rel || rel;
      codeEl.value = j.content;
      updateFileLabel();
      setStatus("Editing " + openFileRel, "ok");
    } catch (e) {
      setStatus(String(e.message || e), "err");
    }
  }

  async function saveCurrentFile() {
    if (!runtimeId || !openFileRel) return;
    var payload = { files: {} };
    payload.files[openFileRel] = codeEl.value;
    try {
      var r = await fetch("/runtimes/" + encodeURIComponent(runtimeId) + "/files", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      var j = await r.json();
      if (!r.ok) throw new Error(j.error || j.detail || r.status);
      setStatus("Saved " + openFileRel, "ok");
      loadWorkspaceListing();
    } catch (e) {
      setStatus(String(e.message || e), "err");
    }
  }

  codeEl.value = defaultCode;
  updateFileLabel();

  function showIssueBanner(issue) {
    if (!issueBanner || !issueBannerLink) return;
    if (!issue || typeof issue.number !== "number") {
      issueBanner.classList.remove("visible");
      return;
    }
    issueBanner.classList.add("visible");
    var title = issue.title || "Issue #" + issue.number;
    issueBannerLink.textContent =
      issue.owner + "/" + issue.repo + "#" + issue.number + " — " + title;
    issueBannerLink.href =
      issue.html_url ||
      "https://github.com/" +
        issue.owner +
        "/" +
        issue.repo +
        "/issues/" +
        issue.number;
  }

  function setStatus(msg, cls) {
    statusEl.textContent = msg || "";
    statusEl.className = "meta " + (cls || "");
  }

  var copyPanel = document.getElementById("copyPanel");
  var copyPanelHint = document.getElementById("copyPanelHint");
  var workspacePanel = document.getElementById("workspacePanel");
  var workspaceList = document.getElementById("workspaceList");
  var wsPathLabel = document.getElementById("wsPathLabel");
  var btnWsRefresh = document.getElementById("btnWsRefresh");
  var btnWsUp = document.getElementById("btnWsUp");
  var wsRel = "";

  function hideWorkspacePanel() {
    wsRel = "";
    if (workspacePanel) workspacePanel.classList.remove("visible");
    if (workspaceList) workspaceList.innerHTML = "";
    if (btnWsUp) btnWsUp.style.display = "none";
    if (wsPathLabel) wsPathLabel.textContent = "";
  }

  async function loadWorkspaceListing() {
    if (!runtimeId || !workspacePanel || !workspaceList) {
      hideWorkspacePanel();
      return;
    }
    workspacePanel.classList.add("visible");
    if (wsPathLabel) wsPathLabel.textContent = wsRel || "(repository root)";
    if (btnWsUp) btnWsUp.style.display = wsRel ? "inline-block" : "none";
    workspaceList.innerHTML = "Loading…";
    try {
      var q = wsRel ? "?rel=" + encodeURIComponent(wsRel) : "";
      var r = await fetch("/runtimes/" + encodeURIComponent(runtimeId) + "/listing" + q);
      var j = await r.json();
      if (!r.ok) throw new Error(j.error || j.detail || "HTTP " + r.status);
      workspaceList.innerHTML = "";
      if (!j.entries || !j.entries.length) {
        var emptyLi = document.createElement("li");
        emptyLi.textContent = "(empty)";
        workspaceList.appendChild(emptyLi);
        return;
      }
      j.entries.forEach(function (ent) {
        var li = document.createElement("li");
        li.textContent = ent.name + (ent.type === "dir" ? "/" : "");
        if (ent.type === "dir") {
          li.className = "dir";
          li.addEventListener("click", function () {
            wsRel = wsRel ? wsRel + "/" + ent.name : ent.name;
            loadWorkspaceListing();
          });
        } else {
          li.className = "file";
          li.addEventListener("click", function () {
            var full = wsRel ? wsRel + "/" + ent.name : ent.name;
            openFileFromRel(full);
          });
        }
        workspaceList.appendChild(li);
      });
    } catch (e) {
      workspaceList.innerHTML = "";
      var errLi = document.createElement("li");
      errLi.textContent = String(e.message || e);
      errLi.className = "err";
      workspaceList.appendChild(errLi);
    }
  }

  function clearStoredRuntime() {
    runtimeId = null;
    try {
      localStorage.removeItem(LS_KEY);
    } catch (e) {}
  }

  /** If this id is gone (404), drop localStorage so the next New session actually POSTs. */
  async function verifyRuntimeOrClear(id) {
    var r = await fetch("/runtimes/" + encodeURIComponent(id));
    if (r.ok) return true;
    clearStoredRuntime();
    setStatus("That runtime no longer exists on this server — click New session", "err");
    await refreshCopyPanel();
    return false;
  }

  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        setStatus("Copied to clipboard", "ok");
      }).catch(function () {
        window.prompt("Copy:", text);
      });
    } else {
      window.prompt("Copy:", text);
    }
  }

  async function refreshCopyPanel() {
    if (!runtimeId) {
      showIssueBanner(null);
      hideWorkspacePanel();
      if (copyPanelHint) {
        copyPanelHint.textContent =
          "Click New session, open ?runtime=…, or resume from this browser — then use Copy for each line.";
      }
      document.getElementById("copyId").value = "";
      document.getElementById("copyPath").value = "";
      document.getElementById("copyCd").value = "";
      document.getElementById("copyDeleteCurl").value = "";
      document.getElementById("copyPlaygroundUrl").value = window.location.origin + "/playground";
      return;
    }
    if (copyPanelHint) copyPanelHint.textContent = "Session active — copy what you need below.";
    document.getElementById("copyId").value = runtimeId;
    var origin = window.location.origin;
    document.getElementById("copyPlaygroundUrl").value =
      origin + "/playground?runtime=" + encodeURIComponent(runtimeId);
    document.getElementById("copyDeleteCurl").value =
      "curl -sS -X DELETE " + JSON.stringify(origin + "/runtimes/" + runtimeId);
    try {
      var r = await fetch("/runtimes/" + encodeURIComponent(runtimeId));
      var m = await r.json();
      if (r.status === 404) {
        clearStoredRuntime();
        showIssueBanner(null);
        setStatus("Runtime was deleted — click New session to clone again", "err");
        await refreshCopyPanel();
        return;
      }
      if (r.ok && m.path) {
        document.getElementById("copyPath").value = m.path;
        document.getElementById("copyCd").value = "cd " + JSON.stringify(m.path);
        showIssueBanner(m.githubIssue || null);
      } else {
        document.getElementById("copyPath").value = "";
        document.getElementById("copyCd").value = "";
        showIssueBanner(null);
      }
    } catch (e) {
      document.getElementById("copyPath").value = "";
      document.getElementById("copyCd").value = "";
      showIssueBanner(null);
    }
    await loadWorkspaceListing();
  }

  copyPanel.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!(t instanceof HTMLElement)) return;
    var id = t.getAttribute("data-copy-target");
    if (!id) return;
    var inp = document.getElementById(id);
    if (inp && "value" in inp) copyToClipboard(inp.value);
  });

  function appendOut(s) {
    outEl.textContent += s;
    outEl.scrollTop = outEl.scrollHeight;
  }

  async function parseSseResponse(res) {
    outEl.textContent = "";
    resultEl.textContent = "";
    if (!res.ok) {
      var errText = await res.text();
      appendOut("[HTTP " + res.status + "] " + errText + NL);
      return;
    }
    var reader = res.body.getReader();
    var dec = new TextDecoder();
    var buf = "";
    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      var parts = buf.split(NLNL);
      buf = parts.pop() || "";
      for (var i = 0; i < parts.length; i++) {
        var block = parts[i];
        if (!block.trim()) continue;
        var eventName = "message";
        var dataLines = [];
        block.split(NL).forEach(function (line) {
          if (line.indexOf("event:") === 0) eventName = line.slice(6).trim();
          else if (line.indexOf("data:") === 0) dataLines.push(line.slice(5).trimStart());
        });
        var dataStr = dataLines.join(NL);
        var payload;
        try { payload = JSON.parse(dataStr); } catch (e) { payload = dataStr; }
        if (eventName === "stdout" && payload && payload.data != null) appendOut(String(payload.data));
        else if (eventName === "stderr" && payload && payload.data != null) appendOut(String(payload.data));
        else if (eventName === "result") {
          resultEl.textContent = JSON.stringify(payload, null, 2);
          if (payload && payload.exitCode === 0) resultEl.className = "meta ok";
          else resultEl.className = "meta err";
        } else if (eventName === "error") {
          appendOut(NL + "[event:error] " + JSON.stringify(payload) + NL);
          resultEl.className = "meta err";
        }
      }
    }
  }

  async function newSession() {
    btnNew.disabled = true;
    setStatus("Creating…");
    try {
      var res = await fetch("/runtimes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || res.status);
      runtimeId = data.id;
      try {
        localStorage.setItem(LS_KEY, runtimeId);
      } catch (e) {}
      if (data.github && data.github.issue) {
        var iss = data.github.issue;
        setStatus(
          "Cloned " + iss.owner + "/" + iss.repo + " (issue #" + iss.number + ")",
          "ok",
        );
      } else if (data.github && data.github.cloneUrl) {
        setStatus(
          "Cloned " + String(data.github.cloneUrl).replace(/\\.git$/i, ""),
          "ok",
        );
      } else {
        setStatus(
          "Session " +
            runtimeId.slice(0, 8) +
            "… (no git clone — click New session if you expected a repo)",
          "ok",
        );
      }
      openFileRel = "playground.mjs";
      codeEl.value = defaultCode;
      updateFileLabel();
      wsRel = "";
      await refreshCopyPanel();
    } catch (e) {
      setStatus(String(e.message || e), "err");
      runtimeId = null;
      hideWorkspacePanel();
      refreshCopyPanel();
    } finally {
      btnNew.disabled = false;
    }
  }

  async function run() {
    if (!runtimeId) {
      setStatus("Create a session first", "err");
      return;
    }
    if (!canRunCurrentFile()) {
      setStatus("Run only works for .js / .mjs / .cjs — open one of those files", "err");
      return;
    }
    btnRun.disabled = true;
    setStatus("Running…");
    outEl.textContent = "";
    resultEl.textContent = "";
    resultEl.className = "meta";
    try {
      var res = await fetch("/runtimes/" + encodeURIComponent(runtimeId) + "/run-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: codeEl.value, filename: openFileRel }),
      });
      await parseSseResponse(res);
      setStatus("Done", "ok");
    } catch (e) {
      appendOut(String(e.message || e) + NL);
      setStatus("Failed", "err");
    } finally {
      btnRun.disabled = false;
    }
  }

  if (btnWsRefresh) btnWsRefresh.addEventListener("click", function () { loadWorkspaceListing(); });
  if (btnWsUp) {
    btnWsUp.addEventListener("click", function () {
      var parts = wsRel.split("/").filter(Boolean);
      parts.pop();
      wsRel = parts.join("/");
      loadWorkspaceListing();
    });
  }

  if (btnSave) btnSave.addEventListener("click", function () { saveCurrentFile(); });
  if (btnScratch) {
    btnScratch.addEventListener("click", function () {
      openFileRel = "playground.mjs";
      codeEl.value = defaultCode;
      updateFileLabel();
      setStatus("Sample playground.mjs", "ok");
    });
  }

  btnNew.addEventListener("click", newSession);
  btnRun.addEventListener("click", run);

  codeEl.addEventListener("keydown", function (ev) {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "s") {
      ev.preventDefault();
      if (runtimeId) saveCurrentFile();
    }
  });

  codeEl.addEventListener("input", function () {
    if (!autoRun.checked) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      if (runtimeId && canRunCurrentFile()) run();
    }, 600);
  });

  (function init() {
    var params = new URLSearchParams(window.location.search);
    var fromUrl = params.get("runtime");
    if (fromUrl && /^[0-9a-f-]{36}$/i.test(fromUrl)) {
      void verifyRuntimeOrClear(fromUrl).then(function (ok) {
        if (!ok) return;
        runtimeId = fromUrl;
        wsRel = "";
        try {
          localStorage.setItem(LS_KEY, runtimeId);
        } catch (e) {}
        setStatus("Runtime " + fromUrl.slice(0, 8) + "… (from link)", "ok");
        return refreshCopyPanel().then(function () {
          var p = document.getElementById("copyPath").value;
          if (p) setStatus(p, "ok");
          return openFileFromRel("playground.mjs");
        });
      });
      return;
    }
    var saved = null;
    try {
      saved = localStorage.getItem(LS_KEY);
    } catch (e) {}
    if (saved && /^[0-9a-f-]{36}$/i.test(saved)) {
      void verifyRuntimeOrClear(saved).then(function (ok) {
        if (!ok) return;
        runtimeId = saved;
        wsRel = "";
        setStatus("Resume " + saved.slice(0, 8) + "… (New session reclones default repo)", "ok");
        refreshCopyPanel().then(function () {
          return openFileFromRel("playground.mjs");
        });
      });
    } else {
      setStatus("Click New session", "");
      refreshCopyPanel();
    }
  })();
})();
  </script>
</body>
</html>`;
}
