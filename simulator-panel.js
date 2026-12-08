"use strict";

const SimulatorPanel = (() => {
  const active = new WeakMap();
  const names = {ideal:"Ideal", custom:"Custom readout", aer:"Qiskit Aer", fake:"Fake device"};
  const pageSize = 16;
  const fmt = x => String(+x.toPrecision(6));
  const pct = x => (100 * x).toFixed(2) + "%";
  const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");
  function model() {
    if (typeof SimulatorModel !== "undefined") return SimulatorModel;
    if (typeof module !== "undefined" && module.exports) return require("./simulator-model.js");
    throw Error("The browser simulator model is not loaded. No samples were generated.");
  }
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function option(text, value) {
    const node = el("option", text); node.value = value; return node;
  }
  function table(title, headers) {
    const wrap = el("div", undefined, "sim-scroll"), t = el("table"), head = el("thead"), row = el("tr"), body = el("tbody");
    wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", title);
    for (const label of headers) { const th = el("th", label); th.scope = "col"; row.append(th); }
    head.append(row); t.append(el("caption", title), head, body); wrap.append(t);
    return {wrap, t, body};
  }
  function rowWith(label, values) {
    const row = el("tr"), th = el("th", label); th.scope = "row"; row.append(th);
    for (const value of values) row.append(el("td", value));
    return row;
  }
  function number(field, name, min, max, integer = false) {
    const value = field.valueAsNumber;
    if (!Number.isFinite(value) || (integer && !Number.isInteger(value)) || value < min || value > max)
      throw Error("Enter " + (integer ? "a whole number" : "a number") + " from " + min + " to " + max + " for " + name + ".");
    return value;
  }
  function checkedCounts(values, length, shots) {
    if (!Array.isArray(values) || values.length !== length ||
        !Array.from(values).every(v => Number.isSafeInteger(v) && v >= 0 && v <= shots) ||
        values.reduce((a,b) => a+b, 0) !== shots) throw Error("Invalid counts: wrong register size, count, or shot total.");
    return values;
  }
  function groupCounts(values, n, wires, shots) {
    checkedCounts(values, 2 ** n, shots);
    const bins = Array(2 ** wires.length).fill(0);
    values.forEach((v, index) => {
      let bin = 0; wires.forEach((q,j) => { bin |= ((index >> q) & 1) << j; });
      bins[bin] += v;
    });
    return bins;
  }
  // Wilson pointwise intervals remain informative for 0/N and N/N.
  function interval(k, n) {
    const z = 1.959964, p = k/n, d = 1 + z*z/n, mid = (p + z*z/(2*n))/d;
    const half = z*Math.sqrt(p*(1-p)/n + z*z/(4*n*n))/d;
    return pct(Math.max(0, mid-half)) + " to " + pct(Math.min(1, mid+half));
  }
  async function remote(body, signal, wires) {
    const r = await fetch("/api/sample", {method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body), signal});
    let value;
    try { value = await r.json(); }
    catch { throw Error("Sampling server returned an unreadable response (HTTP " + r.status + ")."); }
    if (!r.ok) throw Error(value?.error || "Sampling failed (HTTP " + r.status + ").");
    return groupCounts(value?.counts, body.n, wires, body.shots);
  }
  function measuredCell(count, shots) {
    const cell = el("td"), p = count/shots;
    cell.dataset.count = count; cell.dataset.frequency = p;
    cell.append(el("b", pct(p)), el("span", count + " / " + shots),
      el("small", "95%: " + interval(count, shots)));
    const bar = el("span", undefined, "sim-bar"); bar.setAttribute("aria-hidden", "true");
    bar.style.setProperty("--sim-fill", pct(p)); cell.append(bar); return cell;
  }
  function drawDistributions(container, run) {
    const cards = el("div", undefined, "sim-cards"), good = [];
    for (const r of run.engines) {
      const card = el("section", undefined, "sim-result");
      card.dataset.simResult = r.key; card.dataset.state = r.state;
      card.append(el("p", r.origin, "sim-kicker"), el("h4", r.name), el("p", r.settings));
      if (r.state === "done") {
        good.push(r);
        const tv = run.exact.reduce((total,p,i) => total + Math.abs(p-r.counts[i]/run.shots), 0)/2;
        const metric = el("strong", fmt(tv)); metric.dataset.simTv = tv;
        card.append(el("span", "TV distance to ideal exact", "sim-metric-label"), metric);
      } else card.append(el("p", r.error ? "Failed: " + r.error : "Waiting for samples.", r.error ? "sim-error" : "sim-note"));
      cards.append(card);
    }
    container.replaceChildren(cards);
    if (!good.length) return;
    const {wrap,t,body} = table("Outcome distribution", ["Bits", "Ideal exact", ...good.map(r => r.name)]);
    t.dataset.simDistribution = "";
    const count = run.exact.length, pages = Math.ceil(count/pageSize);
    const start = run.page*pageSize, end = Math.min(count, start+pageSize);
    for (let i=start; i<end; i++) {
      const bits = Ket.display.bits(i,run.width), row = rowWith(bits, [pct(run.exact[i])]);
      row.dataset.simBits = bits; row.cells[1].dataset.exact = run.exact[i];
      row.cells[1].title = "Ideal probability: " + run.exact[i];
      for (const r of good) {
        const cell = measuredCell(r.counts[i], run.shots); cell.dataset.engine = r.key; row.append(cell);
      }
      body.append(row);
    }
    const expl = el("p", "Each sample column shows frequency, count / shots, and a pointwise 95% Wilson interval. TV is half the sum of absolute frequency differences from the ideal exact distribution; shot noise alone can make it nonzero.", "sim-note");
    container.append(expl, wrap);
    if (pages > 1) {
      const nav = el("div", undefined, "sim-pagination");
      for (const [label, step] of [["Previous outcomes",-1],["Next outcomes",1]]) {
        const b = el("button",label); b.type = "button"; b.dataset.simPage = step;
        b.disabled = run.page+step < 0 || run.page+step >= pages;
        b.onclick = () => {
          run.page += step; drawDistributions(container,run);
          (container.querySelector('[data-sim-page="'+step+'"]:enabled') || container.querySelector("[data-sim-page]:enabled")).focus();
        };
        nav.append(b);
      }
      nav.prepend(el("span", "Outcomes " + (start+1) + " to " + end + " of " + count)); container.append(nav);
    }
  }
  function drawMitigation(container, m) {
    const title = "Z on q" + m.wire;
    const info = el("p", title + "  |  Ideal exact " + fmt(m.ideal) + "  |  Flip probability " + pct(m.e) +
      "  |  " + m.totalShots + " independent shots in total.", "sim-report");
    info.dataset.simIdealZ = m.ideal;
    const {wrap,body} = table("Same observable: " + title, ["Method", "Sample estimate", "Standard error", "Model mean", "Model bias vs ideal", "Shots"]);
    for (const [key,label] of [["raw","Raw"],["zne","ZNE"],["pec","QPD / PEC"]]) {
      const v = m[key], row = rowWith(label, [fmt(v.estimate),fmt(v.se),fmt(v.exact),fmt(v.exact-m.ideal),v.shots]);
      row.dataset.simMethod = key; row.dataset.estimate = v.estimate; row.dataset.se = v.se; row.dataset.shots = v.shots;
      body.append(row);
    }
    const details = el("details", undefined, "sim-details");
    details.append(el("summary", "Noise scales and signed corrections"));
    const points = table("Independent ZNE batches", ["Scale","Effective flip rate","Weight","Estimate","Standard error","Shots"]);
    for (const p of m.zne.points) points.body.append(rowWith(p.scale,[pct(p.effectiveError),fmt(p.weight),fmt(p.estimate),fmt(p.se),p.shots]));
    details.append(points.wrap, el("p","PEC inverse-channel norm: " + fmt(m.pec.gamma) + ". Negative signs sampled: " + m.pec.negativeSigns + " of " + m.pec.shots + "."));
    container.replaceChildren(info,wrap,el("p","Standard error measures shot uncertainty, not bias. ZNE can retain bias. PEC is unbiased under this known flip model, but its variance grows as the flip rate approaches 50%. Signed estimates are not probabilities and can exceed the range [-1, 1].","sim-note"),details);
  }

  function close(root) {
    const entry = active.get(root);
    if (!entry) return;
    entry.cancel(); entry.panel.remove(); active.delete(root);
  }
  function open(root, source) {
    close(root);
    const panel = el("article", undefined, "sim-panel"); panel.dataset.simPanel = "";
    panel.setAttribute("aria-label", "Compare noisy executions"); root.replaceChildren(panel);
    let n, ops, wires;
    try {
      n = source.n;
      if (!Number.isInteger(n) || n < 1 || n > 10) throw Error("Expected a circuit with 1 to 10 wires.");
      wires = [...(source.readout ?? Array.from({length:n},(_,i)=>i))];
      if (!wires.length || new Set(wires).size !== wires.length || !wires.every(q=>Number.isInteger(q)&&q>=0&&q<n))
        throw Error("Readout must contain distinct wires from the circuit.");
      ops = source.ops.map(({g,q,a}) => ({g,q:[...q],...(a === undefined ? {} : {a})}));
    } catch (err) {
      panel.append(el("p", "Cannot open snapshot: " + err.message, "sim-error"));
      active.set(root,{panel,cancel() {}}); return;
    }
    const backends = Array.isArray(source.backends) ? source.backends.filter(b=>typeof b==="string" && b.length) : [];
    const online = source.online === true, server = online && ops.length > 0;
    panel.innerHTML = `
      <header class="sim-head"><p class="sim-kicker">Quantum noise / circuit snapshot</p><h2></h2>
        <p data-sim-summary></p><details class="sim-details"><summary>Inspect the captured circuit</summary><p data-sim-gates></p></details></header>
      <section class="sim-section"><div class="sim-heading"><span>01</span><div><h3>Compare shot distributions</h3>
        <p>Run the same full circuit on each selected simulator. Each shot is an independent draw; no histogram is rounded into counts.</p></div></div>
      <form data-sim-config novalidate><fieldset><legend>Simulators</legend><div class="sim-choices"></div></fieldset>
        <div class="sim-controls"><label>Shots per simulator<input data-sim-shots type="number" min="1" max="8192" step="1" value="1000"></label>
        <label data-sim-custom-settings>Custom flip rate (%)<input data-sim-flip type="number" min="0" max="100" step="any" value="5"></label>
        <label data-sim-fake-settings>Device profile<select data-sim-backend></select></label></div>
        <fieldset data-sim-aer-settings><legend>Aer noise settings</legend><div class="sim-controls">
        <label>0 recorded as 1 (%)<input data-sim-e01 type="number" min="0" max="100" step="any" value="5"></label>
        <label>1 recorded as 0 (%)<input data-sim-e10 type="number" min="0" max="100" step="any" value="5"></label>
        <label class="sim-check"><input data-sim-gate-noise type="checkbox" checked>Gate noise</label>
        <label class="sim-check"><input data-sim-thermal type="checkbox">Thermal relaxation</label></div>
        <p class="sim-note" data-sim-aer-values>These values are fixed. Gate noise: after each gate, the qubits it touches are replaced by a completely random state with probability 2% (one-qubit gates), 10% (two-qubit gates) or 15% (three-qubit gates). Thermal relaxation: after each one-qubit gate only, with T1 = 80 µs, T2 = 60 µs and a gate time of 40 ns, so about 0.05% relaxation per gate.</p></fieldset>
        <div class="sim-actions"><button class="sim-primary" data-sim-run>Run comparison</button>
        <span role="status" data-sim-status>No samples yet.</span></div></form><div data-sim-results></div>
        <details class="sim-details" data-density-details hidden><summary>Inspect gate noise before readout</summary>
        <p>Use the selected local model to compare the logical state at a checkpoint. No measurement or shot sampling is applied.</p>
        <div class="sim-controls"><label>Selected model<select data-density-model></select></label>
        <label>After gate<input data-density-step type="number" min="0" step="1"></label>
        <label>Inspect wire<select data-density-q></select></label></div><div data-density-report></div></details></section>
      <section class="sim-section"><div class="sim-heading"><span>02</span><div><h3>Compare error mitigation</h3>
        <p>Score the selected wire as +1 for zero and -1 for one: its mean is Z. Compare the raw mean, zero-noise extrapolation (ZNE), and probabilistic error cancellation using a quasiprobability decomposition (QPD / PEC).</p>
        <p>This browser experiment uses the same snapshot with known, independent, symmetric readout flips only. It does not mitigate Aer or fake-device data.</p></div></div>
        <form data-sim-mit-config novalidate><div class="sim-controls"><label>Observable<select data-sim-wire></select></label>
        <label>Known flip rate (%)<input data-sim-mit-flip type="number" min="0" max="49.999999" step="any" value="5"></label>
        <label>Shots per ZNE scale<input data-sim-scale-shots type="number" min="1" max="2730" step="1" value="1000"></label></div>
        <p class="sim-note">Equal budget per method: raw and PEC each use one batch; ZNE splits the same total across scales 1, 3 and 5 by composing readout flips. Nothing is folded into the circuit.</p>
        <div class="sim-actions"><button class="sim-primary" data-sim-mitigate>Run mitigation comparison</button>
        <span role="status" data-sim-mit-status>No estimates yet.</span></div></form><div data-sim-mit-results></div></section>
      <details class="sim-resources sim-details"><summary>Sources and scope</summary>
        <p><a href="https://qiskit.github.io/qiskit-aer/stubs/qiskit_aer.AerSimulator.html" target="_blank" rel="noopener noreferrer">AerSimulator documentation</a>: configurable noise and backend-derived simulation, not hardware execution.</p>
        <p><a href="https://arxiv.org/abs/1612.02058" target="_blank" rel="noopener noreferrer">Temme, Bravyi and Gambetta: Error mitigation for short-depth quantum circuits</a>: the two mitigation principles. This activity applies them to a known readout channel only.</p></details>`;
    const $ = s => panel.querySelector(s);
    if(source.hideMitigation)$("[data-sim-mit-config]").closest(".sim-section").hidden=true;
    const register = wires.map(q=>"q"+q).join(" ");
    $("h2").textContent = source.title || "Untitled circuit";
    $("[data-sim-summary]").textContent = plural(n,"wire")+" / "+plural(ops.length,"gate")+" / displayed bits: "+register+" (left to right). This copy is independent of the editor.";
    $("[data-sim-gates]").textContent = ops.map((op,i)=>(i+1)+". "+op.g.toUpperCase()+
      (Number.isFinite(op.a) ? "("+op.a+" rad)" : "")+" "+op.q.map(q=>"q"+q).join(", ")).join("  |  ") || "No gates; every wire starts in zero.";
    const engine = {}, reasons = {ideal:"Browser / no noise",custom:"Browser / independent bit flips",
      aer:server ? "Server / configurable noise" : online ? "Server requires at least one gate" : "Requires the local server",
      fake:!server ? (online ? "Server requires at least one gate" : "Requires the local server") : backends.length ? "Server / device noise profile" : "No device profiles available"};
    for (const key of Object.keys(names)) {
      const label = el("label",undefined,"sim-choice"), box = el("input"), copy = el("span");
      box.type = "checkbox"; box.dataset.simEngine = key; box.checked = key==="ideal" || key==="custom";
      box.disabled = (key==="aer" && !server) || (key==="fake" && (!server || !backends.length));
      copy.append(el("strong",names[key]),el("small",reasons[key])); label.append(box,copy); $(".sim-choices").append(label); engine[key]=box;
    }
    const backend = $("[data-sim-backend]"), wire = $("[data-sim-wire]");
    for (const b of backends) backend.append(option(b,b));
    for (const q of wires) wire.append(option("Z on q"+q,q));
    const form = $("[data-sim-config]"), mitForm = $("[data-sim-mit-config]"), samples = $("[data-sim-results]"), mitigated = $("[data-sim-mit-results]");
    const status = $("[data-sim-status]"), mitStatus = $("[data-sim-mit-status]");
    const detail=$("[data-density-details]"), densityModel=$("[data-density-model]"), densityStep=$("[data-density-step]"),
      densityQ=$("[data-density-q]"), densityRoot=$("[data-density-report]");
    densityStep.max=ops.length;densityStep.value=ops.length;
    for(let q=0;q<n;q++)densityQ.append(option("q"+q,q));
    function density(){
      NoisyState.clear(densityRoot);
      if(detail.hidden||!detail.open)return;
      const step=densityStep.valueAsNumber;
      if(!densityStep.value||!Number.isInteger(step)||step<0||step>ops.length){densityRoot.textContent="Choose a valid checkpoint.";return;}
      if(!step){densityRoot.textContent="No gates or measurements yet. Both preparations are all-zero with probability 1 and purity 1.";return;}
      if(n>4){densityRoot.textContent="The local density comparison supports up to four logical qubits. Shot comparison is still available above.";return;}
      const prefix=ops.slice(0,step), selected=densityModel.value;
      NoisyState.render(densityRoot,{model:selected,n,ops:prefix,backend:backend.value,step,inspected:+densityQ.value,
        idealP:model().exact(n,prefix,Array.from({length:n},(_,q)=>q)),e01:0,e10:0,
        enable_gate_noise:$("[data-sim-gate-noise]").checked,enable_thermal_relaxation:$("[data-sim-thermal]").checked});
    }
    detail.ontoggle=density;detail.onchange=density;
    let current = null, cachedExact;
    const cancel = () => { current?.abort(); current = null; };
    const session = {panel,cancel(){cancel();NoisyState.clear(densityRoot);}}; active.set(root,session);
    function sync() {
      $("[data-sim-custom-settings]").hidden = !engine.custom.checked;
      $("[data-sim-aer-settings]").hidden = !engine.aer.checked;
      $("[data-sim-fake-settings]").hidden = !engine.fake.checked;
      const enabled=["aer","fake"].filter(k=>engine[k].checked&&!engine[k].disabled), old=densityModel.value;
      densityModel.replaceChildren(...enabled.map(k=>option(names[k],k)));if(enabled.includes(old))densityModel.value=old;
      detail.hidden=!enabled.length;if(detail.hidden)detail.open=false;
      if(detail.open)density();
      $("[data-sim-run]").disabled = !Object.values(engine).some(box=>box.checked && !box.disabled);
    }
    function dirtySamples() {
      cancel(); samples.replaceChildren(); sync();
      status.textContent = $("[data-sim-run]").disabled ? "Select at least one simulator." : "Settings changed. Run a new comparison.";
    }
    function dirtyMitigation() {
      mitigated.replaceChildren(); mitStatus.textContent = "Settings changed. Run mitigation again.";
    }
    for (const event of ["input","change"]) {
      form.addEventListener(event,dirtySamples); mitForm.addEventListener(event,dirtyMitigation);
    }
    sync();
    form.onsubmit = async event => {
      event.preventDefault(); cancel(); samples.replaceChildren();
      const controller = new AbortController(); current = controller;
      const live = () => current===controller && active.get(root)===session && panel.parentNode===root;
      try {
        const shots = number($("[data-sim-shots]"),"shots",1,8192,true);
        const keys = Object.keys(engine).filter(k=>engine[k].checked && !engine[k].disabled);
        if (!keys.length) throw Error("Select at least one simulator.");
        const e = keys.includes("custom") ? number($("[data-sim-flip]"),"custom flip rate",0,100)/100 : 0;
        const aer = keys.includes("aer") ? {
          e01:number($("[data-sim-e01]"),"0 to 1 error",0,100)/100, e10:number($("[data-sim-e10]"),"1 to 0 error",0,100)/100,
          enable_gate_noise:$("[data-sim-gate-noise]").checked,enable_thermal_relaxation:$("[data-sim-thermal]").checked
        } : {};
        const device = backend.value;
        if (keys.includes("fake") && !backends.includes(device)) throw Error("Choose an available device.");
        const settings = {ideal:"No noise; finite shots.",custom:"Symmetric flip probability "+pct(e)+".",
          fake:"Simulated device; no hardware job.",aer:keys.includes("aer") ? "0 to 1: "+pct(aer.e01)+"; 1 to 0: "+pct(aer.e10)+
          "; gate noise "+(aer.enable_gate_noise?"on":"off")+"; thermal relaxation "+(aer.enable_thermal_relaxation?"on (T1 = 80 µs, T2 = 60 µs, 40 ns gates).":"off.") : ""};
        cachedExact ??= model().exact(n,ops,wires);
        const run = {shots, page:0, width:wires.length, exact:cachedExact, engines:keys.map(key=>({key,state:"pending",
          name:key==="fake" ? names.fake+" / "+device : names[key], origin:key==="ideal" || key==="custom" ? "Browser" : "Aer server",settings:settings[key]}))};
        status.textContent = "Sampling "+plural(shots,"shot")+" per selected simulator.";
        for (const r of run.engines) {
          if (!live()) return;
          try {
            if (r.key==="ideal" || r.key==="custom") r.counts = checkedCounts(model().sample(r.key==="ideal" ? run.exact : model().readout(run.exact,e), shots),run.exact.length,shots);
            else {
              drawDistributions(samples,run);
              r.counts = await remote({n,ops,shots,model:r.key,...(r.key==="aer"?aer:{backend:device})},controller.signal,wires);
            }
            r.state = "done";
          } catch (err) { r.state = "error"; r.error = err.message || "Simulator unavailable."; }
        }
        if (!live()) return;
        drawDistributions(samples,run);
        const done = run.engines.filter(r=>r.state==="done").length;
        status.textContent = done+" of "+plural(keys.length,"simulator")+" completed at "+plural(shots,"shot")+" each."+(done<keys.length?" Failed runs have no sample values.":"");
      } catch (err) { if (live()) status.textContent = err.message || "Simulation unavailable."; }
      finally { if (current===controller) current = null; }
    };
    mitForm.onsubmit = event => {
      event.preventDefault(); mitigated.replaceChildren();
      try {
        const rate = number($("[data-sim-mit-flip]"),"known flip rate",0,50);
        if (rate>=50) throw Error("The inverse channel requires a flip rate below 50%.");
        const batch = number($("[data-sim-scale-shots]"),"shots per scale",1,2730,true);
        const result = model().mitigate(n,ops,wires,{wire:Number(wire.value),e:rate/100,shots:batch,
          rawShots:3*batch,zneShots:batch,pecShots:3*batch});
        drawMitigation(mitigated,result);
        mitStatus.textContent = "Browser readout model: "+(3*batch)+" shots per method.";
      } catch (err) { mitStatus.textContent = err.message || "Mitigation unavailable."; }
    };
    return () => { if (active.get(root)===session) close(root); };
  }
  return {open,close};
})();
if (typeof module!=="undefined" && module.exports) module.exports=SimulatorPanel;
