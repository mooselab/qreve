"use strict";
const QReveSetup = (() => {
  const commands = {
    mac: [
      "python3.13 -m venv .venv",
      ".venv/bin/python -m pip install -r requirements-local.txt",
      ".venv/bin/python run_local.py --check",
      ".venv/bin/python run_local.py"
    ].join("\n"),
    windows: [
      "py -3.13 -m venv .venv",
      ".\\.venv\\Scripts\\python.exe -m pip install -r requirements-local.txt",
      ".\\.venv\\Scripts\\python.exe run_local.py --check",
      ".\\.venv\\Scripts\\python.exe run_local.py"
    ].join("\n")
  };
  const packages = [
    ["qiskit", "Build circuits and translate them for the simulator."],
    ["qiskit-aer", "Run ideal and noisy circuit simulations on your computer."],
    ["qiskit-ibm-runtime", "Provide IBM fake-device snapshots for simulated device noise, not QPU access."],
    ["Flask", "Serve the local website and its simulation API."],
    ["numpy", "Work with numerical arrays and quantum states."],
    ["scipy", "Provide scientific numerical routines."],
    ["matplotlib", "Support the Python visualization helpers included in the package."],
    ["dash", "Support the Python visualization helpers included in the package."]
  ];

  function mount(host, trigger, download) {
    host.innerHTML = `
      <div class="setup-heading">
        <div><div class="eyebrow">Get started with QReve</div><h2 id="setup-title" tabindex="-1">Use the browser, or run the full local version</h2></div>
        <button id="setup-dismiss" type="button">Continue to the lesson</button>
      </div>
      <div class="setup-editions">
        <article><h3>In your browser</h3><p><strong>No installation needed.</strong> Open the website to edit circuits, explore the lessons and run browser-based simulations, including the teaching noise models.</p><p>You do not need Python, Qiskit or Node.js for these activities.</p></article>
        <article><h3>Full local version</h3><p>Keep everything above and add <strong>Qiskit Aer and IBM fake-device simulations</strong>, backend density-matrix inspection, and the local Bell/GHZ examples.</p><p>Requires <strong>Python 3.11-3.13</strong> and the packages below. No IBM account or API key is needed; fake devices are simulations, not real quantum hardware.</p></article>
      </div>
      <p class="setup-core"><strong>Core packages:</strong> <code>qiskit</code>, <code>qiskit-aer</code>, <code>qiskit-ibm-runtime</code>, <code>Flask</code>, <code>numpy</code> and <code>scipy</code>. The full package also installs <code>matplotlib</code> and <code>dash</code> for its Python visualization helpers.</p>
      <details id="setup-install">
        <summary>Install and run the full local version</summary>
        <div class="setup-instructions">
          <h3>1. Download and extract the project</h3>
          <p>Install <a href="https://www.python.org/downloads/" target="_blank" rel="noopener noreferrer">Python 3.13</a> (3.11 and 3.12 also work with this release). Download the local ZIP and extract it. Open a terminal in the extracted <code>moose-quantum-local</code> folder, where <code>run_local.py</code> and <code>requirements-local.txt</code> are located.</p>
          <p><a id="setup-download" class="setup-download" download="moose-quantum-local.zip">Download full local version</a></p>
          <p id="setup-offline-note" class="setup-note" hidden>The standalone HTML contains the browser edition only, not the Python runtime or the local ZIP. If the ZIP is not beside your offline copy at <code>ketlab/downloads/</code>, download it from the hosted QReve website.</p>
          <h3>2. Install the dependencies, check, then start</h3>
          <p>Select your system and run these commands <strong>one line at a time</strong>. Only continue if the previous command succeeds. The first line creates an isolated environment; the second installs every required package at the versions listed in <code>requirements-local.txt</code>.</p>
          <div class="setup-command-tools"><label for="setup-os">Your system <select id="setup-os"><option value="mac">macOS / Linux</option><option value="windows">Windows (PowerShell)</option></select></label><button id="setup-copy" type="button">Copy commands</button></div>
          <pre id="setup-commands" tabindex="0" aria-label="Local installation commands"><code></code></pre>
          <p id="setup-copy-status" role="status" aria-live="polite"></p>
          <p class="setup-note">These commands use Python 3.13. If you installed 3.11 or 3.12, change only <code>python3.13</code> (macOS/Linux) or <code>py -3.13</code> (Windows) on the first line to that version. The remaining commands use the new environment directly; activation is not needed.</p>
          <p><code>--check</code> runs real backend checks and exits. Wait for <strong>PASS</strong> before the last command. The last command starts the website and opens <a href="http://127.0.0.1:8061/" target="_blank" rel="noopener noreferrer">http://127.0.0.1:8061/</a>. Keep the terminal open while using it; press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop. This address is on your own computer, not a public website.</p>
          <p>Internet access is needed to download Python and install the packages. After installation, the bundled simulations run locally. The ZIP does not include Python or preinstalled dependencies. If the check fails, read its error and the included <code>README.md</code> before starting.</p>
          <h3>3. Open the backend features</h3>
          <p>In the locally running site, choose <strong>Quantum noise &gt; Compare executions</strong>. Expand <strong>Optional: local Aer and IBM fake devices</strong>, then choose <strong>Open optional backend comparison</strong>. Select a simulator, set your shots and run. Opening <code>index.html</code> or the standalone offline HTML alone does not start this backend.</p>
          <details class="setup-package-details"><summary>What each installed package does</summary>
            <div class="setup-table-scroll"><table id="setup-packages"><thead><tr><th scope="col">Package</th><th scope="col">Used for</th></tr></thead><tbody></tbody></table></div>
            <p class="setup-note">Use <code>requirements-local.txt</code> as the version list rather than installing unrelated latest releases one by one. Pip also installs their required dependencies.</p>
          </details>
        </div>
      </details>
      <details id="setup-hosting">
        <summary>For maintainers: publishing QReve online</summary>
        <div class="setup-instructions">
          <p><strong>Browser-only site:</strong> publish the extracted static release with <code>index.html</code> at its root and keep <code>downloads/</code>. GitHub Pages serves these files but cannot run the Python backend. Users can download the full local version from the site.</p>
          <p><strong>Full online service:</strong> install the local package's dependencies on a server and run <code>ketlab.server:app</code> with a production WSGI server, such as Gunicorn. Serve both the entry page and <code>/api/</code> from that app under the same origin. Only the app-served page signals that a backend is available. Configure HTTPS and set request limits, timeouts and concurrency limits for the simulation jobs. These production settings must be configured separately; <code>run_local.py</code> is a local development launcher, not a public deployment service.</p>
          <p><a href="https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site" target="_blank" rel="noopener noreferrer">GitHub Pages deployment</a> <span aria-hidden="true"> / </span> <a href="https://flask.palletsprojects.com/en/stable/deploying/" target="_blank" rel="noopener noreferrer">Flask production deployment</a></p>
        </div>
      </details>`;
    const find = id => host.querySelector("#" + id);
    find("setup-download").setAttribute("href", download.getAttribute("href"));
    find("setup-offline-note").hidden = location.protocol !== "file:";
    const body = find("setup-packages").querySelector("tbody");
    for (const [name, description] of packages) {
      const row = document.createElement("tr"), label = document.createElement("th"), code = document.createElement("code"), value = document.createElement("td");
      label.scope = "row";code.textContent = name;label.append(code);value.textContent = description;
      row.append(label,value);body.append(row);
    }
    let copyEpoch = 0;
    const updateCommands = () => {
      copyEpoch++;
      find("setup-commands").querySelector("code").textContent = commands[find("setup-os").value];
      find("setup-copy-status").textContent = "";
    };
    updateCommands();
    find("setup-os").addEventListener("change", updateCommands);
    find("setup-copy").addEventListener("click", async () => {
      const epoch = ++copyEpoch;
      try {
        await navigator.clipboard.writeText(commands[find("setup-os").value]);
        if (epoch === copyEpoch) find("setup-copy-status").textContent = "Commands copied. Run one line at a time.";
      } catch (_) {
        if (epoch !== copyEpoch) return;
        const range = document.createRange();range.selectNodeContents(find("setup-commands"));
        const selection = window.getSelection();selection.removeAllRanges();selection.addRange(range);
        find("setup-copy-status").textContent = "Clipboard access is unavailable. The commands are selected; copy them with your keyboard.";
      }
    });
    const show = visible => {
      host.hidden = !visible;
      trigger.setAttribute("aria-expanded",String(visible));
    };
    trigger.addEventListener("click", () => {
      show(true);find("setup-install").open = true;
      find("setup-title").focus({preventScroll:true});host.scrollIntoView({block:"start"});
    });
    find("setup-dismiss").addEventListener("click", () => {show(false);trigger.focus({preventScroll:true});});
    return {showFor:key => show(key === "qubit")};
  }
  return {mount};
})();
