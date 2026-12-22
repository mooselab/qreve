"use strict";

// Independent of QuboIsingLesson so either lesson can mount the other without a Node import cycle.
const QuboClassicalDemo = (() => {
  function nodeCount(n) {
    if (!Number.isInteger(n) || n < 3 || n > 8) throw Error("Choose 3 to 8 nodes.");
    return n;
  }
  function makeGraph(n = 6) {
    nodeCount(n);
    const pairs = new Set();
    const add = (i, j) => pairs.add([Math.min(i, j), Math.max(i, j)].join(","));
    for (let i = 0; i < n; i++) add(i, (i + 1) % n);
    if (n > 3) add(0, 2);
    if (n > 4) add(1, n - 1);
    const edges = [...pairs].map(pair => {
      const [i, j] = pair.split(",").map(Number);
      return Object.freeze([i, j, 1 + (3 * i + 5 * j) % 4]);
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return Object.freeze({n, labels:Object.freeze(Array.from({length:n}, (_, i) => "D" + i)), edges:Object.freeze(edges)});
  }
  function validateGraph(graph) {
    if (!graph || typeof graph !== "object") throw Error("Provide a weighted graph.");
    nodeCount(graph.n);
    if (!Array.isArray(graph.edges)) throw Error("Provide a list of weighted edges.");
    const seen = new Set();
    let total = 0;
    for (const edge of graph.edges) {
      if (!Array.isArray(edge) || edge.length !== 3) throw Error("Each edge must be [i, j, weight].");
      const [i, j, weight] = edge;
      if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || i >= j || j >= graph.n) throw Error("List each edge once with 0 <= i < j < n.");
      if (seen.has(i + "," + j)) throw Error("Duplicate edge.");
      if (!Number.isSafeInteger(weight) || weight <= 0) throw Error("Use positive integer edge weights.");
      seen.add(i + "," + j); total += weight;
    }
    if (!Number.isSafeInteger(4 * total)) throw Error("Edge weights are too large for exact arithmetic.");
  }
  function models(graph) {
    validateGraph(graph);
    const linear = Array(graph.n).fill(0);
    for (const [i, j, weight] of graph.edges) { linear[i] -= weight; linear[j] -= weight; }
    return {
      qubo:{constant:0, linear, pairs:graph.edges.map(([i, j, w]) => [i, j, 2 * w])},
      ising:{offset:-graph.edges.reduce((sum, edge) => sum + edge[2], 0) / 2 || 0,
        fields:Array(graph.n).fill(0), couplings:graph.edges.map(([i, j, w]) => [i, j, w / 2])}
    };
  }
  function bitsAt(index, n) {
    nodeCount(n);
    if (!Number.isInteger(index) || index < 0 || index >= 2 ** n) throw Error("Assignment index is out of range.");
    // Written order is x0, x1, ...; the rightmost bit changes fastest.
    return Array.from(index.toString(2).padStart(n, "0"), Number);
  }
  function evaluate(graph, bits) {
    const {qubo, ising} = models(graph);
    if (!Array.isArray(bits) || bits.length !== graph.n || Array.from(bits).some(x => x !== 0 && x !== 1)) throw Error("Provide one 0 or 1 per node.");
    const spins = bits.map(x => 1 - 2 * x);
    const edges = graph.edges.map(([i, j, weight]) => Object.freeze({i, j, weight, xi:bits[i], xj:bits[j], separated:bits[i] !== bits[j], contribution:weight * (bits[i] + bits[j] - 2 * bits[i] * bits[j])}));
    const cut = edges.reduce((sum, edge) => sum + edge.contribution, 0);
    const quboEnergy = qubo.linear.reduce((sum, a, i) => sum + a * bits[i], qubo.constant) + qubo.pairs.reduce((sum, [i, j, b]) => sum + b * bits[i] * bits[j], 0);
    const isingEnergy = ising.couplings.reduce((sum, [i, j, coupling]) => sum + coupling * spins[i] * spins[j], ising.offset);
    return Object.freeze({bitstring:bits.join(""), bits:Object.freeze([...bits]), spins:Object.freeze(spins), edges:Object.freeze(edges), cut, energy:-cut || 0, qubo:quboEnergy || 0, ising:isingEnergy || 0});
  }
  function createEnumerator(n = 6) {
    const graph = makeGraph(n), total = 2 ** n;
    let checked = 0, current = null, bestCut = null, winners = [], history = [];
    const snapshot = () => ({graph, total, checked, complete:checked === total, current, bestCut, winners:[...winners], history:[...history]});
    function advance(count = 1) {
      if (!Number.isInteger(count) || count < 0 || count > total) throw Error("Batch size must be an integer from 0 to " + total + ".");
      const end = Math.min(total, checked + count);
      while (checked < end) {
        current = evaluate(graph, bitsAt(checked, n));
        checked++;
        if (bestCut === null || current.cut > bestCut) { bestCut = current.cut; winners = [current]; }
        else if (current.cut === bestCut) winners.push(current);
        history.push(Object.freeze({checked, bitstring:current.bitstring, cut:current.cut, bestCut}));
      }
      return snapshot();
    }
    function reset() { checked = 0; current = bestCut = null; winners = []; history = []; return snapshot(); }
    return {snapshot, advance, reset};
  }

  const mounts = new WeakMap();
  function render(host) {
    if (!host || typeof host.replaceChildren !== "function") throw Error("Provide a DOM host for the classical demo.");
    if (typeof QuantumMath === "undefined" || typeof QuantumMath.tex !== "function") throw Error("Load math-view.js before mounting QuboClassicalDemo.");
    if (mounts.has(host)) mounts.get(host).destroy();
    const doc = host.ownerDocument;
    const el = (tag, text, cls) => {
      const out = doc.createElement(tag);
      if (text != null) out.append(...(Array.isArray(text) ? text : [text]));
      if (cls) out.className = cls;
      return out;
    };
    const svg = (tag, attrs, text) => {
      const out = doc.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attrs)) out.setAttribute(key, value);
      if (text != null) out.textContent = text;
      return out;
    };
    const inline = (source, label) => QuantumMath.tex(source, label);
    const math = (source, label, key) => {
      const wrap = el("div", null, "qc-math-scroll");
      wrap.tabIndex = 0; wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", label + "; scroll horizontally if needed");
      if (key) wrap.dataset.qcFormula = key;
      wrap.append(QuantumMath.tex(source, label, true)); return wrap;
    };
    const button = (label, action) => {
      const out = el("button", label); out.type = "button"; out.dataset.qcAction = action; return out;
    };
    let solver = createEnumerator(), state = solver.snapshot(), inspected = null, destroyed = false;
    const root = el("section", null, "qc-demo"); root.dataset.quboClassicalDemo = "";
    root.append(el("p", "Classical computing / Exact search", "eyebrow"), el("h2", "More devices. Try every assignment."),
      el("p", "Imagine nearby devices sharing two radio channels. Choose a channel for each device to separate as many important interfering pairs as possible. An edge marks a pair that interferes on the same channel; its fixed weight is the importance of separating that pair. This is a toy scheduling model, not a physical radio simulator."),
      el("p", [inline("x_i\\in\\{0,1\\}", "x sub i is zero or one"), " is your decision for device ", inline("D_i", "D sub i"), ": 0 means channel A, 1 means channel B. ", inline("w_{ij}", "w sub i j"), " is a fixed input, not a decision. Maximize separated weight ", inline("C", "C"), "; equivalently minimize the score ", inline("E=-C", "E equals negative C"), ". Energy here is a score, not physical energy."]));
    const controls = el("div", null, "qc-controls"), sizeLabel = el("label", "Number of devices"), size = el("select");
    size.dataset.qcSize = ""; size.setAttribute("aria-label", "Number of devices");
    for (let n = 3; n <= 8; n++) { const option = el("option", n + " nodes / " + 2 ** n + " assignments"); option.value = n; size.append(option); }
    size.value = "6"; sizeLabel.append(size);
    const reset = button("Reset", "reset"), next = button("Next assignment", "next"), run = button("Run to completion", "run");
    controls.append(sizeLabel, reset, next, run); root.append(controls);
    const budget = el("p", null, "qc-caption"); budget.dataset.qcBudget = "";
    root.append(budget, el("p", "A classical loop tries 000...0, then 000...1, and so on. For each string: inspect every edge, add its reward, and keep the best score seen. Run performs the same loop for all remaining strings; it does not load a precomputed answer.", "qc-caption"));
    const status = el("p", null, "qc-status"); status.dataset.qcStatus = ""; status.setAttribute("role", "status"); status.setAttribute("aria-atomic", "true");
    const progress = el("progress"); progress.setAttribute("aria-label", "Assignments checked"); root.append(status, progress);

    const work = el("div", null, "qc-work"), graphPanel = el("figure", null, "qc-graph"), graph = svg("svg", {viewBox:"0 0 410 330", role:"img", "data-qc-graph":""});
    const chosen = el("figcaption"); chosen.dataset.qcChosen = "";
    const grouping = el("p", null, "qc-caption"); grouping.dataset.qcGroups = "";
    graphPanel.append(chosen, graph, grouping, el("p", "Blue solid edges are cut; gray dashed edges are uncut. Each edge label is its fixed weight. Nodes show device / channel (bit).", "qc-caption"));
    const arithmetic = el("div", null, "qc-arithmetic");
    arithmetic.append(el("h3", "Substitute the current bits, edge by edge"), el("p", "Different bits earn the edge weight; equal bits earn zero. Each pair is counted once.", "qc-caption"));
    const edgeWork = el("div"); edgeWork.dataset.qcEdgeWork = "";
    const totals = el("div"); totals.dataset.qcTotals = ""; arithmetic.append(edgeWork, totals); work.append(graphPanel, arithmetic); root.append(work);

    const formulas = el("details", null, "qc-formulas"); formulas.dataset.qcModels = "";
    formulas.append(el("summary", "Same fixed problem, written as QUBO and Ising"),
      math("E_Q(x)=-C(x)=-\\sum_{(i,j)\\in\\mathrm{edges}}w_{ij}(x_i+x_j-2x_ix_j)", "QUBO is the negative separated weight", "qubo"),
      el("p", ["QUBO coefficients: each linear coefficient is minus the sum of weights touching that node; each pair coefficient is twice its edge weight. Relabel, do not optimize again: ", inline("z_i=1-2x_i", "z sub i equals one minus two x sub i"), "."]),
      math("E_I(z)=-\\frac12\\sum_{(i,j)\\in\\mathrm{edges}}w_{ij}+\\frac12\\sum_{(i,j)\\in\\mathrm{edges}}w_{ij}z_iz_j=E_Q(x)", "Equivalent Ising score with its constant offset retained", "ising"));
    const fixedModels = el("div"); fixedModels.dataset.qcFixedModels = ""; formulas.append(fixedModels); root.append(formulas);

    const results = el("div", null, "qc-search"), curvePanel = el("figure", null, "qc-curve"), best = el("div", null, "qc-best");
    const chart = svg("svg", {viewBox:"0 0 480 210", role:"img", "data-qc-curve":""});
    curvePanel.append(el("figcaption", "Best-so-far cut reward vs assignments checked"), chart,
      el("p", "Only evaluated assignments appear on this curve. A flat line means no improvement yet, not proof of optimality.", "qc-caption"));
    const bestTitle = el("h3"), bestText = el("p"), winners = el("div", null, "qc-winners");
    bestTitle.dataset.qcBestTitle = ""; bestText.dataset.qcBest = ""; winners.dataset.qcWinners = "";
    best.append(bestTitle, bestText, winners); results.append(curvePanel, best); root.append(results);
    root.append(el("p", ["Why stop at 8 nodes? This enumeration checks ", inline("2^n", "two to the power n"), " strings and every edge for each one: ", inline("O(m\\,2^n)", "order m times two to the power n"), " work for ", inline("m", "m"), " edges. One extra node doubles the number of strings; 30 nodes already mean 1,073,741,824 strings. This is a transparent baseline, not the fastest classical method. It uses ordinary bits and arithmetic, not a statevector, shots, or QAOA."], "qc-cost"),
      el("p", "Swapping every A and B leaves the cut unchanged. We deliberately check both complementary strings, rather than use that symmetry to skip work.", "qc-caption"));

    function drawGraph(bits, evaluated) {
      graph.replaceChildren();
      const points = bits.map((_, i) => { const theta = -Math.PI / 2 + 2 * Math.PI * i / bits.length; return [205 + 158 * Math.cos(theta), 161 + 120 * Math.sin(theta)]; });
      const lines = svg("g", {}), labels = svg("g", {}), nodes = svg("g", {});
      state.graph.edges.forEach(([i, j, weight]) => {
        const [x1, y1] = points[i], [x2, y2] = points[j], cut = bits[i] !== bits[j];
        lines.append(svg("line", {x1, y1, x2, y2, "data-qc-edge":i + "-" + j, "data-qc-cut":String(cut)}));
        const chord = j - i > 1 && !(i === 0 && j === bits.length - 1), t = chord ? (i === 0 ? .38 : .62) : .5;
        const x = x1 + t * (x2 - x1), y = y1 + t * (y2 - y1);
        labels.append(svg("rect", {x:x - 18, y:y - 10, width:36, height:20, rx:5}), svg("text", {x, y:y + 4, class:"qc-edge-label"}, "w=" + weight));
      });
      bits.forEach((bit, i) => {
        const [cx, cy] = points[i], group = svg("g", {"data-qc-node":i, "data-qc-side":bit ? "B" : "A"});
        group.append(svg("circle", {cx, cy, r:25}), svg("text", {x:cx, y:cy - 3}, "D" + i), svg("text", {x:cx, y:cy + 13, class:"qc-node-side"}, (bit ? "B" : "A") + " (" + bit + ")")); nodes.append(group);
      });
      graph.append(lines, labels, nodes);
      graph.setAttribute("aria-label", state.graph.n + " devices with fixed weighted edges. " + (evaluated ? "Evaluated " : "Unevaluated preview ") + bits.join("") + ". " + state.graph.edges.map(([i, j, w]) => "D" + i + " to D" + j + ": weight " + w + ", " + (bits[i] !== bits[j] ? "cut" : "uncut")).join("; "));
      grouping.textContent = [0, 1].map(side => "Channel " + (side ? "B" : "A") + ": " + (bits.flatMap((bit, i) => bit === side ? ["D" + i] : []).join(", ") || "none")).join(". ") + ".";
    }
    function drawCurve() {
      const max = state.graph.edges.reduce((sum, edge) => sum + edge[2], 0), x = k => 48 + 408 * k / state.total, y = value => 164 - 120 * value / max;
      chart.replaceChildren(svg("path", {d:"M48 40V164H456", class:"qc-axis"}), svg("text", {x:8, y:20}, "Best cut reward"), svg("text", {x:38, y:48, "text-anchor":"end"}, max), svg("text", {x:38, y:168, "text-anchor":"end"}, "0"), svg("text", {x:48, y:182, "text-anchor":"middle"}, "0"), svg("text", {x:456, y:182, "text-anchor":"middle"}, state.total), svg("text", {x:252, y:204, "text-anchor":"middle"}, "Assignments checked"));
      if (state.history.length) {
        const path = state.history.map((point, i) => i ? "H" + x(point.checked) + "V" + y(point.bestCut) : "M" + x(point.checked) + " " + y(point.bestCut)).join("");
        chart.append(svg("path", {d:path, class:"qc-trace", "data-qc-history":state.history.length}), svg("circle", {cx:x(state.checked), cy:y(state.bestCut), r:4, class:"qc-last"}));
      } else chart.append(svg("text", {x:252, y:103, "text-anchor":"middle", "data-qc-empty-curve":""}, "No assignments checked yet"));
      chart.setAttribute("aria-label", "Best cut reward against assignments checked. " + state.checked + " of " + state.total + " checked; " + (state.bestCut === null ? "no best score yet." : "best so far " + state.bestCut + ".") + " Vertical scale: zero to total edge weight " + max + ", an upper bound, not a promised optimum.");
    }
    function drawModels() {
      const {qubo, ising} = models(state.graph);
      const linear = qubo.linear.map((a, i) => a + "x_{" + i + "}").join("");
      const pairTerms = (terms, variable) => terms.map(([i, j, c]) =>
        (c < 0 ? "-" : "+") + (Math.abs(c) === 1 ? "" : Math.abs(c)) + variable + "_{" + i + "}" + variable + "_{" + j + "}").join("");
      const pairs = pairTerms(qubo.pairs, "x");
      const couplings = pairTerms(ising.couplings, "z");
      fixedModels.replaceChildren(el("p", "For this graph, all weights below are fixed. The Ising fields are zero; retain the constant offset to preserve numerical equality."),
        math("E_Q=" + linear + pairs, "Expanded fixed QUBO polynomial", "fixed-qubo"), math("E_I=" + ising.offset + couplings, "Expanded fixed Ising polynomial", "fixed-ising"));
    }
    function refresh() {
      root.dataset.qcChecked = state.checked; root.dataset.qcComplete = String(state.complete);
      budget.replaceChildren(state.graph.n + " nodes: ", inline("2^{" + state.graph.n + "}=" + state.total, "two to the power " + state.graph.n + " equals " + state.total), " assignments; " + state.graph.edges.length + " edges per assignment; " + state.total * state.graph.edges.length + " edge evaluations for a full scan. Changing the size chooses another fixed weighted ring with extra links and resets the search.");
      progress.max = state.total; progress.value = state.checked;
      next.disabled = run.disabled = state.complete;
      const row = inspected || state.current, bits = row ? row.bits : bitsAt(0, state.graph.n);
      // The experiment snapshot reads this live region, including the inspected winner.
      const progressText = "Weighted graph (" + state.graph.n + " nodes): " + state.checked + " / " + state.total + " assignments checked. ";
      const bestSummary = state.complete ? "Exhaustive search complete. Certified optimum: cut weight " + state.bestCut +
        ", energy " + (-state.bestCut) + "; " + state.winners.length + " winning bitstrings." :
        row ? "Best cut weight so far: " + state.bestCut + " (provisional; untested assignments remain)." :
          "No result yet. Press Next assignment to evaluate the first string.";
      status.textContent = progressText + bestSummary + (row ? (inspected ? " Selected winner " : " Last checked ") +
        row.bitstring + ": cut weight " + row.cut + ", energy " + row.energy + "." : "");
      chosen.replaceChildren(row ? (inspected ? "Inspecting a winning string: " : "Last checked string: ") + row.bitstring + " (" : "Next string: " + bits.join("") + " (preview, not evaluated; ", inline("x_0", "x sub zero"), " first)");
      drawGraph(bits, Boolean(row));
      if (!row) {
        edgeWork.replaceChildren(el("p", "No edge arithmetic yet. The graph previews the first assignment; it has not been scored.", "qc-empty")); totals.replaceChildren();
      } else {
        const table = el("table"), caption = el("caption", "Fixed weights and substituted rewards for " + row.bitstring), head = el("thead"), heading = el("tr"), body = el("tbody");
        for (const label of ["Edge", "Substitution", "Reward"]) { const th = el("th", label); th.scope = "col"; heading.append(th); }
        head.append(heading);
        row.edges.forEach(edge => {
          const {i, j, weight, xi, xj, contribution} = edge, tr = el("tr"), label = el("th", "D" + i + "-D" + j); label.scope = "row";
          tr.dataset.qcEdgeRow = i + "-" + j; tr.dataset.qcContribution = contribution;
          const source = weight + "(" + xi + "+" + xj + "-2\\cdot" + xi + "\\cdot" + xj + ")=" + contribution;
          tr.append(label, el("td", inline(source, "Weight " + weight + " times (" + xi + " plus " + xj + " minus 2 times " + xi + " times " + xj + ") equals " + contribution)), el("td", contribution + (edge.separated ? " / cut" : " / uncut"))); body.append(tr);
        });
        table.append(caption, head, body);
        const scroll = el("div", table, "qc-table-scroll"); scroll.tabIndex = 0; scroll.setAttribute("role", "region"); scroll.setAttribute("aria-label", "Per-edge arithmetic; scroll horizontally if needed"); edgeWork.replaceChildren(scroll);
        totals.replaceChildren(math("C=" + row.edges.map(edge => edge.contribution).join("+") + "=" + row.cut, "Sum of separated weights is " + row.cut, "current-cut"), math("E=-C=" + row.energy + ",\\quad E_Q=" + row.qubo + ",\\quad E_I=" + row.ising, "Negative cut, QUBO and Ising energies all equal " + row.energy, "current-energy"));
      }
      drawCurve();
      bestTitle.textContent = state.complete ? "Certified optimum" : "Best so far, not certified";
      if (state.bestCut === null) bestText.replaceChildren("No best assignment yet. No strings have been evaluated.");
      else bestText.replaceChildren(state.complete ? "Maximum cut " : "Best observed cut ", inline("C=" + state.bestCut, "C equals " + state.bestCut), "; " + (state.complete ? "minimum" : "best observed") + " energy ", inline("E=" + (-state.bestCut || 0), "E equals " + (-state.bestCut || 0)), ". " + (state.complete ? "All " + state.winners.length + " winning bitstrings are below. Select one to inspect its arithmetic." : "Only " + state.checked + " assignments have been checked. Keep going to prove the answer."));
      // Keep winner buttons stable when inspecting one, so keyboard focus is not lost.
      if (state.complete && winners.childElementCount === 0) {
        state.winners.forEach(row => { const pick = button(row.bitstring, "winner"); pick.dataset.qcWinner = row.bitstring; pick.setAttribute("aria-label", "Inspect winning string " + row.bitstring); winners.append(pick); });
      } else if (!state.complete) winners.replaceChildren();
      for (const pick of winners.children) pick.setAttribute("aria-pressed", String(Boolean(inspected && pick.dataset.qcWinner === inspected.bitstring)));
    }
    const onClick = event => {
      if (destroyed) return;
      const target = event.target.closest("[data-qc-action]");
      if (!target || !root.contains(target)) return;
      if (target.dataset.qcAction === "winner") inspected = state.winners.find(row => row.bitstring === target.dataset.qcWinner) || null;
      else {
        inspected = null;
        if (target.dataset.qcAction === "reset") state = solver.reset();
        else if (target.dataset.qcAction === "next") state = solver.advance();
        else if (target.dataset.qcAction === "run") state = solver.advance(state.total - state.checked);
      }
      refresh();
    };
    const onSize = () => { if (destroyed) return; solver = createEnumerator(Number(size.value)); state = solver.snapshot(); inspected = null; drawModels(); refresh(); };
    root.addEventListener("click", onClick); size.addEventListener("change", onSize);
    const controller = {destroy() {
      if (destroyed) return;
      destroyed = true; root.removeEventListener("click", onClick); size.removeEventListener("change", onSize); root.remove();
      if (mounts.get(host) === controller) mounts.delete(host);
    }};
    mounts.set(host, controller); drawModels(); refresh(); host.replaceChildren(root); return controller;
  }
  return {render, makeGraph, models, bitsAt, evaluate, createEnumerator};
})();
if (typeof module !== "undefined" && module.exports) module.exports = QuboClassicalDemo;
