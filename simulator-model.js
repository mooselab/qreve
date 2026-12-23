"use strict";

const SimulatorModel = (() => {
  const engine = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const maxShots = 1_000_000;

  function measured(n, wires) {
    if (!Number.isInteger(n) || n < 1 || n > engine.MAX_QUBITS)
      throw new RangeError("Use 1 to " + engine.MAX_QUBITS + " circuit qubits.");
    if (wires === undefined) return Array.from({length:n}, (_,i) => i);
    if (!Array.isArray(wires) || !wires.length || wires.length > n || new Set(wires).size !== wires.length ||
        !Array.from(wires).every(q => Number.isInteger(q) && q >= 0 && q < n))
      throw new RangeError("Readout must list distinct measured wires in the circuit.");
    return wires;
  }

  function probabilities(probs) {
    const bins = probs?.length;
    if (!(Array.isArray(probs) || ArrayBuffer.isView(probs)) || !Number.isInteger(bins) ||
        bins < 2 || bins > 2**engine.MAX_QUBITS || (bins & (bins-1)))
      throw new RangeError("Provide one probability for each outcome of a nonempty register.");
    const p = Array.from(probs);
    if (p.some(v => !Number.isFinite(v) || v < 0)) throw new RangeError("Probabilities must be finite and nonnegative.");
    const mass = p.reduce((s,v) => s+v,0);
    if (Math.abs(mass-1) > 1e-10) throw new RangeError("Probabilities must sum to one.");
    return p.map(v => v/mass);
  }

  // wires[j] becomes bit j (weight 2^j) in the returned distribution.
  function marginal(full,wires) {
    const out = Array(2**wires.length).fill(0);
    full.forEach((p,bits) => {
      let index = 0;
      for (let j=0; j<wires.length; j++) index |= ((bits >> wires[j]) & 1) << j;
      out[index] += p;
    });
    return probabilities(out);
  }

  function distribution(n,ops,wires) {
    wires = measured(n,wires);
    const full = engine.probabilities(engine.evolve(n,ops));
    return {full,p:marginal(full,wires)};
  }
  function exact(n,ops,wires) {
    return distribution(n,ops,wires).p;
  }

  // Compare squared amplitudes before summing over unmeasured wires. Never clip the sampler.
  function displayMarginal(full,wires,gateCount) {
    const roundoff = engine.display.amplitudeRoundoff(gateCount) ** 2;
    return marginal(full.map(p => p <= roundoff ? 0 : p),wires);
  }

  function budget(shots) {
    if (!Number.isInteger(shots) || shots < 1 || shots > maxShots)
      throw new RangeError("Use 1 to 1,000,000 shots per batch.");
  }
  function randomSource(rng) {
    if (typeof rng !== "function") throw new TypeError("rng must be a function.");
    return () => {
      const u = rng();
      if (!Number.isFinite(u) || u < 0 || u >= 1) throw new RangeError("rng must return a number in [0, 1).");
      return u;
    };
  }
  function sample(probs,shots,rng=Math.random) {
    budget(shots);
    const p = probabilities(probs), draw = randomSource(rng), counts = p.map(() => 0);
    let mass = 0;
    const cumulative = p.map(v => (mass += v));
    // Make the upper endpoint exactly one, including any trailing zero bins.
    const cdf = cumulative.map(v => v/mass);
    for (let shot=0; shot<shots; shot++) {
      const u = draw();
      let lo = 0, hi = cdf.length-1;
      while (lo < hi) {
        const mid = (lo+hi) >>> 1;
        if (u < cdf[mid]) hi = mid; else lo = mid+1;
      }
      counts[lo]++;
    }
    return counts;
  }

  function readout(probs,e) {
    if (!Number.isFinite(e) || e < 0 || e > 1) throw new RangeError("Readout flip probability must be in [0, 1].");
    const p = probabilities(probs);
    return engine.readout(p,Math.log2(p.length),e,e);
  }

  // Only final, symmetric, independent readout flips are modeled. For Z on one
  // measured wire the other wires' channels sum to one, even on entangled inputs.
  function mitigate(n,ops,wires,options={}) {
    wires = measured(n,wires);
    if (!options || typeof options !== "object" || Array.isArray(options))
      throw new TypeError("Mitigation settings must be an object.");
    const {wire=wires[0],e=0.05,shots=1024,rawShots=shots,zneShots=shots,pecShots=shots,rng=Math.random} = options;
    const j = wires.indexOf(wire);
    if (j < 0) throw new RangeError("Choose a physical wire in the measured register.");
    if (!Number.isFinite(e) || e < 0 || e >= 0.5)
      throw new RangeError("Mitigation requires calibrated readout flip probability in [0, 0.5); at 0.5 the inverse is singular.");
    for (const size of [shots,rawShots,zneShots,pecShots]) budget(size);
    const draw = randomSource(rng), p = exact(n,ops,wires);
    const marginal = [0,0];
    p.forEach((v,bits) => { marginal[(bits >> j) & 1] += v; });
    const [p0,p1] = probabilities(marginal), ideal = p0-p1;
    function channel(scale) {
      // Each further application either flips a correct bit or restores a flipped bit.
      let f = 0;
      for (let k=0; k<scale; k++) f = (1-f)*e + f*(1-e);
      const plus = p0*(1-f)+p1*f, minus = p1*(1-f)+p0*f;
      return {effectiveError:f, exact:ideal*(1-2*e)**scale, sd:2*Math.sqrt(plus*minus),
        drawZ:plus <= minus ? () => draw() < plus ? 1 : -1 : () => draw() < minus ? -1 : 1};
    }
    function batch(model,count) {
      let total = 0;
      for (let k=0; k<count; k++) total += model.drawZ();
      return {estimate:total/count, se:model.sd/Math.sqrt(count), shots:count, exact:model.exact};
    }

    const baseline = channel(1), raw = batch(baseline,rawShots);
    // Quadratic Richardson weights interpolate scales 1, 3, 5 at zero.
    // The true attenuation is exponential in scale, so extrapolation can be biased.
    const weights = [15/8,-5/4,3/8];
    const points = [1,3,5].map((scale,i) => {
      const model = scale === 1 ? baseline : channel(scale);
      return {scale,effectiveError:model.effectiveError,weight:weights[i],...batch(model,zneShots)};
    });
    const weighted = field => points.reduce((s,pt) => s+pt.weight*pt[field],0);
    const zne = {estimate:weighted("estimate"), exact:weighted("exact"), shots:3*zneShots,
      se:Math.hypot(...points.map(pt => pt.weight*pt.se)), points};

    // B^-1 = gamma [(1-e) I - e X]. Draw I or X by absolute weight, then
    // multiply the corrected outcome by its sign. For Z, X flips both sign
    // and outcome. The net sample is gamma * raw Z, but we sample the QPD path.
    const gamma = 1/(1-2*e);
    let signedZ = 0, negativeSigns = 0;
    for (let k=0; k<pecShots; k++) {
      const z = baseline.drawZ(), flip = draw() < e;
      const corrected = flip ? -z : z, sign = flip ? -1 : 1;
      if (flip) negativeSigns++;
      signedZ += sign*corrected;
    }
    // These are model-based standard errors, not error bounds. Near e=1/2
    // the inverse amplifies shot noise; signed estimates must not be clipped.
    const pec = {estimate:gamma*(signedZ/pecShots), exact:ideal, shots:pecShots,
      se:gamma*baseline.sd/Math.sqrt(pecShots), gamma, negativeSigns};
    return {wire,e,ideal,raw,zne,pec,totalShots:rawShots+zne.shots+pecShots};
  }

  return {exact,distribution,displayMarginal,sample,readout,mitigate};
})();
if (typeof module !== "undefined" && module.exports) module.exports = SimulatorModel;
