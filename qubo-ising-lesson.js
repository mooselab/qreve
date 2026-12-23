"use strict";

const QuboIsingLesson = (() => {
  // Pairs are [i, j, coefficient], with i < j, each listed exactly once.
  function finite(value, label) {
    if (typeof value !== "number" || !Number.isFinite(value)) throw Error(label + " must be a finite number.");
    return value === 0 ? 0 : value;
  }
  function arithmetic(value) {
    if (!Number.isFinite(value)) throw Error("These coefficients overflow finite arithmetic. Use smaller magnitudes.");
    return value === 0 ? 0 : value;
  }
  function validate(model, offsetKey, vectorKey, pairsKey) {
    if (!model || typeof model !== "object") throw Error("Provide a coefficient model.");
    finite(model[offsetKey], offsetKey);
    const vector = model[vectorKey], pairs = model[pairsKey];
    if (!Array.isArray(vector) || vector.length < 1 || vector.length > 16) throw Error("Use 1 to 16 variables.");
    for (let i = 0; i < vector.length; i++) finite(vector[i], vectorKey + "[" + i + "]");
    if (!Array.isArray(pairs)) throw Error(pairsKey + " must be an array of single-count pairs.");
    const seen = new Set();
    for (const pair of pairs) {
      if (!Array.isArray(pair) || pair.length !== 3) throw Error("Each pair must be [i, j, coefficient].");
      const [i, j, coefficient] = pair;
      if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || i >= j || j >= vector.length) throw Error("Each pair must have 0 <= i < j < number of variables.");
      if (seen.has(i + ":" + j)) throw Error("Count each pair only once.");
      seen.add(i + ":" + j); finite(coefficient, "Pair coefficient");
    }
    return vector.length;
  }
  const validateQubo = model => validate(model, "constant", "linear", "pairs");
  const validateIsing = model => validate(model, "offset", "fields", "couplings");
  function assignment(values, n, allowed, label) {
    if (!Array.isArray(values) || values.length !== n) throw Error(label + " must contain one value per variable.");
    for (let i = 0; i < n; i++) if (!allowed.includes(values[i])) throw Error("Invalid " + label + " value.");
  }
  function quboToIsing(model) {
    validateQubo(model);
    let offset = model.constant;
    const fields = model.linear.map(a => arithmetic(-a / 2));
    for (const a of model.linear) offset = arithmetic(offset + a / 2);
    const couplings = model.pairs.map(([i, j, b]) => {
      const coupling = arithmetic(b / 4);
      offset = arithmetic(offset + coupling);
      fields[i] = arithmetic(fields[i] - coupling); fields[j] = arithmetic(fields[j] - coupling);
      return [i, j, coupling];
    });
    return {offset, fields, couplings};
  }
  function isingToQubo(model) {
    validateIsing(model);
    let constant = model.offset;
    const linear = model.fields.map(h => arithmetic(-2 * h));
    for (const h of model.fields) constant = arithmetic(constant + h);
    const pairs = model.couplings.map(([i, j, coupling]) => {
      constant = arithmetic(constant + coupling);
      linear[i] = arithmetic(linear[i] - 2 * coupling); linear[j] = arithmetic(linear[j] - 2 * coupling);
      return [i, j, arithmetic(4 * coupling)];
    });
    return {constant, linear, pairs};
  }
  function quboCost(model, bits) {
    const n = validateQubo(model); assignment(bits, n, [0, 1], "bit");
    let cost = model.constant;
    for (let i = 0; i < n; i++) cost = arithmetic(cost + model.linear[i] * bits[i]);
    for (const [i, j, b] of model.pairs) cost = arithmetic(cost + b * bits[i] * bits[j]);
    return cost;
  }
  function isingCost(model, spins) {
    const n = validateIsing(model); assignment(spins, n, [-1, 1], "spin sign");
    let cost = model.offset;
    for (let i = 0; i < n; i++) cost = arithmetic(cost + model.fields[i] * spins[i]);
    for (const [i, j, coupling] of model.couplings) cost = arithmetic(cost + coupling * spins[i] * spins[j]);
    return cost;
  }
  function upperTriangularMatrix(model) {
    const n = validateQubo(model), matrix = Array.from({length:n}, () => Array(n).fill(0));
    model.linear.forEach((a, i) => { matrix[i][i] = a; });
    model.pairs.forEach(([i, j, b]) => { matrix[i][j] = b; });
    return matrix;
  }
  function negateQubo(model) {
    validateQubo(model);
    return {constant:arithmetic(-model.constant), linear:model.linear.map(a => arithmetic(-a)), pairs:model.pairs.map(([i,j,b]) => [i,j,arithmetic(-b)])};
  }
  function enumerate(model) {
    const n = validateQubo(model), ising = quboToIsing(model);
    return Array.from({length:2 ** n}, (_, index) => {
      // Written order is x0, x1, ... from left to right, not an engine basis-index convention.
      const bitstring = index.toString(2).padStart(n, "0"), bits = Array.from(bitstring, Number), spins = bits.map(x => 1 - 2 * x);
      return {bitstring, bits, spins, qubo:quboCost(model, bits), ising:isingCost(ising, spins)};
    });
  }
  const number = value => String(Number(value.toPrecision(8)));
  function triangleMaxCut() {
    const edges = [[0, 1, 1], [0, 2, 1], [1, 2, 1]];
    const energy = {constant:0, linear:[-2, -2, -2], pairs:[[0, 1, 2], [0, 2, 2], [1, 2, 2]]};
    const rows = enumerate(energy).map(row => ({...row, cut:edges.reduce((sum, [i, j, weight]) => sum + weight * Number(row.bits[i] !== row.bits[j]), 0)}));
    return {edges, energy, ising:quboToIsing(energy), rows};
  }
  const node = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.append(...(Array.isArray(text) ? text : [text])); if (cls) e.className = cls; return e; };
  const inline = (source, label) => QuantumMath.tex(source, label);
  function math(source, label, key) {
    const wrap = node("div", null, "qi-math-scroll");
    wrap.tabIndex = 0; wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", label + "; scroll horizontally if needed");
    if (key) wrap.dataset.qiFormula = key;
    wrap.append(QuantumMath.tex(source, label, true)); return wrap;
  }
  function section(kicker, title) {
    const e = node("section", null, "ns-section qi-section");
    e.append(node("p", kicker, "eyebrow"), node("h2", title)); return e;
  }
  function tile(title, text, cls = "") {
    const e = node("section", null, "qi-tile " + cls); e.append(node("h3", title), node("p", text)); return e;
  }
  function selectControl(label, entries, key, accessibleLabel) {
    const wrap = node("label"), select = node("select");
    select.dataset[key] = ""; select.setAttribute("aria-label", accessibleLabel);
    for (const [value, text] of entries) { const option = node("option", text); option.value = value; select.append(option); }
    wrap.append(node("span", label), select); return {wrap, select};
  }
  function playground() {
    const out = section("Optional / Three-node derivation", "Separate three devices on two channels");
    out.dataset.qiPlayground = "";
    const story = node("p", "Imagine three devices: every pair interferes if it shares a channel. Assign each device to channel A or B to separate as many interfering pairs as possible. This is a deliberately small toy model, not a physical radio simulator.");
    story.dataset.qiStory = "";
    out.append(story, node("p", "Draw each device as a node and each interfering pair as an edge. The three connections form a triangle. An edge is cut when its endpoints are in different groups (channels). Maximizing the number of cut edges is called MaxCut."));
    const legend = node("div", null, "qi-example-legend");
    const decisions = tile("Decisions: which channel?", "You choose one bit per device. 0 means channel A; 1 means channel B. These are classical decisions, not qubits.");
    decisions.append(math("x_i\\in\\{0,1\\},\\quad i=0,1,2", "Three binary channel decisions"), node("p", ["Read a bitstring left to right as ", inline("x_0", "x sub 0"), ", then ", inline("x_1", "x sub 1"), ", then ", inline("x_2", "x sub 2"), ". For 100, device 0 is on B; devices 1 and 2 are together on A."]));
    const parameters = tile("Fixed parameters: what counts?", "Each edge has weight 1: separating that pair earns one point. The graph and weights stay fixed; only the three channel choices change.", "qi-red");
    parameters.append(math("w_{01}=w_{02}=w_{12}=1", "All three fixed edge weights are one"), node("p", "The QUBO and Ising coefficients below are derived from these weights. They are fixed numbers, not extra decisions or adjustable controls."));
    legend.append(decisions, parameters); out.append(legend, node("h3", "Try a channel assignment"));
    const {edges, rows} = triangleMaxCut();
    const selected = selectControl(["Chosen bitstring (", inline("x_0", "x sub 0"), " first)"], rows.map(r => [r.bitstring, r.bitstring]), "qiBitstring", "Chosen bitstring (x sub 0 first)");
    selected.select.value = "100"; out.append(selected.wrap, node("p", "Choose a bitstring or click a device to switch its channel. With a device focused, use Enter or Space.", "qi-caption"));
    const graph = node("figure", null, "qi-triangle"), diagram = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    diagram.setAttribute("viewBox", "0 0 360 286"); diagram.setAttribute("role", "group"); diagram.dataset.qiGraph = "";
    const svgNode = (tag, attrs, text) => {
      const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [key, value] of Object.entries(attrs)) e.setAttribute(key, value);
      if (text != null) e.textContent = text; return e;
    };
    const positions = [[180, 48], [60, 224], [300, 224]], edgeLabels = [[98, 130], [262, 130], [180, 246]];
    const edgeViews = edges.map(([i, j], index) => {
      const line = svgNode("line", {x1:positions[i][0], y1:positions[i][1], x2:positions[j][0], y2:positions[j][1], "data-qi-edge":i + "-" + j});
      const label = svgNode("text", {x:edgeLabels[index][0], y:edgeLabels[index][1], class:"qi-edge-label"});
      diagram.append(line, label); return {line, label};
    });
    const nodeViews = positions.map(([cx, cy], i) => {
      const group = svgNode("g", {"data-qi-node":i, role:"button", tabindex:"0"});
      const toggle = () => {
        const bits = Array.from(selected.select.value); bits[i] = bits[i] === "0" ? "1" : "0";
        selected.select.value = bits.join(""); refresh();
      };
      group.onclick = toggle;
      group.onkeydown = event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (!event.repeat) toggle(); }
      };
      // Embed the same HTML math renderer used in the prose inside the SVG.
      const mathBox = svgNode("foreignObject", {x:cx - 34, y:cy - 26, width:68, height:32, "aria-hidden":"true"});
      const label = node("div", null, "qi-node-math"), side = svgNode("text", {x:cx, y:cy + 16, class:"qi-node-side"});
      mathBox.append(label);
      group.append(svgNode("circle", {cx, cy, r:34}), mathBox, side); diagram.append(group); return {group, label, side};
    });
    const grouping = node("div", null, "qi-grouping"), groupViews = ["A", "B"].map((side, i) => {
      const box = tile("Channel " + side, "", i ? "qi-red" : ""); box.dataset.qiGroup = side; grouping.append(box); return box.querySelector("p");
    });
    const picture = node("div", null, "qi-example-picture"), graphCaption = node("p", null, "qi-caption");
    graph.append(diagram, node("p", "Solid blue = cut / different channels. Dashed gray = uncut / same channel. Every edge has weight 1.", "qi-caption"));
    picture.append(graph, grouping); out.append(picture, graphCaption);
    out.append(node("h3", "Count separated pairs: the reward"), node("p", [inline("C", "C"), " is the cut reward to maximize. The bracket is 1 when the endpoints differ, and 0 when they match. Count each edge once."]),
      math("C(x)=\\sum_{(i,j)\\in\\mathrm{edges}}w_{ij}[x_i\\ne x_j]", "Cut reward: sum of fixed weights for separated pairs", "cut-definition"),
      math("[x_i\\ne x_j]=x_i+x_j-2x_ix_j", "One edge contributes one exactly when its bits differ", "edge-reward"),
      math("C(x)=2(x_0+x_1+x_2)-2(x_0x_1+x_0x_2+x_1x_2)", "Triangle cut reward", "cut"),
      node("p", ["Each node touches two edges, so its bit appears twice in the linear sum. For an edge with both bits equal to 1, the two linear contributions count 2 even though the pair is not separated. Subtracting twice their product removes that double count: ", inline("1+1-2=0", "one plus one minus two equals zero"), "."]));
    const binary = tile("QUBO: minimize the negative reward", ["A larger cut is better, so a minimizer uses the energy ", inline("E_Q=-C", "E sub Q equals negative C"), ". Here energy is an optimization score, not measured device energy. The minus sign changes every coefficient."]);
    binary.append(math("E_Q(x)=-C(x)=-2(x_0+x_1+x_2)+2(x_0x_1+x_0x_2+x_1x_2)", "Fixed QUBO minimization energy", "qubo"),
      math("c=0,\\quad a_i=-2,\\quad b_{ij}=+2\\quad(i<j)", "Fixed QUBO coefficients with each pair counted once", "qubo-coefficients"),
      node("p", [inline("c", "c"), " is the baseline; each ", inline("a_i", "a sub i"), " multiplies one bit; each ", inline("b_{ij}", "b sub i j"), " multiplies a pair of bits. These are the derived coefficients of the energy, not the positive cut reward."]));
    const signs = tile("Ising: relabel the same decisions", ["An Ising sign ", inline("z_i", "z sub i"), " labels the same channel choice. No new choices are added."], "qi-red");
    signs.append(math("z_i=1-2x_i,\\qquad 0\\mapsto+1,\\quad1\\mapsto-1", "Channel A maps to plus one; channel B maps to minus one", "example-mapping"),
      math("E_I(z)=-\\frac32+\\frac12(z_0z_1+z_0z_2+z_1z_2)=E_Q(x)", "Fixed equivalent Ising energy", "ising"),
      math("k=-\\frac32,\\quad h_i=0,\\quad J_{ij}=\\frac12\\quad(i<j)", "Fixed Ising offset, fields and pair couplings", "ising-coefficients"),
      node("p", [inline("k", "k"), " is the constant offset, ", inline("h_i", "h sub i"), " multiplies one sign, and ", inline("J_{ij}", "J sub i j"), " multiplies a pair of signs. Here the single-sign terms cancel, so every ", inline("h_i", "h sub i"), " is zero. Keep ", inline("k", "k"), " to preserve the energy values; count each pair once."]));
    const comparison = node("div", null, "qi-comparison"); comparison.append(binary, signs); out.append(comparison);
    out.append(node("h3", "Work through the chosen assignment"));
    const results = node("div", null, "qi-results"), status = node("p", null, "qi-status");
    results.dataset.qiResults = ""; status.dataset.qiStatus = ""; status.setAttribute("role", "status"); status.setAttribute("aria-atomic", "true");
    out.append(results, status, node("h3", "The answer: at most two separated pairs"), node("p", "No assignment cuts all three edges. If devices 1 and 2 are both on the opposite channel from device 0, they must share a channel with each other. At least one pair stays together. The optimum cut is 2, the minimum energy is -2, and six assignments are best: choose the lone device (three ways), then its channel (two ways).", "qi-note"));
    const details = node("details", null, "qi-matrix"), wrap = node("div", null, "qi-table-scroll"), table = node("table"), head = node("thead"), header = node("tr"), body = node("tbody");
    details.dataset.qiVerification = ""; details.append(node("summary", "Optional: verify all eight assignments"));
    wrap.tabIndex = 0; wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "All assignments and matching energies; scroll horizontally"); wrap.dataset.qiTable = "";
    table.append(node("caption", ["All eight assignments: ", inline("x_0,\\,x_1,\\,x_2", "x sub 0, x sub 1, x sub 2"), " from left to right"]));
    for (const label of [["Bits ", inline("x", "x")], ["Signs ", inline("z", "z")], ["Cut ", inline("C", "C")], ["QUBO ", inline("E_Q", "E sub Q")], ["Ising ", inline("E_I", "E sub I")], "Check", "Result"]) { const th = node("th", label); th.scope = "col"; header.append(th); }
    head.append(header);
    const signed = z => z === 1 ? "+1" : "-1";
    const tableViews = rows.map(row => {
      const tr = node("tr"), key = node("th", row.bitstring), result = node("td"); key.scope = "row";
      tr.dataset.qiAssignment = row.bitstring; tr.dataset.qiOptimal = String(row.cut === 2);
      tr.dataset.cutScore = row.cut; tr.dataset.quboCost = row.qubo; tr.dataset.isingCost = row.ising;
      tr.append(key, node("td", row.spins.map(signed).join(", ")), node("td", number(row.cut)), node("td", number(row.qubo)), node("td", number(row.ising)), node("td", row.qubo === row.ising && row.qubo === -row.cut ? inline("E_Q=E_I=-C", "E sub Q equals E sub I equals negative C") : "Mismatch"), result);
      body.append(tr); return {tr, result};
    });
    table.append(head, body); wrap.append(table); details.append(wrap, node("p", "This checks every assignment exactly. It does not run an optimizer, prepare a quantum state, or take shots.", "qi-caption")); out.append(details);
    function refresh() {
      const chosen = rows.find(r => r.bitstring === selected.select.value), {bits, spins} = chosen;
      const cuts = edges.map(([i, j]) => Number(bits[i] !== bits[j]));
      const cutPairs = edges.filter((_, index) => cuts[index]).map(([i, j]) => i + "-" + j);
      const members = [0, 1].map(side => bits.flatMap((bit, i) => bit === side ? [i] : []));
      groupViews.forEach((view, side) => { view.textContent = members[side].length ? "Devices: " + members[side].join(", ") : "No devices"; });
      nodeViews.forEach(({group, label, side}, i) => {
        const variableLabel = "x sub " + i + " equals " + bits[i];
        group.dataset.qiSide = bits[i] ? "B" : "A"; label.replaceChildren(inline("x_" + i + "=" + bits[i], variableLabel)); side.textContent = "Channel " + group.dataset.qiSide;
        group.setAttribute("aria-label", "Device " + i + ", " + variableLabel + ": channel " + group.dataset.qiSide + "; switch channel");
      });
      edgeViews.forEach(({line, label}, i) => { line.dataset.qiCut = String(Boolean(cuts[i])); label.textContent = cuts[i] ? "cut" : "uncut"; });
      const description = "Chosen " + chosen.bitstring + ": channel A has " + (members[0].length ? "devices " + members[0].join(", ") : "no devices") + "; channel B has " + (members[1].length ? "devices " + members[1].join(", ") : "no devices") + ". Cut edges: " + (cutPairs.join(" and ") || "none") + ".";
      diagram.setAttribute("aria-label", "Triangle of three mutually interfering devices. " + description); graphCaption.textContent = description;
      const cut = tile("1. Count the separated pairs", "In edge order 0-1, 0-2, 1-2, each different-channel pair contributes 1; each same-channel pair contributes 0.");
      cut.append(math("C(" + chosen.bitstring + ")=" + cuts.join("+") + "=" + chosen.cut, "Chosen cut reward calculation", "chosen-cut"));
      const qubo = tile("2. Evaluate the QUBO energy", "Insert the same three bits into the fixed polynomial. A cut reward of " + chosen.cut + " means an energy of " + number(chosen.qubo) + ".");
      qubo.append(math("E_Q=-2(" + bits.join("+") + ")+2(" + edges.map(([i, j]) => bits[i] + "\\cdot" + bits[j]).join("+") + ")=" + number(chosen.qubo), "Chosen QUBO calculation", "chosen-qubo"));
      const ising = tile("3. Check the Ising energy", "Relabel the bits, then evaluate the three sign products in the same edge order.", "qi-red");
      ising.append(math("x=(" + bits.join(",") + ")\\;\\longleftrightarrow\\;z=(" + spins.map(signed).join(",") + ")", "Chosen bits and their Ising signs", "chosen-mapping"),
        math("E_I=-\\frac32+\\frac12\\bigl[" + edges.map(([i, j]) => "(" + signed(spins[i]) + ")(" + signed(spins[j]) + ")").join("+") + "\\bigr]", "Chosen Ising pair products", "chosen-ising-products"),
        math("E_I=-\\frac32+\\frac12(" + edges.map(([i, j]) => signed(spins[i] * spins[j])).join("") + ")=" + number(chosen.ising), "Chosen Ising energy calculation", "chosen-ising"));
      results.replaceChildren(cut, qubo, ising, math("C=" + chosen.cut + ",\\qquad E_Q=E_I=" + number(chosen.qubo), "Cut reward and matching energies", "chosen"));
      tableViews.forEach(({tr, result}, i) => { const picked = rows[i] === chosen; tr.dataset.qiSelected = String(picked); result.textContent = [picked ? "Chosen" : "", rows[i].cut === 2 ? "Best" : ""].filter(Boolean).join(" / ") || "-"; });
      status.textContent = "Three-node triangle. Chosen " + chosen.bitstring + ": " + chosen.cut + " cut edges; QUBO energy " + number(chosen.qubo) + "; Ising energy " + number(chosen.ising) + ". " + (chosen.cut === 2 ? "This is one of the six best assignments." : "All devices share a channel. Try separating one device.");
    }
    selected.select.onchange = refresh; refresh(); return out;
  }
  function render(root) {
    const page = node("article", null, "noise-studio qi-lesson"); page.dataset.quboIsingLesson = "";
    const intro = node("header", null, "ns-intro");
    intro.append(node("p", "Optimization / Foundations", "eyebrow"), node("h2", "QUBO & Ising"), node("p", "One decision problem, two equivalent ways to write its score. First define what a bit means, then translate the score without changing any answers."));
    const choices = section("01 / Start with a decision", "What do the bits mean?");
    choices.append(node("p", "A binary variable records one yes/no decision: choose an item, turn an option on, or put a vertex on one side of a graph. You decide what 0 and 1 mean before writing a formula. An assignment is a complete list of those decisions, not a probability."), math("x_i\\in\\{0,1\\},\\qquad x=(x_0,x_1,\\ldots,x_{n-1})", "A binary assignment, with x sub 0 written first"), node("p", "A cost function gives each assignment a number. Minimization asks for the lowest cost. Rewards can be represented by negative costs. Constraints require explicit modeling, for example a penalty for a forbidden combination; they are not enforced just by calling a formula QUBO."));
    const qubo = section("02 / Write a quadratic binary score", "QUBO: a baseline, individual terms, and pairs");
    qubo.append(node("p", ["QUBO means Quadratic Unconstrained Binary Optimization. Quadratic means that terms involve at most two variables. We write its minimization energy as ", inline("E_Q", "E sub Q"), ". We use a single-count convention: each unordered pair appears only once, with ", inline("i<j", "i less than j"), "."]), math("E_Q(x)=c+\\sum_{i=0}^{n-1}a_i x_i+\\sum_{0\\leq i<j<n}b_{ij}x_i x_j", "General single-count QUBO energy", "general-qubo"));
    const terms = node("div", null, "qi-terms"); terms.append(
      tile([inline("c", "c"), ": baseline"], "Added to every assignment. Keep it when comparing numerical scores."),
      tile([inline("a_i", "a sub i"), ": one decision"], ["Contributes only when ", inline("x_i", "x sub i"), " is 1."]),
      tile([inline("b_{ij}", "b sub i j"), ": a pair"], ["Contributes only when both ", inline("x_i", "x sub i"), " and ", inline("x_j", "x sub j"), " are 1."], "qi-red"));
    qubo.append(terms, math("x_i^2=x_i\\quad\\text{for }x_i\\in\\{0,1\\}", "Binary squares equal the original bit"), node("p", "A diagonal squared term is therefore a linear term, not a new interaction."));
    const matrix = node("details", null, "qi-matrix");
    matrix.append(node("summary", ["Optional: what does ", inline("x^{\\mathsf T}Qx", "x transpose Q x"), " mean?"]), math("E_Q(x)=c+x^{\\mathsf T}Qx,\\qquad Q_{ii}=a_i,\\quad Q_{ij}=b_{ij}\\ (i<j),\\quad Q_{ij}=0\\ (i>j)", "Upper-triangular Q matrix convention"), node("p", [inline("x^{\\mathsf T}Qx", "x transpose Q x"), " means the sum over all matrix entries ", inline("Q_{ij}x_i x_j", "Q sub i j times x sub i times x sub j"), ". The upper-triangular convention stores each pair once. If ", inline("Q", "Q"), " is symmetric instead, put ", inline("b_{ij}/2", "b sub i j divided by two"), " in both ", inline("Q_{ij}", "Q sub i j"), " and ", inline("Q_{ji}", "Q sub j i"), ", because those two entries add to the same pair term. Never use ", inline("b_{ij}", "b sub i j"), " in both positions."])); qubo.append(matrix);
    const ising = section("03 / Change the labels, not the score", "From bits to Ising signs");
    ising.append(math("z_i=1-2x_i,\\qquad x_i=\\frac{1-z_i}{2},\\qquad 0\\leftrightarrow +1,\\quad 1\\leftrightarrow -1", "Bit zero maps to plus one; bit one maps to minus one", "mapping"), node("p", "An Ising variable is just the same choice labeled +1 or -1. Substitute this change of variables into every term:"), math("a_i x_i=\\frac{a_i}{2}-\\frac{a_i}{2}z_i", "Substitution in one linear term"), math("b_{ij}x_i x_j=\\frac{b_{ij}}{4}(1-z_i-z_j+z_i z_j)", "Substitution in one pair term"), math("E_I(z)=k+\\sum_i h_i z_i+\\sum_{i<j}J_{ij}z_i z_j=E_Q(x)", "Equivalent Ising energy", "general-ising"), math("k=c+\\frac12\\sum_i a_i+\\frac14\\sum_{i<j}b_{ij}", "Retained constant offset", "offset"), math("h_i=-\\frac{a_i}{2}-\\frac14\\left(\\sum_{j<i}b_{ji}+\\sum_{j>i}b_{ij}\\right),\\qquad J_{ij}=\\frac{b_{ij}}4", "Fields and pair couplings", "fields"), node("p", ["Collect constant pieces into the offset ", inline("k", "k"), ", single-sign pieces into fields ", inline("h_i", "h sub i"), ", and pair pieces into couplings ", inline("J_{ij}", "J sub i j"), ". Each pair changes two fields as well as the offset. Dropping ", inline("k", "k"), " leaves the best assignment unchanged, but loses equality of the numerical energies."]));
    const quantum = section("05 / Connect the score to a quantum circuit", "A bitstring is an answer; its probability is not its cost");
    quantum.append(node("p", ["For a qubit, Pauli ", inline("Z", "Z"), " is a diagonal operator with eigenvalues +1 on ", inline("|0\\rangle", "ket zero"), " and -1 on ", inline("|1\\rangle", "ket one"), ". Replacing the signs by ", inline("Z", "Z"), " operators gives a diagonal cost Hamiltonian. Here Hamiltonian means an operator whose eigenvalue records the optimization energy of each computational-basis bitstring."]), math("Z_i|x\\rangle=(1-2x_i)|x\\rangle,\\qquad \\hat x_i=\\frac{I-Z_i}{2}", "Pauli Z eigenvalues and the binary variable operator"), math("H_E=kI+\\sum_i h_i Z_i+\\sum_{i<j}J_{ij}Z_i Z_j,\\qquad H_E|x\\rangle=E_Q(x)|x\\rangle", "Diagonal energy Hamiltonian", "hamiltonian"), node("p", ["The word spin in this mapping is a two-valued mathematical label. A qubit need not be a physical spin. Even for a spin-1/2 particle, physical angular momentum is ", inline("S_z=(\\hbar/2)Z", "S sub z equals h bar divided by two times Z"), ", not the dimensionless Pauli eigenvalue itself."]), math("\\underset{x}{\\operatorname{argmax}}\\ C(x)=\\underset{x}{\\operatorname{argmin}}\\ E_Q(x),\\qquad E_Q(x)=-C(x)", "Maximize the cut reward by minimizing its negative"), node("p", ["For any MaxCut graph, the cut reward ", inline("C", "C"), " is maximized by minimizing ", inline("E_Q=-C", "E sub Q equals negative C"), ". That minus sign is already included in ", inline("H_E", "H sub E"), " through its coefficients and offset; do not negate it again."]));
    const probabilities = tile("Readouts and objective values are different quantities", ["A circuit determines the probabilities of measured strings. Every measured string is then scored by the same classical energy ", inline("E_Q(x)", "E sub Q of x"), ". Changing circuit parameters changes those probabilities, not the definition of the energy."], "qi-red");
    probabilities.append(math("p_\\theta(x)=|\\langle x|\\psi_\\theta\\rangle|^2,\\qquad \\langle H_E\\rangle_\\theta=\\sum_x p_\\theta(x)E_Q(x)", "The mean energy is the probability-weighted sum of energies", "mean"), node("p", ["A low mean score is not a probability, and a likely string is not automatically the optimum. For example, energies 1 and -1 with probabilities ", inline("3/4", "three quarters"), " and ", inline("1/4", "one quarter"), " give mean ", inline("1/2", "one half"), ", although the most likely string has energy 1. Optimizing a mean does not guarantee that every measurement returns the best string."])); quantum.append(probabilities);
    const next = section("06 / Continue", "Use the formulation in an optimization method");
    next.append(node("p", "The conversion above is bookkeeping, not an optimization algorithm. Continue to an existing experiment to choose a circuit and vary its parameters."));
    const links = node("nav", null, "qi-next"); links.setAttribute("aria-label", "Next optimization lessons");
    for (const [label, route] of [["Continue to VQE", "train-vqe"], ["Continue to QAOA", "train-qaoa"]]) { const a = node("a", label); a.href = "#lab=" + route; links.append(a); }
    const reference = node("a", "QUBO modeling tutorial: Glover, Kochenberger and Du (arXiv:1811.11538)"); reference.href = "https://arxiv.org/abs/1811.11538"; reference.target = "_blank"; reference.rel = "noopener noreferrer";
    const classical = node("div"); classical.dataset.qiClassical = "";
    QuboClassicalDemo.render(classical);
    classical.querySelector(".eyebrow").textContent = "04 / Classical computing: solve the problem";
    const small = node("details", null, "qi-small-example"); small.dataset.qiSmallExample = "";
    small.append(node("summary", "Optional: derive every coefficient on a three-node triangle"), playground());
    // Include this independent selection in notes only once the example has been opened.
    small.ontoggle = () => { if (small.open) small.querySelector("[data-qi-status]").dataset.evidence = ""; };
    next.append(links, reference); page.append(intro, choices, qubo, ising, classical, small, quantum, next); root.replaceChildren(page);
  }
  return {render, quboToIsing, isingToQubo, quboCost, isingCost, upperTriangularMatrix, negateQubo, enumerate, triangleMaxCut};
})();
if (typeof module !== "undefined" && module.exports) module.exports = QuboIsingLesson;
