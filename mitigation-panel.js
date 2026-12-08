/* Offline teaching panel. Mitigation.run is consulted only on explicit submit. */
const MitigationPanel = (() => {
  "use strict";
  const mounted = new WeakMap();
  const temme = '<a href="https://arxiv.org/abs/1612.02058" target="_blank" rel="noopener noreferrer">Temme, Bravyi &amp; Gambetta: Error mitigation for short-depth quantum circuits</a>';
  const folding = '<a href="https://arxiv.org/abs/2005.10921" target="_blank" rel="noopener noreferrer">Giurgica-Tiron et al.: Digital zero noise extrapolation for quantum error mitigation</a>';
  const ibm = '<a href="https://quantum.cloud.ibm.com/docs/en/guides/error-mitigation-and-suppression-techniques" target="_blank" rel="noopener noreferrer">IBM Quantum: Overview of noise management techniques</a>';
  const copies = {
    zne: {
      title: "Zero-noise extrapolation", abbreviation: "ZNE",
      principle: "Run the same ideal circuit at two noise levels. If the mean changes nearly linearly, the line through the measured means estimates what you would have measured at zero noise. No shot is taken at zero noise.",
      formula: "Zero-noise estimate = (3 × mean at scale 1 − mean at scale 3) / 2",
      steps: [
        ["Fold each gate", "Keep X at scale 1. At scale 3 replace each X with X X X. Since X² = I, both circuits implement the same ideal transformation, but the folded circuit has three times as many chances for a flip."],
        ["Measure both scales", "Split your N independent shots between scales. For an odd budget, scale 1 gets the extra shot. Record +1 for bit 0 and −1 for bit 1, then average within each scale."],
        ["Extend the line to scale 0", "Weight the scale-1 mean by 3/2 and the scale-3 mean by −1/2. The weights sum to one and cancel the term linear in scale. Do not clip the intercept to the observable range."]
      ],
      cost: "The extrapolation uses N shots, split as evenly as possible. A scale-1 shot costs d noisy gates; a scale-3 shot costs 3d. A separate N-shot raw run makes 2N shots overall. The intercept's standard error is √[(3 SE₁/2)² + (SE₃/2)²] for independent scale samples.",
      limit: "The exact curve here is −(1 − 2p)^(scale × d), not a straight line. Folding cancels the leading small-noise bias, not the curvature. Raising the shot count reduces sampling uncertainty, not extrapolation bias.",
      challenge: "At depth 5, raise p. Does a smaller standard error necessarily put the extrapolated mean closer to −1?",
      sources: [temme, folding, ibm]
    },
    pec: {
      title: "Probabilistic error cancellation", abbreviation: "QPD / PEC",
      principle: "A calibrated noise channel has a formal inverse. Its quasi-probability decomposition (QPD) writes that inverse as a signed sum of operations. Negative coefficients are not probabilities: sample by magnitude, then put the sign back when averaging. This cancels noise in the mean, not in each shot.",
      formula: "Inverse channel = a I + b X,   a = (1 − p̂)/(1 − 2p̂),   b = −p̂/(1 − 2p̂)",
      steps: [
        ["Calibrate an inverse", "Set p̂ to your estimate of the physical flip probability p. Here I and X denote channels on the state: leave it alone or flip it. Their coefficient magnitudes sum to γ = |a| + |b| = 1/(1 − 2p̂)."],
        ["Draw one correction per gate", "Independently of the physical error, sample I with probability |a|/γ = 1 − p̂ or X with probability |b|/γ = p̂. Corrections are ideal virtual Paulis: they add no extra noisy gate. Keep a plus for I and a minus for X."],
        ["Average signed trajectories", "Multiply the signs across all d gates. Score each shot as its measured Z (±1) times that sign times γᵈ. The average of N such scores is the PEC estimate; the scores themselves are not ordinary measurement outcomes."]
      ],
      cost: "Use N signed trajectories plus a separate N-shot raw comparison. Each PEC score has magnitude Γ = γᵈ. For this Z measurement a virtual X flips both Z and the sign; the model-based standard error is Γ times the raw standard error for equal N. The worst-case shot budget for fixed precision scales as Γ².",
      limit: "PEC is unbiased here only with the correct inverse model. A wrong p̂ leaves systematic bias even with unlimited shots. Near p̂ = 1/2 the inverse becomes singular. Finite-shot estimates may fall outside [−1, 1]; clipping would change the estimator.",
      challenge: "Match p̂ to p, then change only p̂. Can increasing the shot count fix that calibration mismatch?",
      sources: [temme, ibm]
    }
  };

  const fixed = x => Number.isFinite(x) ? (Math.abs(x) < 0.00005 ? 0 : x).toFixed(4) : "n/a";
  const gate = label => '<b class="mp-gate">' + label + '</b>';
  const choice = (name, title, values, initial, percent = false) =>
    '<label>' + title + '<select name="' + name + '">' + values.map(v =>
      '<option value="' + v + '"' + (v === initial ? ' selected' : '') + '>' +
      (percent ? Math.round(100*v) + '%' : v) + '</option>').join('') + '</select></label>';

  function diagram({method, depth, p, calibration, shots}) {
    const raw = -((1-2*p)**depth);
    const rawText = 'Exact noisy mean, without sampling: ⟨Z⟩ = −(1 − 2p)ᵈ = ' + fixed(raw) + '.';
    if (method === "zne") {
      return '<div class="mp-lane"><strong>Scale 1</strong><span>' + gate("X") +
        '</span><span>× ' + depth + ' blocks · ' + depth + ' noisy gates</span></div>' +
        '<div class="mp-lane"><strong>Scale 3</strong><span>' + gate("X").repeat(3) +
        '</span><span>× ' + depth + ' blocks · ' + 3*depth + ' noisy gates</span></div>' +
        '<figcaption>Each box is followed by an independent flip with probability p. Allocate ' +
        Math.ceil(shots/2) + ' shots to scale 1 and ' + Math.floor(shots/2) + ' to scale 3. ' + rawText + '</figcaption>';
    }
    const gamma = 1/(1-2*calibration);
    return '<div class="mp-fork"><strong>Noisy X</strong><span class="mp-branches">' +
      '<span>' + gate("I") + ' Keep · probability ' + fixed(1-calibration) + ' · sign +</span>' +
      '<span>' + gate("X") + ' Flip · probability ' + fixed(calibration) + ' · sign −</span>' +
      '</span><strong>Multiply signs</strong></div><figcaption>Draw a fresh branch after each of the ' +
      depth + ' noisy gates. Per-gate γ = ' + fixed(gamma) + '; trajectory magnitude Γ = ' +
      fixed(gamma**depth) + '. ' + rawText + '</figcaption>';
  }

  function outcome(method, r) {
    const row = (label, stat) => '<tr><th scope="row">' + label + '</th><td>' + fixed(stat.mean) +
      '</td><td>' + fixed(stat.se) + '</td><td>' + Number(stat.shots) + '</td></tr>';
    const zne = method === "zne";
    const scales = zne ? (r.points || []).map(pt => row('Scale ' + Number(pt.scale), pt)).join('') : '';
    return '<h4>Compare the estimates</h4><p>Ideal target: <b>' + fixed(r.ideal) +
      '</b>. Exact noisy mean: <b>' + fixed(r.expectedRaw) + '</b>. Neither reference uses shots.</p>' +
      '<div class="mp-scroll"><table><caption>Measured means and sampling uncertainty</caption>' +
      '<thead><tr><th scope="col">Quantity</th><th scope="col">Estimate</th><th scope="col">Std. error</th>' +
      '<th scope="col">Shots used</th></tr></thead><tbody>' + row('Raw baseline', r.raw) + scales +
      row(zne ? 'ZNE intercept' : 'PEC signed mean', r.mitigated) + '</tbody></table></div>' +
      '<p>' + (zne ? 'The intercept uses the two scale rows, not a third set of shots. The raw baseline is independent of scale 1.' :
        'The PEC row averages weighted trajectories; its uncertainty is not a binomial error on the final bit.') +
      ' Standard errors use the known model variance, not the observed spread. They describe sampling variability, not systematic bias or a guaranteed bound.</p>' +
      (!zne && Number.isInteger(r.positive) && Number.isInteger(r.negative)
        ? '<p>Trajectory signs before multiplying by Z: <b>' + r.positive + ' positive</b> and <b>' +
          r.negative + ' negative</b>. A negative sign is a weight, not a negative probability.</p>' : '') +
      (Number.isFinite(r.expectedMitigated)
        ? '<p>With unlimited shots at these settings, the mitigated mean approaches <b>' +
          fixed(r.expectedMitigated) + '</b>. Compare that limit with the ideal target to separate bias from shot noise.</p>' : '');
  }

  function render(root, method) {
    const c = copies[method];
    if (method !== "zne" && method !== "pec") throw new Error("Choose zne or pec.");
    if (mounted.get(root)?.method === method && mounted.get(root).form.parentNode === root) return;
    const zne = method === "zne", rates = [0, .01, .05, .1, .2];
    root.innerHTML = '<header><p class="mp-kicker">Quantum noise / ' + c.abbreviation + '</p><h3>' +
      c.title + '</h3><p>Start in |0⟩ and apply 1, 3 or 5 X gates. With no errors the final bit is 1, so ⟨Z⟩ = −1. ' +
      'Here each gate is followed by an independent X error with probability p. Readout is ideal.</p>' +
      '<p class="mp-scope">Dedicated offline model. It does not use the studio circuit, global noise settings, Aer, or real hardware.</p></header>' +
      '<section><h4>Principle</h4><p>' + c.principle + '</p><p class="mp-formula">' + c.formula + '</p></section>' +
      '<section><h4>Procedure</h4><ol>' + c.steps.map(([title, body]) =>
        '<li><strong>' + title + '.</strong> ' + body + '</li>').join('') + '</ol></section>' +
      '<form><fieldset><legend>Experiment settings</legend><div class="mp-fields">' +
      choice("depth", "Circuit depth d (X gates)", [1,3,5], 3) +
      choice("p", "Physical flip probability p", rates, .05, true) +
      (zne ? '' : choice("calibration", "Calibrated flip probability p̂", rates, .05, true)) +
      '<label>Mitigation shots N<input name="shots" type="number" min="'+(zne?2:1)+'" max="1000000" step="1" value="1000" required></label>' +
      '</div></fieldset><figure aria-label="' + (zne ? 'Noise scaling by gate folding' : 'Virtual correction branches') +
      '"></figure><button type="submit" data-mitigation-run>Run ' + (zne ? "ZNE" : "PEC") +
      '</button><span class="mp-status" role="status">No shots taken yet.</span></form>' +
      '<section data-mitigation-results hidden></section>' +
      '<section><h4>Shot cost and limitations</h4><p>' + c.cost + '</p><p>' + c.limit +
      '</p><p class="mp-prompt"><strong>Try this:</strong> ' + c.challenge + '</p></section>' +
      '<footer><h4>Sources</h4><p>The published method (links require internet; the experiment does not).</p><ul>' +
      c.sources.map(link => '<li>' + link + '</li>').join('') + '</ul></footer>';

    const form = root.querySelector("form"), figure = form.querySelector("figure");
    const results = root.querySelector("[data-mitigation-results]"), status = form.querySelector("[role=status]");
    const settings = () => {
      const field = name => Number(form.elements.namedItem(name).value);
      return {method, depth: field("depth"), p: field("p"), shots: field("shots"),
        calibration: zne ? field("p") : field("calibration")};
    };
    function invalidate() {
      figure.innerHTML = diagram(settings());
      results.hidden = true;
      results.replaceChildren();
      status.textContent = "Settings changed. Run to sample these settings.";
    }
    form.addEventListener("input", invalidate);
    form.addEventListener("change", invalidate);
    form.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (typeof Mitigation === "undefined" || typeof Mitigation.run !== "function")
          throw new Error("The offline mitigation engine is not loaded.");
        results.innerHTML = outcome(method, Mitigation.run(settings()));
        results.hidden = false;
        status.textContent = "Run complete. Estimates are shown below.";
      } catch (err) {
        results.hidden = true;
        results.replaceChildren();
        status.textContent = "No estimates available. " + err.message;
      }
    });
    figure.innerHTML = diagram(settings());
    mounted.set(root, {method, form});
  }
  return {render};
})();
if (typeof module !== "undefined" && module.exports) module.exports = MitigationPanel;
