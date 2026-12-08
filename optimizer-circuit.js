"use strict";

const OptimizerCircuit = (() => {
  const mounted = new WeakMap();
  const titles = {
    vqe: "State preparation (before measurement)", qaoa: "State preparation: cost and mixer layers",
    classifier: "Variational classifier circuit", kernel: "Fixed kernel overlap circuit"
  };
  const noValue = "\u2013";
  // Floating-point leftovers of an exact zero read as 0, as in the readout.
  const format = x => Number.isFinite(x) ? String(Math.abs(x) < 1e-12 ? 0 : Number(x.toPrecision(6))) : noValue;
  const difference = x => { const text = format(x); return x > 0 && text !== "0" ? "+" + text : text; };
  const id = i => "G" + String(i + 1).padStart(2, "0");
  const stageLabel = a => a.section || (a.layer === 0 ? "Initialization" : "Layer " + a.layer);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function region(node, name) {
    node.tabIndex = 0;
    node.setAttribute("role", "region");
    node.setAttribute("aria-label", name);
    return node;
  }
  function operands({g, q}) {
    const wires = q.map(i => "q" + i);
    if (q.length === 1 || g === "swap") return wires.join(", ");
    return "Control " + wires.slice(0, -1).join(", ") + " / target " + wires.at(-1);
  }
  // A gate number only identifies the same operation across matching topologies.
  function shape(circuit, key) {
    return JSON.stringify([key, circuit.n, circuit.ops.map((op, i) => {
      const a = circuit.annotations[i];
      return [op.g, op.q, a.layer, a.block, a.section, a.expression, a.parameter, a.factor];
    })]);
  }
  function gateButton(gate) {
    const {op, a, code} = gate, q = op.q, lo = Math.min(...q), hi = Math.max(...q);
    const button = el("button", "oc-gate");
    button.type = "button";
    button.dataset.ocGate = code;
    button.style.gridRow = (lo + 1) + " / span " + (hi - lo + 1);
    button.setAttribute("aria-label", [code, op.g.toUpperCase(), operands(op), stageLabel(a), a.block,
      Number.isFinite(op.a) ? [a.expression, format(op.a) + " rad"].filter(Boolean).join(" = ") : ""].filter(Boolean).join(", "));
    if (hi > lo) button.classList.add("oc-linked");
    for (const [k, wire] of q.entries()) {
      const target = k === q.length - 1, swap = op.g === "swap";
      const mark = el("span", "oc-mark");
      mark.style.gridRow = String(wire - lo + 1);
      mark.setAttribute("aria-hidden", "true");
      if (target) mark.append(el("span", "oc-number", code));
      if (swap || !target || op.g === "cx" || op.g === "ccx") {
        const symbol = el("span", swap ? "oc-cross" : target ? "oc-plus" : "oc-dot", swap ? "\u00d7" : undefined);
        symbol.dataset.ocPort = swap ? "swap" : target ? "target" : "control";
        symbol.dataset.q = wire;
        mark.append(symbol);
      } else {
        const box = el("span", "oc-box"), name = op.g === "cp" ? "P" : op.g === "cz" ? "Z" : op.g.toUpperCase();
        box.dataset.ocPort = "target"; box.dataset.q = wire;
        box.append(el("strong", "", name));
        if (Number.isFinite(op.a)) {
          const angle = el("span", "oc-angle", format(op.a));
          angle.dataset.ocAngle = op.a;
          box.append(angle);
        }
        mark.append(box);
      }
      if (target && a.expression) mark.append(el("span", "oc-expression", a.expression));
      button.append(mark);
    }
    return button;
  }

  function ledgerFor(gates, inspect) {
    const ledger = el("details", "oc-ledger");
    ledger.dataset.ocLedger = "";
    ledger.open = gates.length <= 8;
    ledger.append(el("summary", "", "Gate ledger (" + gates.length + ")"));
    const scroll = region(el("div", "oc-table-scroll"), "Scrollable gate ledger");
    const table = el("table"), head = el("thead"), hr = el("tr"), body = el("tbody");
    table.append(el("caption", "", "Angles in radians. Change = current minus previous; a dash means not applicable or unavailable."));
    for (const label of ["Gate", "Layer / block", "Wires", "Formula", "Previous", "Current", "Delta (\u0394)"]) {
      const th = el("th", "", label); th.scope = "col"; hr.append(th);
    }
    head.append(hr);
    for (const [i, {op, a, code, before, delta}] of gates.entries()) {
      const row = el("tr"), th = el("th"), button = el("button", "oc-link", code + " " + op.g.toUpperCase());
      row.dataset.ocRow = code; th.scope = "row"; button.type = "button";
      button.setAttribute("aria-label", "Inspect " + button.textContent + " on the circuit");
      button.onclick = () => inspect(i);
      th.append(button); row.append(th, el("td", "", (a.section || a.layer) + " / " + a.block),
        el("td", "", operands(op)), el("td", "oc-formula", a.expression || noValue));
      for (const [field, value] of [["previous", before], ["current", op.a], ["delta", delta]]) {
        const cell = el("td", "oc-value", field === "delta" ? difference(value) : format(value));
        cell.dataset.ocField = field;
        if (Number.isFinite(value)) { cell.dataset.value = value; cell.title = String(value) + " rad"; }
        row.append(cell);
      }
      body.append(row);
    }
    table.append(head, body); scroll.append(table); ledger.append(scroll);
    return ledger;
  }

  function readoutGroup(n, readout) {
    const group = el("div", "oc-group oc-readout"), cap = el("div", "oc-cap");
    cap.append(el("span", "oc-kicker", "Final step"), el("strong", "", "Z measurement"));
    const tracks = el("div", "oc-tracks"), step = el("div", "oc-step");
    for (let q = 0; q < n; q++) {
      const row = el("div", "oc-readout-row"); row.style.gridRow = String(q + 1);
      if (readout.includes(q)) {
        row.dataset.ocMeasure = q;
        row.setAttribute("aria-label", "Measure q" + q + " in Z; store the outcome in classical bit c[" + q + "]");
        row.append(el("span", "oc-quantum-lead"));
        const meter = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        meter.setAttribute("viewBox", "0 0 44 34"); meter.setAttribute("aria-hidden", "true");
        for (const [tag, attrs] of [["rect", {x:1,y:1,width:42,height:32,rx:4}],
          ["path", {d:"M 8 25 A 14 14 0 0 1 36 25 M 22 25 L 32 9"}],
          ["circle", {cx:22,cy:25,r:1.6}]]) {
          const node = document.createElementNS(meter.namespaceURI, tag);
          for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
          meter.append(node);
        }
        const output = el("span", "oc-classical-bit", "c[" + q + "]");
        output.append(el("small", "", "0 or 1"));
        row.append(meter, el("span", "oc-classical-lead"), output);
      } else {
        row.classList.add("oc-not-read"); row.append(el("span", "", "Not measured"));
      }
      step.append(row);
    }
    tracks.append(step); group.append(cap, tracks); return group;
  }

  function render(root, {circuit, previous = null, spec, iteration = 0, key = spec?.key, title: customTitle, kicker, readout}) {
    if (readout !== undefined && (!Array.isArray(readout) || new Set(readout).size !== readout.length ||
      readout.some(q => !Number.isInteger(q) || q < 0 || q >= circuit.n))) throw Error("Invalid measurement wires.");
    const signature = shape(circuit, key), comparable = previous && shape(previous, key) === signature;
    const old = mounted.get(root), resume = old?.signature === signature ? old : null;
    const gates = circuit.ops.map((op, i) => {
      const before = comparable ? previous.ops[i].a : undefined;
      return {op, a:circuit.annotations[i], code:id(i), before,
        delta:Number.isFinite(op.a) && Number.isFinite(before) ? op.a - before : undefined};
    });
    const view = el("section", "oc-view");
    view.dataset.optimizerCircuit = key; view.dataset.iteration = iteration;
    const header = el("header", "oc-head"), title = customTitle || titles[key] || spec?.title || "Optimizer circuit";
    view.setAttribute("aria-label", title);
    header.append(el("span", "oc-kicker", kicker || "01 / Quantum program · " + (key || "optimizer")), el("h3", "", title),
      el("span", "oc-meta", "Iteration " + iteration + "  \u00b7  " + circuit.n + (circuit.n === 1 ? " wire" : " wires") +
        "  \u00b7  " + gates.length + (gates.length === 1 ? " gate" : " gates") +
        (readout ? "  |  " + readout.length + " measurements" : "")));
    view.append(header);
    if (key === "kernel") view.append(el("p", "oc-note",
      "The overlap circuit stays fixed. Training changes the classical alpha coefficients, not these gate angles."));

    const tools = el("div", "oc-tools");
    const hint = el("span", "", "Read left to right. Independent gates in the same block share a column. Select a gate or use the arrow keys. Angles are in radians.");
    if (gates.some(({op}) => op.g === "cx" || op.g === "ccx"))
      hint.append(el("span", "oc-key", "\u25cf control   \u2295 target"));
    tools.append(hint);
    const viewport = region(el("div", "oc-viewport"), "Quantum circuit diagram; scroll horizontally to follow the wires");
    viewport.dataset.ocViewport = "";
    const sheet = el("div", "oc-sheet"), register = el("div", "oc-register");
    sheet.style.setProperty("--oc-n", circuit.n);
    register.append(el("div", "oc-cap oc-input", "Input"));
    for (let q = 0; q < circuit.n; q++) {
      const label = el("div", "oc-wire-label", "q" + q);
      label.dataset.ocWire = q; label.append(el("span", "", "|0\u27e9")); register.append(label);
    }
    sheet.append(register); viewport.append(sheet);
    const buttons = [], layers = new Map();
    let group, tracks, last, nextColumn;
    for (const [i, gate] of gates.entries()) {
      const {a} = gate;
      if (!last || a.layer !== last.layer || a.block !== last.block || a.section !== last.section) {
        group = el("div", "oc-group");
        group.dataset.ocLayer = a.layer; group.dataset.ocBlock = a.block;
        if (/mix/i.test(a.block)) group.classList.add("oc-mixer");
        const caption = el("div", "oc-cap");
        const label = el("div", "oc-caption");
        label.append(el("span", "", stageLabel(a)), el("strong", "", a.block));
        caption.append(label);
        tracks = el("div", "oc-tracks");
        tracks.classList.add("oc-parallel-tracks");
        nextColumn = Array(circuit.n).fill(0);
        group.append(caption, tracks); sheet.append(group);
        if ((a.layer > 0 || !a.section) && !layers.has(a.layer)) layers.set(a.layer, {group, i});
      }
      const step = el("div", "oc-step"), button = gateButton(gate);
      // Reserve the drawn connector span as well as operands, so unrelated gates never overlap a control wire.
      const lo = Math.min(...gate.op.q), hi = Math.max(...gate.op.q);
      const column = Math.max(...nextColumn.slice(lo, hi + 1));
      for (let q = lo; q <= hi; q++) nextColumn[q] = column + 1;
      step.style.gridColumn = String(column + 1); step.style.gridRow = "1";
      step.dataset.ocColumn = column;
      button.onclick = () => select(i);
      buttons.push(button); step.append(button); tracks.append(step); last = a;
    }
    if (readout?.length) sheet.append(readoutGroup(circuit.n, readout));
    const jump = el("select");
    if (layers.size > 1) {
      const label = el("label", "oc-jump", "Jump to layer");
      jump.dataset.ocJump = "";
      for (const layer of layers.keys()) {
        const option = el("option", "", layer === 0 ? "Initialization" : "Layer " + layer);
        option.value = layer; jump.append(option);
      }
      jump.onchange = () => {
        const {group, i} = layers.get(Number(jump.value));
        select(i); reveal(group, true);
      };
      label.append(jump); tools.append(label);
    }
    const inspector = el("div", "oc-inspector");
    inspector.dataset.ocInspector = ""; inspector.setAttribute("role", "status"); inspector.setAttribute("aria-atomic", "true");
    const ledger = ledgerFor(gates, i => {
      select(i); reveal(buttons[i], false); buttons[i].focus();
    });
    const rows = ledger.querySelectorAll("tbody tr");
    const state = {signature, viewport, ledger, selected:-1};
    function reveal(node, alignStart) {
      const box = node.getBoundingClientRect(), left = register.getBoundingClientRect().right;
      const right = viewport.getBoundingClientRect().left + viewport.clientWidth;
      if (alignStart || box.left < left) viewport.scrollLeft += box.left - left;
      else if (box.right > right) viewport.scrollLeft += box.right - right;
    }
    function select(i) {
      if (i < 0 || i >= gates.length) return;
      if (state.selected >= 0) {
        buttons[state.selected].tabIndex = -1;
        buttons[state.selected].setAttribute("aria-pressed", "false");
        rows[state.selected].removeAttribute("aria-current");
      }
      const {code, op, a, before, delta} = gates[i];
      state.selected = i; buttons[i].tabIndex = 0;
      buttons[i].setAttribute("aria-pressed", "true"); rows[i].setAttribute("aria-current", "true");
      jump.value = a.layer;
      inspector.dataset.ocInspector = code;
      const content = [el("strong", "oc-inspected", code + " / " + op.g.toUpperCase()),
        el("span", "oc-location", stageLabel(a) + " \u00b7 " + a.block + " \u00b7 " + operands(op))];
      if (a.detail) content.push(el("p", "", a.detail));
      if (Number.isFinite(op.a)) {
        const formula = a.expression ? a.expression + " = " : "";
        const compare = Number.isFinite(before) ? "   |   Previous " + format(before) + "   |   \u0394 " + difference(delta) : "";
        content.push(el("p", "oc-calculation", formula + format(op.a) + " rad" + compare));
      }
      inspector.replaceChildren(...content);
    }
    for (const [i, button] of buttons.entries()) {
      button.tabIndex = -1;
      button.setAttribute("aria-pressed", "false");
      button.onfocus = () => reveal(button, false);
      button.onkeydown = e => {
        const next = {ArrowLeft:i-1, ArrowRight:i+1, Home:0, End:gates.length-1}[e.key];
        if (next === undefined) return;
        e.preventDefault();
        const j = Math.max(0, Math.min(next, gates.length-1));
        select(j); buttons[j].focus({preventScroll:true});
      };
    }
    const left = resume?.viewport.scrollLeft || 0;
    const refocusGate = resume?.viewport.contains(document.activeElement) && document.activeElement.hasAttribute("data-oc-gate");
    if (resume) ledger.open = resume.ledger.open;
    if (gates.length) select(resume?.selected ?? 0);
    else inspector.textContent = "No gates. Each wire remains in its input state.";
    view.append(tools, viewport);
    if (readout?.length) view.append(el("p", "oc-note oc-readout-legend", "Meters measure in Z. Double lines carry classical bits, not qubits. Each c[q] stores that wire's 0 or 1 for one shot. Every new shot starts again from the input state."));
    view.append(inspector, ledger);
    root.replaceChildren(view); mounted.set(root, state); viewport.scrollLeft = left;
    if (refocusGate) buttons[state.selected].focus({preventScroll:true});
  }
  return {render};
})();
if (typeof module !== "undefined" && module.exports) module.exports = OptimizerCircuit;
