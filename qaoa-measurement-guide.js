"use strict";

const QaoaMeasurementGuide = (() => {
  const theta = String.raw`\boldsymbol\theta`;
  function exact(value) {
    const [mantissa, exponent] = String(value).split("e");
    return exponent === undefined ? mantissa : mantissa + "\\times10^{" + Number(exponent) + "}";
  }
  const number = value => Number.isFinite(value) ? exact(Math.abs(value) < 1e-12 ? 0 : Number(value.toPrecision(6))) : String.raw`\text{unavailable}`;
  const displayBits = bits => [...bits].reverse().join("");
  const sum = values => values.reduce((a, b) => a + b, 0);
  const countText = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  const add = terms => terms.join(" + ") || "0";
  const product = (a, b) => exact(a) + String.raw`\cdot ` + b;
  const conflicts = instance => instance.sets.flatMap((set, i) => instance.sets.slice(i + 1)
    .flatMap((other, j) => set.some(resource => other.includes(resource)) ? [[i, i + 1 + j]] : []));
  const families = {
    maxcut: {
      title: "Weighted MaxCut",
      formula: String.raw`C(x)=\sum_{(i,j)\in\mathcal E}w_{ij}\,\mathbf1[x_i\ne x_j]`,
      note: "The two bit values name the two groups. Each crossing edge earns its input weight once; the indicator is 1 for different bits, 0 otherwise."
    },
    "vertex-cover": {
      title: "Vertex cover",
      formula: String.raw`C(x)=\sum_i a_i x_i+\lambda\sum_{(i,j)\in\mathcal E}(1-x_i)(1-x_j)`,
      note: "Bit 1 selects a monitor, bit 0 leaves it out. Add the input node costs, then one penalty for each uncovered edge. Edge weights are not monitor costs."
    },
    partition: {
      title: "Number partitioning",
      formula: String.raw`C(x)=\left(\sum_i w_i(1-2x_i)\right)^2`,
      note: "Bit 0 sends a load left; bit 1 sends it right. Add the input loads on each side and square the difference."
    },
    "set-packing": {
      title: "Set packing",
      formula: String.raw`C(x)=\sum_i w_i x_i-\lambda\sum_{(i,j)\in\mathcal F}x_i x_j`,
      note: "Bit 1 accepts a booking, bit 0 rejects it. Add accepted rewards and subtract one penalty per accepted conflicting pair, even if it shares several resources."
    }
  };

  // Decode engine strings (highest wire first) once; x[q] and visible strings use q0 first.
  function scoreBreakdown(instance, bits) {
    if (typeof bits !== "string" || bits.length !== instance.n || /[^01]/.test(bits))
      throw new RangeError("Choose one bit per problem variable.");
    const x = [...displayBits(bits)].map(Number);
    let expression, score, detail;
    if (instance.family === "maxcut") {
      const terms = instance.edges.map(({u, v, weight}) => [weight, Number(x[u] !== x[v])]);
      expression = add(terms.map(([w, crossing]) => product(w, crossing)));
      score = sum(terms.map(([w, crossing]) => w * crossing));
      const crossings = terms.filter(([, crossing]) => crossing).length;
      detail = countText(crossings, "crossing edge") + (crossings === 1 ?
        "; count its weight, not its probability." : "; count their weights, not their probability.");
    } else if (instance.family === "vertex-cover") {
      const costs = instance.costs || Array(instance.n).fill(1);
      const uncovered = instance.edges.filter(({u, v}) => !x[u] && !x[v]).length;
      expression = add(costs.map((cost, q) => product(cost, x[q]))) + " + " + product(instance.penalty, uncovered);
      score = sum(costs.map((cost, q) => cost * x[q])) + instance.penalty * uncovered;
      detail = countText(sum(x), "selected monitor") + "; " + countText(uncovered, "uncovered edge") + ".";
    } else if (instance.family === "partition") {
      const left = sum(instance.weights.filter((_, q) => x[q] === 0));
      const right = sum(instance.weights.filter((_, q) => x[q] === 1));
      expression = String.raw`\left(` + exact(left) + "-" + exact(right) + String.raw`\right)^2`;
      score = (left - right) ** 2;
      detail = "Left load " + left + "; right load " + right + ". Square their difference.";
    } else if (instance.family === "set-packing") {
      const count = conflicts(instance).filter(([i, j]) => x[i] && x[j]).length;
      expression = add(instance.weights.map((weight, q) => product(weight, x[q]))) + " - " + product(instance.penalty, count);
      score = sum(instance.weights.map((weight, q) => weight * x[q])) - instance.penalty * count;
      detail = countText(sum(x), "accepted booking") + "; " + countText(count, "accepted conflicting pair") + ".";
    } else throw new RangeError("Unknown QAOA problem family.");
    return {x, displayBits: displayBits(bits), expression, score, detail};
  }

  function outcomeCalculation(spec, row, bits = "likely") {
    const selected = bits === "likely" ? row.distribution.reduce((a, b) => b.probability > a.probability ? b : a) :
      row.distribution.find(outcome => outcome.bits === bits);
    if (!selected) throw new RangeError("Choose an outcome in the current distribution.");
    const breakdown = scoreBreakdown(spec.instance, selected.bits);
    // The engine row is authoritative; the independent breakdown only explains its score.
    return {...breakdown, ...selected, calculatedScore: breakdown.score,
      contribution: selected.probability * selected.score,
      mean: row.distribution.reduce((total, outcome) => total + outcome.probability * outcome.score, 0),
      value: row.value};
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  const math = source => QuantumMath.tex(source, source, false);
  function equation(parent, source) {
    const wrap = el("div", undefined, "qm-equation");
    wrap.append(QuantumMath.tex(source, source, true)); parent.append(wrap);
    return wrap;
  }
  function prose(parent, ...parts) {
    const p = el("p"); p.append(...parts); parent.append(p);
  }

  function create({spec, config = spec.config}) {
    const family = families[spec.instance.family];
    if (!family) throw new RangeError("Unknown QAOA problem family.");
    const panel = el("section", undefined, "qaoa-measurement-guide");
    panel.dataset.qaoaMeasurementGuide = "true";
    panel.append(el("h3", "From your problem to a measured decision"));
    panel.append(el("h4", "1. Establish the score: " + family.title));
    prose(panel, spec.problem);
    prose(panel, "One string ", math(String.raw`x=(x_0,\ldots,x_{n-1})\in\{0,1\}^n`),
      " specifies all decisions. Displayed strings read ", math(String.raw`q_0,q_1,\ldots`), " from left to right; the leftmost bit is ", math("x_0"), ".");
    equation(panel, family.formula);
    prose(panel, family.note);
    if (["vertex-cover", "set-packing"].includes(spec.instance.family))
      prose(panel, math(String.raw`\lambda`), " is your fixed penalty, not a circuit angle. Penalized infeasible strings remain in the average; a small penalty can favor them.");
    if (spec.instance.family === "set-packing") prose(panel, math(String.raw`\mathcal F`), " contains pairs of bookings whose resource sets overlap.");
    prose(panel, "The problem inputs above supply these weights, costs and penalties. They define ", math("C(x)"),
      "; changing circuit angles changes the probability of a string, not its classical score.");

    panel.append(el("h4", "2. Optimize an average, not a single string"));
    equation(panel, String.raw`P_{\boldsymbol\theta}(x)=|\langle x|\psi(\boldsymbol\theta)\rangle|^2,\qquad F(\boldsymbol\theta)=\sum_x P_{\boldsymbol\theta}(x)C(x)`);
    equation(panel, String.raw`\boldsymbol\theta=(\gamma_1,\beta_1,\ldots,\gamma_p,\beta_p),\qquad ` +
      (spec.direction === "max" ? String.raw`\max_{\boldsymbol\theta}` : String.raw`\min_{\boldsymbol\theta}`) + String.raw`\,F(\boldsymbol\theta)`);
    prose(panel, "Probability is the chance of seeing a string, not its quality or chance of being correct. The classical optimizer adjusts the ", math("2p"),
      " angles to ", spec.direction === "max" ? "raise" : "lower", " the mean score. Its derivative and update are explained separately below.");

    panel.append(el("h4", "3. Turn the score into cost and mixer gates"));
    equation(panel, String.raw`x_i\longmapsto\frac{I-Z_i}{2},\qquad H_C=\sum_x C(x)|x\rangle\langle x|=c_0I+\sum_i h_i Z_i+\sum_{i<j}J_{ij}Z_iZ_j`);
    prose(panel, "Expand the classical rule using this substitution: a measured 0 has Z eigenvalue +1, and a measured 1 has eigenvalue -1. Thus ",
      math("H_C"), " assigns every basis string exactly its classical score. The coefficients are fixed by your problem, not learned.");
    equation(panel, String.raw`U_C(\gamma_\ell)=e^{-i\gamma_\ell H_C}:\quad h_i Z_i\ \mapsto\ R_{Z_i}(2\gamma_\ell h_i),\quad J_{ij}Z_iZ_j\ \mapsto\ \mathrm{CX}_{i\to j}\;R_{Z_j}(2\gamma_\ell J_{ij})\;\mathrm{CX}_{i\to j}`);
    prose(panel, "The cost block changes relative phases. Its identity offset ", math("c_0I"), " contributes only the global phase ",
      math(String.raw`e^{-i\gamma_\ell c_0}`), ", so it needs no gate but still counts in the score. The layer table above shows the rotation angles rounded for display.");
    equation(panel, String.raw`H_B=\sum_i X_i,\qquad U_B(\beta_\ell)=e^{-i\beta_\ell H_B}=\prod_i R_{X_i}(2\beta_\ell)`);
    prose(panel, "Start with a Hadamard on every zero-initialized wire. Each cost block is followed by a mixer, which moves amplitude between assignments and lets cost phases affect the probabilities. Repeat all ",
      math("p"), " layers, then measure every wire. The initial Hadamards are preparation, not measurement-basis rotations.");
    const circuitRoot = el("div"); circuitRoot.dataset.qaoaMeasurementCircuit = "true"; circuitRoot.dataset.inlineCircuit = ""; panel.append(circuitRoot);
    const circuitInfo = el("p"); panel.append(circuitInfo);

    panel.append(el("h4", "4. Read bits in Z, then calculate their score"));
    prose(panel, "Every cost function currently supported here is diagonal in Z. Read all wires directly in the computational (Z) basis: no extra basis rotations, unlike X/Y Pauli terms in VQE. The final meters write bits to the classical register; an energy number is not stored in a measured bit.");
    prose(panel, "For each hardware shot, freshly prepare the entire circuit, measure one string, then calculate ", math("C(x)"),
      " classically. Do not repeatedly measure the same prepared copy to estimate the distribution.");
    equation(panel, String.raw`\widehat F_N=\frac1N\sum_{s=1}^{N}C(x^{(s)})`);
    prose(panel, "This simulator instead uses the exact current distribution and its probability-weighted mean during optimization, not sampled shots. Inspecting an outcome below does not measure or collapse the simulated state.");
    const label = el("label", undefined, "qaoa-outcome-picker"), picker = el("select");
    picker.dataset.qaoaOutcome = "true";
    label.append("Inspect outcome (q0 left) ", picker); panel.append(label);
    const result = el("div", undefined, "qaoa-outcome-calculation");
    result.dataset.qaoaOutcomeCalculation = "true"; panel.append(result);
    let latest, distributionKey;

    function inspect() {
      if (!latest) return;
      const current = outcomeCalculation(spec, latest, picker.value);
      result.replaceChildren();
      Object.assign(result.dataset, {assignment: current.bits, displayBits: current.displayBits,
        assignmentProbability: String(current.probability), assignmentScore: String(current.score),
        assignmentContribution: String(current.contribution), expectedObjective: String(current.value),
        probabilityMean: String(current.mean), iteration: String(latest.iteration ?? 0)});
      const word = String.raw`\mathtt{` + current.displayBits + "}";
      equation(result, "x=" + word + String.raw`,\qquad (` + current.x.map((bit, q) => "x_{" + q + "}=" + bit).join(",\\,") + ")");
      prose(result, current.detail, current.feasible === false ? " This string is infeasible; keep its penalized score." : "");
      equation(result, "C(" + word + ")=" + current.expression + "=" + exact(current.score));
      equation(result, "P_{" + theta + "}(" + word + String.raw`)\approx ` + number(current.probability) +
        String.raw`,\qquad P_{\boldsymbol\theta}(x)C(x)\approx (` + number(current.probability) + ")(" + exact(current.score) + String.raw`)\approx ` + number(current.contribution));
      equation(result, "F(" + theta + String.raw`)=\sum_{x\in\{0,1\}^{` + spec.instance.n + String.raw`}}P_{\boldsymbol\theta}(x)C(x)\approx ` + number(current.value));
      prose(result, "Sum the contributions of all ", String(latest.distribution.length),
        " strings, including zero-probability and infeasible ones. The optimizer uses this full mean, not just the selected contribution. Displayed numbers are rounded; calculation uses unrounded values.");
    }
    picker.onchange = inspect;

    function show(program, row, previous = null) {
      latest = row;
      // Reuse the supplied, fully annotated circuit; never append simulated measurement ops.
      if (!program) program = Optimization.circuit("qaoa", row.params, config);
      OptimizerCircuit.render(circuitRoot, {circuit: program, previous: row.iteration > 0 ? previous : null,
        spec, iteration: row.iteration ?? 0,
        key: "qaoa-measurement", title: "Complete QAOA circuit: initialization, every layer, and Z readout",
        kicker: "Quantum preparation + classical readout", readout: Array.from({length: program.n}, (_, q) => q)});
      const layers = new Set(program.annotations.filter(a => a.block === "Mixer").map(a => a.layer)).size;
      circuitInfo.textContent = countText(program.n, "initialization Hadamard") + "; " + countText(layers, "cost/mixer layer") + "; " +
        countText(program.ops.length, "actual gate") + "; final quantum measurements in Z on " +
        (program.n === 1 ? "one wire" : "all " + program.n + " wires") + ". Select a gate to inspect its actual annotation.";
      const key = row.distribution.map(outcome => outcome.bits).join(",");
      if (key !== distributionKey) {
        const selected = picker.value || "likely", likely = el("option", "Most likely at this iteration"); likely.value = "likely";
        picker.replaceChildren(likely);
        for (const outcome of [...row.distribution].sort((a, b) => displayBits(a.bits).localeCompare(displayBits(b.bits)))) {
          const option = el("option", displayBits(outcome.bits)); option.value = outcome.bits; picker.append(option);
        }
        picker.value = row.distribution.some(outcome => outcome.bits === selected) ? selected : "likely";
        distributionKey = key;
      }
      inspect();
    }
    return {panel, show};
  }
  return {create, scoreBreakdown, outcomeCalculation, displayBits, number};
})();
if (typeof module !== "undefined" && module.exports) module.exports = QaoaMeasurementGuide;
