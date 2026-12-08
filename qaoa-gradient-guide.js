"use strict";

const QaoaGradientGuide = (() => {
  const common = typeof module !== "undefined" && module.exports;
  const optimization = common ? require("./optimization.js") : Optimization;
  const model = common ? require("./qaoa-model.js") : QaoaModel;
  const delta = 1e-5;
  const rounded = value => value === null ? "Not evaluated (angle bound)" : value.toFixed(14);
  const parameterTex = name => {
    const match = /^(gamma|beta)(\d*)$/.exec(name);
    if (!match) throw new RangeError("Expected a QAOA gamma or beta parameter.");
    return "\\" + match[1] + (match[2] ? "_{" + match[2] + "}" : "");
  };
  function parameterGates(trial, parameter) {
    return (trial.annotations || []).flatMap((annotation, index) => annotation.parameter === parameter ?
      [{...trial.ops[index], q:trial.ops[index].q.slice(), index, factor:annotation.factor,
        layer:annotation.layer, block:annotation.block}] : []);
  }
  function evaluate(spec, params, config = spec.config) {
    // The public model evaluates the full circuit and retains offsets and penalized outcomes.
    return model.evaluate(params, config);
  }
  function inspect({spec, config = spec.config, row, previous, parameter = 0}) {
    if (!Number.isInteger(parameter) || parameter < 0 || parameter >= spec.parameters.length)
      throw new RangeError("Choose a parameter.");
    // A destination row's gradient belongs to the NEXT update, not the incoming one.
    const hasPrevious = row.iteration > 0 && !!previous, base = hasPrevious ? previous : row;
    const plusParams = base.params.slice(), minusParams = base.params.slice();
    plusParams[parameter] += delta; minusParams[parameter] -= delta;
    const baseResult = evaluate(spec, base.params, config);
    const plus = plusParams[parameter] > 1e6 ? null : evaluate(spec, plusParams, config);
    const minus = minusParams[parameter] < -1e6 ? null : evaluate(spec, minusParams, config);
    const method = !plus ? "backward" : !minus ? "forward" : "central";
    const derivative = !plus ? (base.value - minus.value) / delta :
      !minus ? (plus.value - base.value) / delta : (plus.value - minus.value) / (2 * delta);
    const sign = spec.direction === "min" ? -1 : 1;
    const rate = hasPrevious ? row.stepSize : 0, storedGradient = base.gradient[parameter];
    const norm2 = base.gradient.reduce((sum, value) => sum + value * value, 0);
    const trials = hasPrevious ? (row.trials || []).map(trial => ({...trial,
      improvement:trial.value === null ? null : sign * (trial.value - base.value),
      required:1e-4 * trial.stepSize * norm2})) : [];
    return {parameter, baseIteration:base.iteration, hasPrevious, method, delta, sign,
      baseParams:base.params.slice(), plusParams, minusParams,
      baseValue:baseResult.value, currentValue:row.value,
      // Retain VQE's data field names for the shared parent/browser integration.
      plusEnergy:plus ? plus.value : null, minusEnergy:minus ? minus.value : null,
      baseDistribution:baseResult.distribution, plusDistribution:plus ? plus.distribution : null,
      minusDistribution:minus ? minus.distribution : null,
      derivative, storedGradient, oldAngle:base.params[parameter], newAngle:row.params[parameter], rate,
      actualDelta:hasPrevious ? row.params[parameter] - base.params[parameter] : null,
      predictedDelta:hasPrevious ? sign * rate * storedGradient : null,
      norm2, trials, attempts:trials.length,
      gates:parameterGates(optimization.circuit("qaoa", base.params, config), parameter)};
  }

  const node = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text != null) element.append(text);
    if (cls) element.className = cls;
    return element;
  };
  const math = (source, label) => {
    const wrap = node("div", null, "qaoa-gradient-math vqe-gradient-math");
    wrap.append(QuantumMath.tex(source, label, true)); return wrap;
  };
  function table(kind, caption, headings, rows) {
    const scroll = node("div", null, "or-scroll"), grid = node("table"), head = node("thead"), body = node("tbody");
    scroll.tabIndex = 0; scroll.setAttribute("role", "region"); scroll.setAttribute("aria-label", caption);
    grid.dataset.qaoaGradientTable = kind; grid.append(node("caption", caption));
    const header = node("tr");
    headings.forEach(title => { const cell = node("th", title); cell.setAttribute("scope", "col"); header.append(cell); });
    head.append(header);
    rows.forEach(values => {
      const tr = node("tr");
      values.forEach((value, index) => {
        const cell = node(index ? "td" : "th", value);
        if (!index) cell.setAttribute("scope", "row");
        tr.append(cell);
      });
      body.append(tr);
    });
    grid.append(head, body); scroll.append(grid); return scroll;
  }
  function create({spec, config = spec.config}) {
    // Reuse existing responsive guide styling without requiring a stylesheet change.
    const panel = node("div", null, "qaoa-gradient vqe-gradient"), result = node("div", null, "qaoa-gradient-result vqe-gradient-result");
    panel.dataset.qaoaGradient = ""; result.dataset.qaoaGradientResult = "";
    result.setAttribute("aria-live", "polite");
    panel.append(node("p", "Keep the problem scores C(x), circuit structure and layer count fixed. The quantum circuit turns gamma and beta angles into outcome probabilities. The classical computer sums probability times score to get one ordinary scalar function F, then estimates its derivative by evaluating that SAME full QAOA circuit at two nearby parameter vectors."));
    panel.append(math(String.raw`\boldsymbol\theta\longrightarrow U_{\rm QAOA}(\boldsymbol\theta)|0\cdots0\rangle\longrightarrow p_{\boldsymbol\theta}(x)=|\langle x|\psi(\boldsymbol\theta)\rangle|^2\longrightarrow F(\boldsymbol\theta)=\sum_xp_{\boldsymbol\theta}(x)C(x)`,
      "Full QAOA circuit, exact probabilities, and the classical probability-weighted objective"));
    panel.append(node("p", "Here the probabilities are exact ideal simulator probabilities, not shot counts or sampled frequencies. All outcomes contribute, including penalized infeasible assignments. The identity offset remains in C(x); omitting its global phase from the gates does not remove it from the score. No separate Pauli-basis measurement groups are needed for this diagonal cost."));
    const label = node("label", "Inspect one parameter: "), select = node("select");
    select.dataset.gradientParameter = ""; select.setAttribute("aria-label", "Gradient parameter");
    spec.parameters.forEach(name => {
      const option = node("option", name); option.value = String(select.children.length); select.append(option);
    });
    select.value = "0"; label.append(select); panel.append(label, result);
    let selected;
    function show({row, previous}) {
      selected = {row, previous};
      const j = Number(select.value), name = spec.parameters[j], symbol = parameterTex(name);
      const r = inspect({spec, config, row, previous, parameter:j});
      result.replaceChildren();
      const keys = ["baseIteration", "plusEnergy", "minusEnergy", "derivative", "storedGradient", "delta", "oldAngle", "newAngle", "rate", "parameter",
        "baseValue", "currentValue", "actualDelta", "predictedDelta", "hasPrevious", "method", "attempts"];
      for (const key of keys) result.dataset[key] = String(r[key]);
      result.dataset.qaoaGradientResult = JSON.stringify(Object.fromEntries(keys.map(key => [key, r[key]])));
      const base = r.hasPrevious ? previous : row;
      const allUpdates = table("all-updates", "All parameters at the selected iteration",
        ["Parameter", r.hasPrevious ? "Old value" : "Start", "Slope used", "Accepted rate", "Change", "Current value"],
        spec.parameters.map((parameterName, k) => [QuantumMath.tex(parameterTex(parameterName), parameterName, false),
          rounded(base.params[k]), rounded(base.gradient[k]), r.hasPrevious ? rounded(row.stepSize) : "Not taken",
          r.hasPrevious ? rounded(row.params[k] - base.params[k]) : "Not taken", rounded(row.params[k])]));
      allUpdates.dataset.updateTable = ""; result.append(allUpdates);
      result.append(node("h4", "1. Evaluate the same full circuit at nearby angles"),
        node("p", "Base iteration " + r.baseIteration + ": vary " + name + " only; keep every other parameter fixed. " +
          "Rebind every gate that shares this parameter, then rerun preparation and ALL cost and mixer layers. All angles are in radians."));
      result.append(math("\\boldsymbol\\theta_i=(" + spec.parameters.map(parameterTex).join(",") + "),\\qquad " + symbol + "=" + rounded(r.oldAngle) + String.raw`,\qquad\delta=10^{-5}`,
        "Actual parameter names, selected base angle and finite-difference displacement"));
      result.append(node("p", "i denotes the base iteration, j the selected parameter, and e_j changes only that parameter. Delta is the probe displacement, not the learning rate eta."));
      result.append(table("vectors", "Full base, plus and minus vectors (radians)", ["Parameter", "Base vector", "Plus vector", "Minus vector"],
        spec.parameters.map((parameter, k) => [parameter + (j === k ? " (varied)" : " (fixed)"), rounded(r.baseParams[k]), rounded(r.plusParams[k]), rounded(r.minusParams[k])])));
      result.append(table("gates", "Every gate controlled by " + name, ["Gate", "Layer / block", "Scale factor", "Base gate angle", "Plus gate angle", "Minus gate angle"],
        r.gates.map(gate => [(gate.index + 1) + ": " + gate.g.toUpperCase() + " on q" + gate.q.join(", q"), gate.layer + " / " + gate.block,
          rounded(gate.factor), rounded(gate.a), rounded(gate.factor * r.plusParams[j]), rounded(gate.factor * r.minusParams[j])])));
      result.append(node("p", "A shared gamma can appear in multiple cost RZ gates with different factors; beta drives RX(2 beta) on every wire in its layer. A naive single-gate, two-point parameter-shift rule for the whole shared parameter is not justified. This optimizer uses finite differences, not parameter-shift."));
      result.append(math(String.raw`F_0=F(\boldsymbol\theta_i),\qquad F_+=F(\boldsymbol\theta_i+\delta\mathbf e_j),\qquad F_-=F(\boldsymbol\theta_i-\delta\mathbf e_j)`,
        "Three full-circuit objectives at the base and displaced parameter vectors"));
      result.append(table("objectives", "Exact probability-weighted objectives", ["Circuit setting", "Sum over all outcomes: probability times C(x)"],
        [["Base F0 (iteration " + r.baseIteration + ")", rounded(r.baseValue)], ["Plus F+", rounded(r.plusEnergy)], ["Minus F-", rounded(r.minusEnergy)]]));
      const details = node("details");
      details.append(node("summary", "Show the probabilities and every contribution to the sums"),
        node("p", "Read each bit string left to right as q0, q1, and so on. The classical score stays fixed in all three evaluations."));
      const contribution = (distribution, k) => distribution ? [rounded(distribution[k].probability), rounded(distribution[k].probability * distribution[k].score)] : ["Not evaluated", "Not evaluated"];
      details.append(table("probabilities", "Exact ideal probabilities and classical score products", ["Outcome x", "C(x)", "p0(x)", "p0(x) C(x)", "p+(x)", "p+(x) C(x)", "p-(x)", "p-(x) C(x)"],
        r.baseDistribution.map((outcome, k) => [[...outcome.bits].reverse().join(""), rounded(outcome.score), ...contribution(r.baseDistribution, k),
          ...contribution(r.plusDistribution, k), ...contribution(r.minusDistribution, k)])));
      result.append(details, node("h4", "2. Calculate the derivative on the classical computer"));
      const numerator = r.method === "central" ? "F_+-F_-" : r.method === "backward" ? "F_0-F_-" : "F_+-F_0";
      const left = r.method === "backward" ? r.baseValue : r.plusEnergy;
      const right = r.method === "forward" ? r.baseValue : r.minusEnergy;
      if (r.method !== "central") result.append(node("p", "Angle-bound exception: the " + (r.method === "backward" ? "plus" : "minus") +
        " probe exceeds the permitted +/-1,000,000 radians. Optimization.run uses this one-sided " + r.method + " difference with denominator delta instead of 2 delta; the out-of-bounds circuit is not evaluated."));
      result.append(math("g_{i,j}=\\left.\\frac{\\partial F}{\\partial " + symbol + "}\\right|_{\\boldsymbol\\theta_i}\\approx\\frac{" + numerator + "}{" +
        (r.method === "central" ? "2\\delta" : "\\delta") + "}\\approx\\frac{(" + rounded(left) + ")-(" + rounded(right) + ")}{" +
        (r.method === "central" ? "2\\times" : "") + "10^{-5}}\\approx " + rounded(r.derivative), "Numerical substitution into the actual finite-difference derivative"));
      result.append(table("derivative", "Computed derivative versus the optimizer's stored gradient", ["Quantity", "Value"],
        [["Recomputed derivative for " + name, rounded(r.derivative)], ["Stored gradient at iteration " + r.baseIteration, rounded(r.storedGradient)]]));
      result.append(node("p", "Displayed values are rounded to 14 decimal places; all evaluations, subtraction and updates use full precision. Differentiating F means asking how this quantum-derived expected score changes with the angle, not differentiating the most likely bit string."));
      result.append(node("pre", "def objective(theta):\n    state = simulate(full_QAOA_circuit(theta))\n    probabilities = abs(state)**2  # exact ideal probabilities\n    return sum(probabilities[x] * C(x) for x in all_outcomes)\n\ndelta = 1e-5\nfor j in range(len(theta)):\n    plus, minus = theta.copy(), theta.copy()\n    plus[j] += delta\n    minus[j] -= delta\n    if plus[j] > 1e6:\n        gradient[j] = (objective(theta) - objective(minus)) / delta\n    elif minus[j] < -1e6:\n        gradient[j] = (objective(plus) - objective(theta)) / delta\n    else:\n        gradient[j] = (objective(plus) - objective(minus)) / (2 * delta)"));
      result.append(node("h4", "3. Apply the recorded classical update"));
      const ascend = r.sign === 1, operation = ascend ? "+" : "-";
      result.append(node("p", ascend ? "This problem maximizes F, so use gradient ASCENT: move with the gradient. A positive derivative increases this angle; a negative derivative decreases it." :
        "This problem minimizes F, so use gradient DESCENT: move against the gradient. A positive derivative decreases this angle; a negative derivative increases it."));
      if (r.hasPrevious) {
        result.append(node("p", "Iteration " + r.baseIteration + " to " + row.iteration + " uses the PREVIOUS stored gradient, not the destination row's gradient. All parameters move together. The accepted rate recorded on the destination row is eta = " + rounded(r.rate) + "."));
        const update = math(String.raw`\boldsymbol\theta_{i+1}=\boldsymbol\theta_i` + operation + String.raw`\eta_i\mathbf g_i,\qquad ` +
          symbol + "^{\\rm new}=" + rounded(r.oldAngle) + operation + "(" + rounded(r.rate) + ")(" + rounded(r.storedGradient) + ")\\approx " + rounded(r.newAngle),
          "Actual incoming update using the previous gradient and recorded accepted learning rate");
        update.dataset.updateFormula = String(row.iteration); result.append(update);
        result.append(table("update", "Recorded update for " + name, ["Quantity", "Value"],
          [["Previous angle", rounded(r.oldAngle)], ["Previous gradient", rounded(r.storedGradient)], ["Accepted eta", rounded(r.rate)],
            ["Signed eta times previous gradient", rounded(r.predictedDelta)], ["Actual current minus previous angle", rounded(r.actualDelta)],
            ["Current angle", rounded(r.newAngle)], ["Previous objective", rounded(r.baseValue)], ["Current objective", rounded(r.currentValue)]]));
        result.append(node("p", "The optimizer does not wrap angles: the change shown here is current minus previous, in radians."));
        result.append(node("p", "Armijo backtracking tests the whole proposed vector, starting again at the requested rate on each update and halving after each rejection, for at most 32 attempts. It accepts only sufficient signed improvement: s = +1 for maximize, s = -1 for minimize. Out-of-bounds proposals are rejected without evaluating a circuit."));
        result.append(math(String.raw`s\,[F(\boldsymbol\theta_i+s\eta\mathbf g_i)-F(\boldsymbol\theta_i)]\ge 10^{-4}\eta\|\mathbf g_i\|^2,\qquad s=` + r.sign +
          String.raw`,\quad\|\mathbf g_i\|^2=` + rounded(r.norm2), "The optimizer's signed Armijo acceptance test uses the entire previous gradient"));
        if (r.trials.length) {
          result.append(node("p", "Recorded starting trial rate = " + rounded(r.trials[0].stepSize) + "; attempts = " + r.attempts + ". These are actual history trials, not a rate inferred from the default settings."));
          result.append(table("backtracking", "Recorded backtracking trials for this incoming update", ["Attempt", "Trial eta", "Candidate F", "Signed improvement", "Required improvement", "Decision"],
            r.trials.map((trial, k) => [String(k + 1), rounded(trial.stepSize), rounded(trial.value), rounded(trial.improvement), rounded(trial.required),
              trial.accepted ? "Accepted" : trial.value === null ? "Rejected: angle bound" : "Rejected"])));
        }
        if (!r.rate) result.append(node("p", "No step was accepted: eta = 0 and the angles stay unchanged. " +
          (r.norm2 <= 1e-20 ? "The squared gradient norm is at most 1e-20, so the optimizer skips trial steps." : "No accepted backtracking trial was recorded.")));
      } else {
        result.append(node("p", row.iteration === 0 ? "Iteration 0 is the initial evaluation: no accepted update yet. These probes explain its gradient only." :
          "No previous row supplied: inspect this row's objective and gradient only; no accepted update is reconstructed."));
      }
      result.append(node("p", "These explanatory circuit evaluations do not change optimizer history, recorded evaluation counts or parameters. On finite-shot or noisy hardware, subtracting two such close objectives can amplify uncertainty; this tiny delta is used here with exact ideal probabilities."));
      return r;
    }
    select.onchange = () => { if (selected) show(selected); };
    return {panel, show};
  }
  return {create, evaluate, inspect, parameterGates, parameterTex, delta};
})();
if (typeof module !== "undefined" && module.exports) module.exports = QaoaGradientGuide;
