"use strict";

const QaoaLayerExplanation = (() => {
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.append(text);
    if (className) element.className = className;
    return element;
  };
  const math = source => QuantumMath.tex(source, source, false);
  function prose(parent, ...parts) { const p = node("p"); p.append(...parts); parent.append(p); }
  function equation(parent, source) {
    const wrap = node("div", undefined, "qm-equation");
    wrap.append(QuantumMath.tex(source, source, true)); parent.append(wrap);
  }
  function number(value) {
    const [mantissa, exponent] = String(Math.abs(value) >= 1e5 ? value : Number(value.toPrecision(6))).split("e");
    return exponent === undefined ? mantissa : mantissa + "\\times10^{" + Number(exponent) + "}";
  }
  const cx = wires => String.raw`\mathrm{CX}_{` + wires[0] + String.raw`\to ` + wires[1] + "}";
  const rz = (wire, angle) => "R_{Z_{" + wire + "}}(" + angle + ")";

  function parityTable() {
    const scroll = node("div", undefined, "or-scroll"), table = node("table");
    scroll.tabIndex = 0; scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Parity and the phase of one pair term");
    table.dataset.qaoaParity = "true";
    table.append(node("caption", "One pair: first compute parity, then attach its phase"));
    const head = node("thead"), header = node("tr"), body = node("tbody");
    for (const title of [math("x_i,x_j"), "Target after first CX", math("Z_i Z_j"), "Phase after all three gates"]) {
      const cell = node("th", title); cell.setAttribute("scope", "col"); header.append(cell);
    }
    head.append(header);
    for (const bits of ["00", "11", "01", "10"]) {
      const even = bits[0] === bits[1], row = node("tr");
      row.dataset.bits = bits; row.dataset.parity = even ? "0" : "1";
      row.dataset.eigenvalue = even ? "1" : "-1";
      row.dataset.phaseSign = even ? "-1" : "1";
      const label = node("th", math(String.raw`\mathtt{` + bits + "}")); label.setAttribute("scope", "row");
      row.append(label, node("td", even ? "0 (even)" : "1 (odd)"), node("td", math(even ? "+1" : "-1")),
        node("td", math(even ? String.raw`\exp(-i\gamma_\ell J_{ij})` : String.raw`\exp(+i\gamma_\ell J_{ij})`)));
      body.append(row);
    }
    table.append(head, body); scroll.append(table); return scroll;
  }

  function create({spec}) {
    const panel = node("div", undefined, "qaoa-layer-explanation");
    panel.dataset.qaoaLayerExplanation = "true";
    panel.append(node("h4", "1. Keep the score fixed; tune the angles"));
    prose(panel, math("C(x)"), " is the fixed classical score of bit choices ", math("x"),
      ". The optimizer changes ", math(String.raw`\gamma_\ell`), " (cost angle) and ", math(String.raw`\beta_\ell`),
      " (mixer angle) for layer ", math(String.raw`\ell`), ", not the score rule. Angles are in radians.");
    equation(panel, String.raw`H_C|x\rangle=C(x)|x\rangle,\qquad U_C(\gamma_\ell)=\exp(-i\gamma_\ell H_C)`);
    prose(panel, math("H_C"), " is the score operator; ", math("U_C"), " is our chosen cost evolution. ",
      math(String.raw`\exp(A)=e^A`), " means the exponential (also defined for an operator), and ", math("i^2=-1"),
      " defines the imaginary unit. This standard minus-sign convention is used for both maximization and minimization.");

    panel.append(node("h4", "2. Rewrite the score as Z phases"));
    equation(panel, String.raw`Z|0\rangle=+|0\rangle,\quad Z|1\rangle=-|1\rangle,\qquad x_i\longmapsto\frac{I-Z_i}{2}`);
    prose(panel, math("Z_i"), " acts on wire ", math("i"), "; its eigenvalue is +1 for bit 0 and -1 for bit 1. ",
      math("I"), " is the identity (do nothing). Wire indices are labels, unlike the imaginary unit in an exponential.");
    if (spec.instance.family === "maxcut") {
      prose(panel, "For one MaxCut edge, ", math("w"), " is its fixed weight: earn it when the endpoint bits differ, otherwise earn zero.");
      equation(panel, String.raw`C_{ij}(x)=w\,\mathbf1[x_i\ne x_j]\quad\longmapsto\quad\frac w2(I-Z_iZ_j),\qquad J_{ij}=-\frac w2`);
    } else {
      prose(panel, "This is not a MaxCut edge score. Expand this family's own costs, rewards and penalties as a quadratic binary score (QUBO), then substitute the bit rule above.");
      equation(panel, String.raw`C(x)=c+\sum_i a_i x_i+\sum_{i<j}b_{ij}x_ix_j\quad\longmapsto\quad H_C=c_0I+\sum_i h_iZ_i+\sum_{i<j}J_{ij}Z_iZ_j`);
      prose(panel, math("c,a_i,b_{ij}"), " are fixed coefficients of the binary score; ", math("c_0,h_i,J_{ij}"), " are the resulting identity, local-field and pair coefficients.");
    }
    prose(panel, math("J_{ij}"), " is the fixed coefficient multiplying ", math("Z_iZ_j"), "; ", math("h_i"),
      " multiplies a single ", math("Z_i"), ". An identity term ", math("c_0I"), " gives only the same global phase ",
      math(String.raw`\exp(-i\gamma_\ell c_0)`), " to every amplitude. Omit that gate, not its contribution to the score.");
    equation(panel, String.raw`R_Z(\alpha)=\exp(-i\alpha Z/2),\qquad \exp(-i\gamma_\ell h_iZ_i)=R_{Z_i}(2\gamma_\ell h_i)`);
    prose(panel, math(String.raw`\alpha`), " is the gate's rotation angle. The factor of two compensates for the half-angle in the rotation definition.");

    panel.append(node("h4", "3. Compute parity, phase it, then uncompute"));
    prose(panel, "CX (CNOT) flips its target when its control is 1. The first CX writes ", math(String.raw`x_i\oplus x_j`),
      " into the target; ", math(String.raw`\oplus`), " means XOR (different bits). To uncompute, the last CX undoes the first CX: it restores the target bit while keeping the phase change. This is reversible parity computation, not measurement or copying an unknown quantum state.");
    panel.append(parityTable());
    equation(panel, String.raw`\underbrace{\mathrm{CX}_{i\to j}\;\longrightarrow\;R_{Z_j}(2\gamma_\ell J_{ij})\;\longrightarrow\;\mathrm{CX}_{i\to j}}_{\text{chronological order: left to right}}`);
    equation(panel, String.raw`\mathrm{CX}_{i\to j}\,R_{Z_j}(2\gamma_\ell J_{ij})\,\mathrm{CX}_{i\to j}=\exp(-i\gamma_\ell J_{ij}Z_iZ_j)`);
    prose(panel, "Operator products act rightmost first. Here the two outer CX gates are identical; conjugating the target Z rotation makes its sign depend on the pair's parity. The bits are restored, but their relative phases remain.");
    const workedCost = node("div"); workedCost.dataset.workedCost = "pending";
    panel.append(workedCost);

    panel.append(node("h4", "4. Mix after the cost phase"));
    prose(panel, "The conventional chosen driver is ", math(String.raw`H_B=\sum_iX_i`), ", where ", math("X_i"),
      " flips bit ", math("i"), ". It is a design choice, not uniquely forced by the score. The mixer ", math("U_B"), " uses the adjustable angle ", math(String.raw`\beta_\ell`), ".");
    equation(panel, String.raw`U_B(\beta_\ell)=\exp(-i\beta_\ell H_B)=\prod_iR_{X_i}(2\beta_\ell),\qquad R_X(\alpha)=\exp(-i\alpha X/2)`);
    equation(panel, String.raw`\underbrace{U_C\;\longrightarrow\;U_B}_{\text{time order}}\qquad |\psi_{\rm out}\rangle=U_B(\beta_\ell)U_C(\gamma_\ell)|\psi_{\rm in}\rangle`);
    prose(panel, math(String.raw`|\psi_{\rm in}\rangle`), " is the state entering this layer, not a fresh preparation. Cost phases alone leave bit probabilities unchanged. The subsequent mixer combines amplitudes, so their relative phases can change the probabilities; improvement is not guaranteed.");
    const workedMixer = node("div"); workedMixer.dataset.workedMixer = "pending"; panel.append(workedMixer);

    function show({program, row, layer}) {
      if (!Number.isInteger(layer) || layer < 1) throw new RangeError("Choose a positive integer QAOA layer.");
      const entries = program.ops.flatMap((op, index) => program.annotations[index]?.layer === layer ?
        [{op, a:program.annotations[index], index}] : []);
      if (!entries.length) throw new RangeError("The selected layer is absent from this program.");
      const cost = entries.find(({op, a}) => a.block === "Cost" && op.g === "rz");
      const mixer = entries.find(({op, a}) => a.block === "Mixer" && op.g === "rx");
      const gamma = row.params[cost ? cost.a.parameter : 2 * (layer - 1)];
      const beta = row.params[mixer ? mixer.a.parameter : 2 * (layer - 1) + 1];
      if (![gamma, beta].every(Number.isFinite)) throw new RangeError("Provide finite angles for the selected layer.");
      const context = {layer:String(layer), iteration:String(row.iteration ?? 0), gamma:String(gamma), beta:String(beta)};
      Object.assign(panel.dataset, context);
      for (const target of [workedCost, workedMixer]) {
        target.replaceChildren();
        for (const key of Object.keys(target.dataset)) delete target.dataset[key];
        Object.assign(target.dataset, context);
      }
      workedCost.append(node("strong", "Current iteration: layer " + layer));
      equation(workedCost, "\\gamma_{" + layer + "}\\approx " + number(gamma) + ",\\qquad\\beta_{" + layer + "}\\approx " + number(beta));
      if (cost) {
        const {op, a, index} = cost, before = program.ops[index - 1], after = program.ops[index + 1];
        // A pair rotation is identified by its actual, same-layer compute/uncompute gates.
        const pair = [index - 1, index + 1].every(k => program.annotations[k]?.layer === layer && program.annotations[k]?.block === "Cost") &&
          before?.g === "cx" && after?.g === "cx" && before.q[1] === op.q[0] && before.q.every((q, k) => q === after.q[k]);
        const wires = pair ? before.q : op.q, coefficient = a.factor / 2;
        const symbol = pair ? "J_{" + wires.join(",") + "}" : "h_{" + wires[0] + "}";
        Object.assign(workedCost.dataset, {workedCost:pair ? "pair" : "local", sourceGate:String(index),
          parameter:String(a.parameter), factor:String(a.factor), coefficient:String(coefficient), angle:String(op.a), wires:JSON.stringify(wires)});
        const edge = pair && spec.instance.family === "maxcut" ? spec.instance.edges.find(({u, v}) =>
          (u === wires[0] && v === wires[1]) || (u === wires[1] && v === wires[0])) : undefined;
        if (edge) {
          prose(workedCost, "For the edge between ", math("q_{" + wires[0] + "}"), " and ", math("q_{" + wires[1] + "}"),
            ", start with its weight, then take the pair coefficient from the MaxCut score above.");
          equation(workedCost, "w=" + number(edge.weight) + ",\\qquad " + symbol + "=-\\frac w2=-\\frac{" + number(edge.weight) + "}{2}\\approx " + number(coefficient));
        } else {
          prose(workedCost, "The current score Hamiltonian contains the ", pair ? "pair term " : "local term ",
            math(symbol + wires.map(q => "Z_{" + q + "}").join("")), ". Its fixed coefficient is:");
          equation(workedCost, symbol + "\\approx " + number(coefficient));
        }
        equation(workedCost, "\\alpha=2\\gamma_{" + layer + "}" + symbol + "\\approx 2(" + number(gamma) + ")(" + number(coefficient) + ")\\approx " + number(op.a) + String.raw`\ \mathrm{rad}`);
        equation(workedCost, pair ? cx(wires) + String.raw`\;\longrightarrow\;` + rz(op.q[0], number(op.a)) + String.raw`\;\longrightarrow\;` + cx(wires) : rz(op.q[0], number(op.a)));
      } else {
        workedCost.dataset.workedCost = "empty";
        prose(workedCost, "No cost rotation is present in this selected layer, so there is no cost-gate angle to substitute. A purely constant score would contribute only a global phase.");
      }
      workedMixer.dataset.workedMixer = mixer ? "local" : "empty";
      if (mixer) {
        Object.assign(workedMixer.dataset, {sourceGate:String(mixer.index), angle:String(mixer.op.a), factor:String(mixer.a.factor)});
        equation(workedMixer, "R_{X_{" + mixer.op.q[0] + "}}(2\\beta_{" + layer + "})\\approx R_{X_{" + mixer.op.q[0] + "}}(2(" + number(beta) + "))\\approx R_{X_{" + mixer.op.q[0] + "}}(" + number(mixer.op.a) + ")");
      } else prose(workedMixer, "No mixer rotation is present in this selected layer.");
      prose(workedMixer, "Displayed values are rounded. The table below lists all gates in the selected layer; this explanation does not run a circuit or take shots.");
    }
    return {panel, show};
  }
  return {create};
})();
if (typeof module !== "undefined" && module.exports) module.exports = QaoaLayerExplanation;
