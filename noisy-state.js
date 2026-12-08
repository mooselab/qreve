/* The density comparison is opt-in. Playback only updates its context. */
"use strict";
const NoisyState = (() => {
  const views = new WeakMap();
  const engine = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const fmt = x => Math.abs(x) >= 1e-12 && Math.abs(x) < 1e-5 ? x.toExponential(2) : Number(x.toFixed(5)).toString();
  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }
  function table(headers, rows) {
    const wrap = el("div", null, "sv-scroll"), t = el("table", null, "sv-table");
    const row = t.createTHead().insertRow();
    for (const name of headers) {
      const th = el("th", name); th.scope = "col"; row.append(th);
    }
    const body = t.createTBody();
    for (const values of rows) {
      const tr = body.insertRow();
      values.forEach((v, i) => {
        const cell = el(i ? "td" : "th", v);
        if (!i) cell.scope = "row";
        tr.append(cell);
      });
    }
    wrap.append(t); return wrap;
  }
  function validate(data, n) {
    const finite = (a, len) => Array.isArray(a) && a.length === len && a.every(Number.isFinite);
    if (!data || !finite(data.probs, 2 ** n) || !Number.isFinite(data.purity) ||
        !Array.isArray(data.bloch) || data.bloch.length !== n || !data.bloch.every(v => finite(v, 3)))
      throw Error("The server did not return a complete logical density comparison.");
  }
  function results(target, input, result) {
    const {n, idealP, inspected:q} = input, {probs, bloch, purity, idealState} = result;
    const top = Array.from(probs.keys()).sort((a,b) =>
      Math.max(idealP[b], probs[b]) - Math.max(idealP[a], probs[a]) || a-b).slice(0,6);
    const ideal = engine.bloch(idealState, q), noisy = bloch[q];
    const localRow = (label, v) => [label, ...v.map(fmt), fmt((1 + v.reduce((s,x) => s+x*x, 0))/2)];
    target.replaceChildren(
      el("h4", "Logical basis before readout"),
      el("p", `Top ${top.length} of ${probs.length} by weight in either state. Read labels left to right: q0, q1, ... .`, "sv-note"),
      table(["Basis", "Ideal P", "Gate-noisy P"], top.map(i =>
        [engine.display.bits(i,n), fmt(idealP[i]), fmt(probs[i])])),
      el("h4", `Local state of q${q}`),
      table(["State", "X", "Y", "Z", "Local purity"], [localRow("Ideal", ideal), localRow("Gate-noisy", noisy)]),
      el("p", `Whole logical register purity: ${fmt(purity)} (ideal: 1). Local purity describes only q${q}.`, "sv-note"));
  }
  function mount(root) {
    let input, key, pending = null, error = "";
    const cache = new Map(), button = el("button", "Compare this step"), actions = el("div", null, "se-actions");
    const note = el("p", null, "sv-note"), status = el("p", null, "sv-note"), output = el("div");
    status.setAttribute("role", "status");
    button.type = "button"; actions.append(button);
    root.classList.add("card");
    root.replaceChildren(el("div", "State inspector", "eyebrow"), el("h3", "Before measurement"), note, actions, status, output);

    function draw() {
      const {model, n, step, backend} = input;
      const remote = model === "aer" || model === "fake";
      const result = remote && cache.get(key);
      note.textContent = model === "ideal" ? "Ideal mode leaves the premeasurement state unchanged. Only finite-shot sampling can change the chart." :
        model === "custom" ? "Custom readout noise changes recorded bits, not the premeasurement state. The ideal state inspector still applies." :
        remote ? `Step ${step} on ${model === "fake" ? backend : "Educational Aer"}. Compare the exact density matrix before readout with the ideal state. The sampled chart also includes readout and finite-shot effects.` :
        "This model does not support density comparison.";
      if (model === "aer" && !input.enable_gate_noise && !input.enable_thermal_relaxation)
        note.textContent += " Gate depolarization and thermal relaxation are off; readout errors alone leave this state unchanged.";
      const offline = typeof location !== "undefined" && location.protocol === "file:";
      actions.hidden = !remote;
      button.disabled = !remote || !!pending || !!result || n > 4 || offline;
      status.textContent = !remote ? "" : n > 4 ? "Comparison supports up to 4 logical qubits." :
        offline ? "Start the local Moose Quantum server for an Aer comparison." : error ? "Comparison unavailable. " + error :
        pending ? "Computing the logical density matrix..." : result ? "Comparison ready." :
        "Runs only when requested for this circuit prefix.";
      if (result) results(output, input, result);
      else output.replaceChildren();
    }
    button.onclick = async () => {
      if (button.disabled) return;
      const body = key, {n} = input;
      const request = new AbortController();
      pending = request; error = ""; draw();
      try {
        const res = await fetch("/api/noisy-state", {method:"POST", headers:{"Content-Type":"application/json"},
          body, signal:request.signal});
        const data = await res.json().catch(() => null);
        if (!res.ok) throw Error(data?.error || `Local server returned HTTP ${res.status}.`);
        if (request !== pending) return;
        validate(data, n);
        // Populations alone cannot give ideal X/Y; evolve the same logical prefix.
        data.idealState = engine.evolve(n, JSON.parse(body).ops);
        cache.set(body, data);
        if (cache.size > 8) cache.delete(cache.keys().next().value);
      } catch (e) {
        if (request === pending) error = e.message;
      } finally {
        if (request === pending) { pending = null; draw(); }
      }
    };
    return data => {
      if(!data){pending?.abort();pending=null;return;}
      const {model, n, ops, backend, e01, e10, enable_gate_noise, enable_thermal_relaxation} = data;
      const next = model === "fake" ? JSON.stringify({model,n,ops,backend}) :
        model === "aer" ? JSON.stringify({model,n,ops,e01,e10,enable_gate_noise,enable_thermal_relaxation}) : model;
      if (key !== next) {
        if (pending) pending.abort();
        pending = null; key = next; error = "";
      }
      input = data; draw();
    };
  }
  function render(root, input) {
    if (!views.has(root)) views.set(root, mount(root));
    root.hidden = false;
    views.get(root)(input);
  }
  function clear(root){
    if(views.has(root)){views.get(root)(null);views.delete(root);}
    root.replaceChildren();
  }
  return {render,clear};
})();
if (typeof module !== "undefined") module.exports = NoisyState;
