"use strict";

// Richardson extrapolation and quasiprobability cancellation: arXiv:1612.02058.
// Digital folding: arXiv:2005.10921. Here X is its own inverse, so X folds to XXX.
const Mitigation = (() => {
  function probability(value, name) {
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw new RangeError(name + " must be a probability in [0, 1].");
  }

  function run({method, depth, p, calibration = p, shots, rng = Math.random}) {
    if (method !== "zne" && method !== "pec") throw new RangeError("Choose zne or pec.");
    if (![1, 3, 5].includes(depth)) throw new RangeError("Depth must be 1, 3 or 5.");
    probability(p, "p");
    if (method === "pec") {
      probability(calibration, "calibration");
      if (calibration === 0.5) throw new RangeError("The calibrated channel at 0.5 has no inverse.");
    }
    if (!Number.isSafeInteger(shots) || shots < 1 || shots > 1_000_000)
      throw new RangeError("Use an integer shot budget from 1 to 1,000,000.");
    if (method === "zne" && shots < 2) throw new RangeError("ZNE needs at least two shots, one per scale.");
    if (typeof rng !== "function") throw new TypeError("rng must return a uniform draw in [0, 1).");
    function draw() {
      const u = rng();
      if (!(u >= 0 && u < 1) || typeof u !== "number") throw new RangeError("rng must return a number in [0, 1).");
      return u;
    }

    const ideal = -1, attenuation = 1 - 2*p;
    const expected = gates => ideal * attenuation ** gates;
    // Var(Z) = 1 - (1-2p)^(2*gates). Avoid subtracting nearly equal values for tiny p.
    const variance = gates => -Math.expm1(2*gates*Math.log1p(-2*Math.min(p, 1-p)));
    function sampleZ(gates, budget) {
      let sum = 0;
      for (let i = 0; i < budget; i++) {
        let z = ideal; // All supported depths and fold factors are odd.
        for (let j = 0; j < gates; j++) if (draw() < p) z = -z;
        sum += z;
      }
      return {mean:sum/budget, se:Math.sqrt(variance(gates)/budget), shots:budget};
    }

    // Never reuse baseline outcomes for scale 1 or PEC noise.
    const raw = sampleZ(depth, shots), expectedRaw = expected(depth);
    const base = {method, depth, ideal, raw, expectedRaw};
    if (method === "zne") {
      const weights = [1.5, -0.5];
      const points = [1, 3].map((scale,i) => ({
        scale, ...sampleZ(scale*depth, i ? Math.floor(shots/2) : Math.ceil(shots/2)), expected:expected(scale*depth)
      }));
      const [a, b] = points;
      return {...base, points, weights, expectedMitigated:(3*a.expected-b.expected)/2,
        mitigated:{mean:(3*a.mean-b.mean)/2, se:Math.hypot(3*a.se,b.se)/2, shots}};
    }

    const inverse = 1/(1-2*calibration);
    const weights = [(1-calibration)*inverse, -calibration*inverse]; // I, X coefficients
    const gamma = Math.abs(inverse), totalWeight = gamma ** depth;
    let positive = 0, signedZ = 0;
    for (let i = 0; i < shots; i++) {
      let z = ideal, sign = 1;
      for (let j = 0; j < depth; j++) {
        if (draw() < p) z = -z;
        // Sample the inverse channel by |coefficient|/gamma. Corrections are ideal.
        const correction = draw() < calibration;
        if (correction) z = -z;
        if (weights[Number(correction)] < 0) sign = -sign;
      }
      if (sign > 0) positive++;
      signedZ += sign*z;
    }
    // For this Z observable the X correction flips both Z and the relative weight sign.
    return {...base, weights, gamma, totalWeight, positive, negative:shots-positive,
      expectedMitigated:ideal*(attenuation/(1-2*calibration))**depth,
      mitigated:{mean:totalWeight*(signedZ/shots), se:totalWeight*raw.se, shots}};
  }

  return {run};
})();
if (typeof module !== "undefined") module.exports = Mitigation;
