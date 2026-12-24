/* One short orientation per experiment: why it matters, the first thing to do, where to look,
   what the result means, and the scientific limit of the page. Keys match the experiment
   library. `next` is the suggested change-and-verify step for circuit experiments. Keep every cell to one or two sentences.
   The site assumes no physics background: every technical word used on a page is listed
   in `uses` (or, for the circuit studio shared by all circuit pages, in `tools`) and defined
   in one plain sentence in `glossary`. On a page with a prediction,
   "What it tells you" waits for the student's run (see hold()). */
"use strict";
const LessonFrame = (() => {
  const F = (why, action, watch, means, limit, next) =>
    ({why, do:action, watch, means, limit, ...(next ? {next} : {})});
  const deutschAction = table =>
    `The built function has f(0) = ${table[0]} and f(1) = ${table[1]} (see the table). ` +
    (table === "00" ? "The oracle needs no gates; step to the last H and predict q0." : "Predict q0, step to the oracle and to the last H, then run shots.");
  const bvAction = mask =>
    `The built mask is ${mask}. ` + (mask.includes("1") ? "Predict the readout, step to the oracle, then run shots." :
      "The identity oracle needs no gates; compare “All possible queries” with “Read the hidden string”, then run shots.");
  const simonAction = period =>
    `The built period is ${period}. At the final readout, press “Inspect one recorded shot” repeatedly (it draws from the shots at this step); take more shots if several candidates remain.`;
  function simonNext(period) {
    const example = "11".padStart(period.length,"0");
    const next = period === example ? "1".padEnd(period.length,"0") : example;
    return `Change the Hidden XOR period to ${next}, press Build circuit, and predict the outcome distribution.`;
  }
  function deutschJozsaFrame(width) {
    const zero = "0".repeat(width);
    return F(
      "A promise plus interference separates two global properties of a function with one query.",
      `For the built table, predict whether ${zero} can appear on the input register. Step through the circuit, then run shots.`,
      `Watch the signs written by the oracle and the final metric P(${zero}).`,
      `Under the promise, ${zero} is certain for a constant function and impossible for a balanced one. Any nonzero result certifies balance.`,
      "Only constant or balanced functions satisfy the algorithm's promise. The builder rejects any other split of outputs.",
      width === 1 ? "Set the two outputs equal and build. Flip one output, rebuild, and compare P(0)." :
        `Press “All 0” and build a constant function. Then choose “Balanced (parity)”, rebuild, and compare P(${zero}).`);
  }
  const groverAction = targets =>
    `The built search marks ${targets}. Pause after “Phase inversion 1” and after “Inversion about the mean 1”, then run shots.`;
  const count = (n,unit) => n+" "+unit+(Number(n) === 1 ? "" : "s");
  const spin = state => "|"+(state === "-" ? "−" : state)+"⟩";
  const builtActions = {
    "controlled-not": ({bits,control}) =>
      `The built example starts in ${bits} with ${control} as control. Predict the register after one CNOT and after two.`,
    interference: ({phase}) =>
      `The built example delays one path by ${phase}°. Predict the final bit, step H → RZ → H, then run shots.`,
    "phase-kickback": ({control,target,gate,finish}) =>
      `The built example has control ${spin(control)} and target ${spin(target)}, with the final H ${finish.toLowerCase()}. Step through ${gate} and compare the arrows for q0 and q1.`,
    "quantum-walk": ({steps,start,coin}) =>
      `The built walk takes ${count(steps,"step")} from site ${start} with coin ${spin(coin)}. Predict the return probability, then check the position histogram.`,
    trotter: ({slices,time,z,initial}) =>
      `The built run uses ${count(slices,"slice")} from ${spin(initial)} with z = ${z} and t = ${time}. Note the final P(1) gap, then change only the slice count.`,
    qft: ({basis}) =>
      `The built input is ${basis} on ${basis.length} wires (q0 first). Run shots, then change one bit and compare the phase column, not the bars.`,
    "phase-estimation": ({phase,precision}) =>
      `The built phase is ${phase} with ${count(precision,"counting qubit")}. Run, then change only the counting precision and compare the peaks.`,
    shor: ({base,precision}) =>
      `The built base is ${base} with ${count(precision,"counting qubit")}. Go to the final readout and press “Inspect one recorded shot” a few times (it draws from the shots at this step).`
  };
  const frames = {
    qubit: F(
      "Every circuit manipulates amplitudes. First learn which changes to one qubit a measurement can see, and which are only bookkeeping.",
      "Keep the equator state. Turn the relative phase to 180°, then press “Multiply both amplitudes by i”.",
      "The row “Two measurement predictions”, next to the arrow and the amplitude column. The line “What just changed?” names each effect.",
      "A relative phase changes the prediction for an X measurement while Z stays 50/50. A global phase changes the column of amplitudes and no measurement at all.",
      "Exact predictions for one ideal qubit, not sampled shots. One sphere is a complete picture only for a qubit that is not entangled."),
    gates: F(
      "A gate is the smallest step of a quantum program. Reading it as a matrix acting on a column lets you check any circuit by hand.",
      "The example is H then S. Press Play: the gates run one by one, then the shots are taken. Press “Append inverse” and watch the arrow go back. Then set Qubits to 2 and drop a CX on q1 after the H: q0 controls, q1 is the target.",
      "“Column update”: matrix × input column = output column. Then the truth-table row, the two tests U†U = I and U† = U, and the histogram under the circuit.",
      "Every gate is unitary: reversible, and it keeps the column's length 1. Only some gates are Hermitian (their own inverse).",
      "One or two ideal qubits and at most 16 gates. Shots sample the final state only. A measurement is not a gate: it cannot be undone."),
    measurement: F(
      "Programs only return measurement results. Confusing repeated readings of one qubit with fresh shots is the most common beginner mistake.",
      "Measure the fresh |+⟩ in Z. Measure the same qubit twice more. Then press “Measure a fresh |+⟩” several times.",
      "The odds under “Next read of this qubit” before each click, the read record, and where the arrow lands.",
      "The first reading is random and leaves the qubit in the state it reported, so a second reading repeats it. Statistics need fresh preparations.",
      "Ideal projective measurement of one qubit. Real detectors also misreport; see Quantum noise."),
    entanglement: F(
      "Entanglement is the resource behind most algorithms, and the reason one-qubit pictures stop being enough.",
      "Build your own circuit. Compare the checkpoint before and after an interaction, then measure a selected wire.",
      "The joint amplitudes, the selected wire-versus-rest split and the conditional measurement probabilities.",
      "Two nonzero Schmidt weights certify entanglement across the selected split of a pure state. Correlation in one measurement basis alone does not.",
      "1–10 ideal qubits. The criterion applies to pure joint states, not arbitrary mixed states. Keeping a result changes conditional predictions, not a distant observer's unconditioned statistics."),
    interference: F(
      "Interference turns a phase, invisible in a histogram, into a bit you can read. Deutsch, Bernstein–Vazirani, Grover and phase estimation all end with this move.",
      builtActions.interference({phase:"180"}),
      "P(1) before and after the last H, and the relative-phase column of the joint state at step 2.",
      "The phase gate leaves P(0) and P(1) unchanged. Only after recombining does P(1) = sin²(phase/2) appear.",
      "One ideal qubit. A shot reads only 0 or 1, so shots taken at any step before the last H show no trace of the phase.",
      "Rebuild with 90° and predict P(1) before you run."),
    "controlled-not": F(
      "CNOT is the basic two-qubit gate: XOR on basis states, and the usual way to entangle two qubits.",
      builtActions["controlled-not"]({bits:"10",control:"q0"}),
      "The whole register, left to right q0 q1, at each checkpoint, not one wire.",
      "The target flips only when the control is 1, and a second CNOT restores the input: the gate is reversible.",
      "Basis-state inputs show only classical logic. A control in superposition entangles the pair, unless the target is |+⟩ or |−⟩ (see Entanglement).",
      "Switch Control wire to the other wire and predict the new output for the same input."),
    "local-purity": F(
      "A qubit can lose its coherence without any noise source: correlating it with a partner is enough. This is how decoherence works.",
      "Prepare any supported circuit, then measure a selected wire with the outcome kept or discarded.",
      "The full-register purity, each local purity, and the density matrix before and after measurement.",
      "A superposition can be pure. Ignoring a measurement outcome averages branches; unmeasured reduced states stay unchanged.",
      "1–10 qubits. Exact simulation, not purity estimation from shots. Above three qubits the joint matrix is shown as a clearly labelled submatrix.",
      "Try an unequal entangled state and compare with a product state."),
    "entanglement-check": F(
      "Can one qubit be described independently of every other wire? For a pure joint state, the Schmidt decomposition answers this without sampling measurements.",
      "Build a circuit, choose a wire and move its checkpoint. Compare an unequal entangled state with a product state, then undo the interaction.",
      "The amplitude matrix, its two singular values, the reduced density matrix and purity.",
      "A second nonzero Schmidt amplitude means this qubit is entangled with the remainder. The rest of the register may still be entangled internally when the selected qubit is separable.",
      "1-10 ideal qubits with a pure joint state, not a hardware measurement protocol. Local mixedness alone does not prove entanglement of a mixed joint state."),
    "bell-fidelity": F(
      "Quality checks compare the state you produced with the one you intended. Fidelity is that comparison, and a Z histogram cannot replace it.",
      "Build any supported circuit. Run that same circuit ideally and with a chosen noise model, basis and shot count.",
      "Exact probabilities, counts, frequencies, TVD and the worked Hellinger fidelity calculation.",
      "Distribution fidelity compares measurement probabilities. Quantum state fidelity also detects differences invisible in that basis.",
      "1–5 qubits for exact noisy density-matrix simulation. Scores use the squared fidelity convention; finite-shot values fluctuate.",
      "Keep the circuit fixed and switch from Z to X readout to expose a hidden phase error."),
    "phase-kickback": F(
      "Phase kickback is the trick inside Deutsch, Bernstein–Vazirani, Grover and phase estimation: a controlled gate can change its control.",
      builtActions["phase-kickback"]({control:"+",target:"-",gate:"CNOT",finish:"On"}),
      "Which arrow moves at the controlled gate: q0 (control) or q1 (target). Then check q0's readout with and without the final H.",
      "With the control in superposition and the target in an eigenstate, the target stays put and its eigenvalue becomes a relative phase on the control.",
      "Kickback needs a control in superposition and a target in an eigenstate whose eigenvalue is not +1. Otherwise nothing changes, only a global phase appears, the target simply changes, or the pair becomes entangled.",
      "Try controlled-T with control |+⟩ and target |1⟩ and predict the control's phase."),
    deutsch: F(
      "The smallest quantum speed-up: one oracle call answers a question that needs two classical calls.",
      deutschAction("01"),
      "The signs of the two paths in the joint state after the oracle; then q0 in the final table.",
      "q0 = 1 means f(0) ≠ f(1). The circuit learns whether the two outputs differ, never the outputs themselves.",
      "One input bit and ideal gates: the gain is one query, not a practical speed-up.",
      "Flip both outputs in the table and predict whether q0 will change before you rebuild."),
    "deutsch-jozsa": deutschJozsaFrame(3),
    bv: F(
      "One quantum query returns a whole bit string: the oracle's sign pattern is the answer, written in the Hadamard basis.",
      bvAction("101"),
      "Look for sign changes after the oracle, then read the input register, not any kickback target.",
      "Each 1 in the mask changes its input from |+⟩ to |−⟩. The final Hadamards turn those signs into the mask in one shot.",
      "One logical query with ideal gates. Noise can flip mask bits.",
      "Choose a mask of up to nine bits and compare the phase and kickback oracles. Does the input readout change?"),
    grover: F(
      "Search with a quadratic speed-up, and the standard example of amplitude amplification.",
      groverAction("11"),
      "Track the probability of measuring a marked string in the metric line. With two or three input bits, also watch the amplitude bars and their mean in the joint state.",
      "Phase inversion changes signs, not probabilities. The first inversion about the mean makes marked strings more likely: for example, one marked item among four is found with certainty after one round.",
      "Ideal gates and 2 to 6 input bits. Even if every recorded shot hits a target, that sample alone cannot prove the next shot must hit.",
      "Search for 010 among eight items. Compare Auto with 3 and 6 rounds, then try two targets: 010,101."),
    simon: F(
      "The first exponential saving in oracle calls over every classical randomized method, and the template for Shor: quantum sampling followed by classical linear algebra.",
      simonAction("101"),
      "The measured strings y and the list of candidate periods under “Inspect one recorded shot”.",
      "Each shot gives an equation y·s = 0 (mod 2) about the period, not the period. Independent equations pin it down.",
      "Needs several shots and classical post-processing. Input bits can range from 2 to 5. The two-to-one promise is assumed.",
      simonNext("101")),
    "quantum-walk": F(
      "Quantum walks power several search algorithms. They show paths interfering instead of averaging.",
      builtActions["quantum-walk"]({steps:4,start:0,coin:"0"}),
      "The position histogram and the return metric; the signs in the joint state before paths meet.",
      "Interference can change the position distribution, but it need not do so at every step. On four sites with coin |0⟩, two steps give the same distribution as a fair classical walk.",
      "An original coined walk on a small cycle. It shows interference between paths; it is not a quantum-walk search algorithm.",
      "Compare the return probability after 2, 4 and 8 steps with the same starting site and coin."),
    trotter: F(
      "Simulating a Hamiltonian by alternating simple rotations is the workhorse of quantum simulation and the idea behind QAOA layers.",
      builtActions.trotter({slices:4,time:1,z:1,initial:"+"}),
      "At the final readout, look for “Absolute P(1) gap to exact”. It shows how far the circuit's probability of measuring 1 is from the exact value.",
      "More slices eventually shrink the error: the distance to the exact state falls roughly like t²/N for N slices. With few slices it can grow: for |+⟩, z = 2, t = 2 the infidelity (1 − fidelity) is 0.26 with one slice and 0.87 with two.",
      "This comparison checks only the probability of measuring 1 on one spin. Two states can agree on that probability but have different relative phases.",
      "Compare 8 and 16 slices at the same time and predict whether the gap shrinks."),
    qft: F(
      "The Fourier transform is the engine of phase estimation and Shor. It stores its answer in phases.",
      builtActions.qft({basis:"110"}),
      "The relative-phase column of the joint state: the phase advances by a fixed step per basis index.",
      "All outcomes are equally likely. The input is encoded only in relative phases, invisible to one histogram.",
      "Counts alone cannot verify a Fourier transform. Up to 10 qubits, final swaps included.",
      "Flip the first input bit and predict the phase step between neighbouring basis states."),
    "phase-estimation": F(
      "Phase estimation turns an unknown phase into bits. It is the core of Shor and of quantum chemistry algorithms.",
      builtActions["phase-estimation"]({phase:"3/8",precision:3}),
      "The counting-register table only; the target wire just holds the eigenstate.",
      "A phase on the grid gives one certain outcome. A phase between grid points spreads over neighbours and needs more bits.",
      "The gate is a known diagonal gate and its eigenstate is prepared exactly. At most 6 counting qubits.",
      "Compare phases 3/8 and 1/3 with three counting qubits. Which one gives a single peak?"),
    shor: F(
      "Factoring by order finding is the best-known quantum algorithm. Here every step is visible on 15.",
      builtActions.shor({base:2,precision:3}),
      "The peaks of the counting register and the classical recovery text for each drawn shot.",
      "Peaks sit at multiples of 2^t/r, where t is the number of counting qubits. A measured fraction gives the order r only sometimes, and not every base gives factors.",
      "A compiled circuit for N = 15 and the listed bases only. It is not a general modular multiplier or a factoring program.",
      "Compare bases 2 and 14 and explain why the latter gives no factor."),
    "noise-compare": F(
      "Real devices are noisy. Before mitigating noise, see what it does to a distribution you can predict.",
      "The page starts with one qubit. Open “First time here?” and press “Load the guided Bell example”. Predict the histogram, then run ideal and noisy shots.",
      "With the Bell example: the outcomes the ideal circuit never produces (01 and 10), then the TVD and Hellinger fidelity cards.",
      "Both numbers compare a batch of shots with the exact ideal distribution. Even ideal shots differ from it by sampling.",
      "A teaching channel after each gate, up to 5 qubits and 128 gates; not a calibrated device. Agreement in one basis is not state fidelity."),
    "noise-channels": F(
      "Different channels destroy different information. Knowing which one you face tells you which measurement reveals it.",
      "Build H on q0 with phase damping; then build X and choose T1. Move the checkpoint slider.",
      "The ideal arrow beside the noisy arrow before the detector, then the readout frequencies.",
      "Dephasing shrinks X and Y and keeps Z. Relaxation (T1) pulls the arrow towards |0⟩: it moves Z and also shrinks X and Y. A readout error changes the record, not the state.",
      "One channel at a time: memoryless (Markovian) single-qubit noise after each gate on the wires it touches, or readout flips at the end. T1/T2 relaxation assumes zero temperature. Idle wires are unaffected."),
    zne: F(
      "Mitigation buys accuracy with extra shots instead of extra qubits. Zero-noise extrapolation is the simplest method.",
      "Keep the shared circuit. Enter scales 1, 1.5, 2.5 with a linear fit and run. Run again without changes.",
      "ZNE's distance from ideal next to the noisy shots, then the per-scale counts under “3 / How the mitigation numbers were made”.",
      "The estimate is a fit evaluated at zero noise, not a count. It can help, overshoot, or get worse from run to run.",
      "Scales multiply the model's noise rate; this is not hardware gate folding. Negative raw estimates are moved to the nearest valid probabilities (an L2 projection) before plotting."),
    pec: F(
      "Probabilistic error cancellation shows the price of removing bias: signed sampling and a wider spread of results from run to run.",
      "Run the shared circuit with depolarization. Compare PEC with ZNE at the same shot budget, then raise the noise.",
      "Each method's distance from ideal. Then open “3 / How the mitigation numbers were made” for the overhead Γ (how much signed sampling inflates the spread) and the positive and negative path counts.",
      "For a known channel the signs cancel the bias on average. A larger Γ needs more shots for the same precision.",
      "Implemented only for invertible Pauli channels and symmetric readout errors, not for T1/T2 or unknown hardware noise. It outputs estimates, not counts."),
    "bit-syndrome": F(
      "Error correction must find an error without reading the data. Parity checks on auxiliary qubits do that.",
      "The built example encodes logical |+⟩, deliberately flips q1, then writes two parities into q3 and q4. Predict those checks, step through their CNOTs, then run.",
      "Only the two check bits, left to right q3 q4. q3 checks q0 with q1; q4 checks q1 with q2.",
      "The two parities name the flipped wire, and they are the same for every logical input: the data is never read.",
      "Locates one X error; it does not correct it and it cannot see Z errors. The checks themselves are ideal.",
      "Move the flip to q2 and predict the syndrome."),
    "repetition-recovery": F(
      "Detection is half the job. This circuit also repairs the data, and shows where the repetition code stops working.",
      "The built example applies X to q0. Check P(q0=0), then try Z on q0, then X on q0 and q1.",
      "The final P(q0=0) after the input preparation is undone.",
      "One X error is repaired. A Z error or two X errors leave a logical fault that some test inputs hide.",
      "Three-qubit bit-flip code only. Passing for one input does not prove recovery for every input.",
      "Choose Z on q0 and predict the final P(q0=0) for this input."),
    "majority-voting": F(
      "Two correct labels can outvote one wrong label. Explore when this reduces the chance of a logical error.",
      "Change the independent fault probability p, then toggle faults on three wires in the separate pattern example.",
      "Compare the blue unencoded line with the red logical-error curve and the decisions for both encoded components.",
      "One fault is corrected, but two or three defeat the standard vote. The logical error probability is 3p squared minus 2p cubed.",
      "Identical independent protected faults with ideal encoding and recovery. This is an analytical model, not a general hardware threshold.",
      "Compare p = 0.1 with p = 0.8, then inspect the bit-flip or phase-flip recovery circuit."),
    "bit-repetition": F(
      "Protect one logical qubit from a bit flip without reading its unknown amplitudes.",
      "The built example injects X on q1. Follow encoding, two parity checks, recovery and the final test. Then toggle a different error slot.",
      "The q3 q4 syndrome and the separate q0 recovery-test result from the same shots.",
      "A single X gives an error record but the recovered input still passes. A Z or multiple X errors can leave a logical fault.",
      "Three data qubits, two check qubits and ideal operations. Recovery is coherent; this is not a dynamic hardware circuit.",
      "Add an X on a second data wire and test whether your selected input still passes."),
    "shor-code": F(
      "A useful code must handle bit and phase damage together. Combine the two repetition encodings rather than merely detect an alarm.",
      "The built example injects X and Z on q4. Follow the three inner recoveries and the outer recovery, then run ideal shots.",
      "The three blocks, their leaders q0 q3 q6, and the final q0 test after inverse preparation.",
      "The inner codes repair bit damage within blocks; the outer code repairs relative-phase damage across blocks. One X and one Z can be repaired together.",
      "Nine data qubits and ideal coherent recovery. Arbitrary multiple errors are not guaranteed correctable; one passing input is not a universal test.",
      "Move Z to q7 while keeping X on q4. Then try two Z errors in different blocks and compare the test."),
    "phase-repetition": F(
      "A phase flip has no classical counterpart. The same repetition idea works after a change of basis.",
      "The built example applies Z to q1. Predict the syndrome and run. Then put Z on two wires, and try an X.",
      "The syndrome q3 q4 and, separately, the recovery metric P(q0=0).",
      "Checks in the X basis locate one Z error. Two Z errors imitate the complementary one; X errors pass unseen.",
      "Corrects a single Z only, with ideal auxiliary qubits. Three wires, not Shor's nine-qubit code.",
      "Apply Z to q0+q1 and predict which single error the syndrome will blame."),
    "four-qubit-detection": F(
      "A real code must watch for X and Z errors together. The [[4,2,2]] code is the smallest that detects both.",
      "The built example applies X and Z to q0. Remove the Z, move the X to another wire, then try X on q0+q1.",
      "The two alarm bits, left to right q4 q5.",
      "Any single-wire Pauli error raises an alarm. The alarm does not say which wire, and a two-wire error can pass.",
      "A detecting code: it neither locates nor corrects. An ideal teaching circuit, not a fault-tolerant protocol.",
      "Apply X to q0+q1 with no Z and predict the syndrome."),
    mutation: F(
      "Mutation testing evaluates your tests: deliberately edit a circuit, then ask whether the same tests detect the edit.",
      "Keep the original circuit, generate one changed copy, choose inputs and a final-output comparison rule, then run the tests. Try a replacement gate with the same number of wires, or change a rotation angle.",
      "The changed gates, the selected test rule, each input's result, and the final killed / survived verdict.",
      "Killed means a test noticed this change. Survived means these tests did not; it is not proof that the change is equivalent.",
      "One mutant at a time, using exact simulation. Assertions and QMon can support detection; debugging investigates deviations. They are not limited to mutation experiments."),
    assertions: F(
      "A classical assert reads a variable. A quantum check has to measure, so each check trades what it can see against its cost and against how much it disturbs the state.",
      "Go from top to bottom. Step 1: pick a method and read why it works and how it is done. Step 2: load its example. Step 3: run the check. Step 4: read the result. Then try the case the check misses and the clean control.",
      "Step 1: principle, procedure and the sketch of the check circuit. Step 4: the check as code with PASSED or FAILED, the verdict, and three questions: what was checked, what it could miss, what reading did to the state.",
      "A check answers one question about one input. “Not flagged” can be a blind spot, too few shots, or a correct program.",
      "Simplified versions of three assertion families on ideal circuits. The projection example reads the whole decoded word, which a projector-based assertion need not do."),
    qmon: F(
      "Inspect a mid-circuit qubit without replacing the candidate's behavior with the expected behavior. QMon follows each of its two reads with reset and replay of the candidate's causal cone.",
      "Build your reference and candidate circuits, then click Path trace. Next scan gate computes the Schmidt test for that gate's operands; select an eligible point to highlight its causal cone on the same circuit figure.",
      "Read the scan result and highlighted cone, then click Reconstruct candidate to reveal its complete measure-reset-replay circuit. Run QMon and assertions to compare all four methods in one result table.",
      "Read 1 checks incoming Z probabilities. Read 2 checks overlap with the expected pure state after the first replay; its basis is not always X.",
      "Each scan step computes new results; unscanned gates have no result yet, and one monitor is expanded at a time. 1-4 program qubits, ideal simulation; preservation requires actual separability and matched replay, which a faulty candidate can violate."),
    debugging: F(
      "An incorrect gate or gate parameter can make the circuit's state deviate from the expected state. Compare the intended circuit and the circuit being checked after each gate to locate the first deviation.",
      "Run both circuits on the same input. Inspect the step before the first mismatch, compare that instruction, then inspect both resulting states. For aligned circuits, replace only the mismatching candidate gate and retrace.",
      "The diagnosis, visible expected and actual statevectors, probabilities, and the instruction-by-instruction trace table. A correction must be followed by a new trace.",
      "A fault can change the state several gates before any Z histogram shows it. The first state difference is where to look.",
      "Uses exact simulator states, which hardware does not give you. Aligning by gate index can mislead for different decompositions."),
    testing: F(
      "This test compares the FINAL measurement distributions of two complete circuits on the same inputs. It does not check intermediate gates.",
      "Build the circuits, choose inputs and a final measurement basis, then run. TVD compares the expected final probabilities with the actual final probabilities. Full-state fidelity is a separate optional rule.",
      "For each input: final probabilities, TVD and PASS / FAIL under the selected rule. These are exact probabilities, not sampled frequencies.",
      "Matching final probabilities means this test found no difference in the chosen basis and inputs. A different basis or input may expose a difference; this is not a proof of circuit equivalence.",
      "The 10^-9 tolerance allows numerical roundoff only. Finite-shot testing needs a statistical tolerance; see Statistical assertions."),
    qbridge: F(
      "Noise can make a correct quantum program fail a distribution test. QBridge learns to estimate the tested circuit's ideal distribution without replacing a real programming fault with the intended answer.",
      "Build a circuit, click Run ideal shots, then select Outcome t to inspect its observation features. Click a node or an edge in the dependency graph to inspect its feature vector.",
      "The selected outcome's counts, frequency, log odds and shot scale; node and edge features; then the prediction overview and single QBridge paper reference.",
      "Circuit structure, backend calibration and noisy observations jointly inform a deployed learned estimate; this demonstration uses ideal shots to explain the inputs. Denoising quality and program correctness are different questions.",
      "An interactive feature demonstration: no trained weights, model inference or corrected histogram. Shots are ideal, and the logical graph is not a backend-transpiled graph."),
    performance: F(
      "Evaluate your own circuit in ideal and noisy environments. Keep the gates fixed and calculate how its states and measurement distributions differ.",
      "Select a gate to follow the state and density-matrix calculation at that checkpoint. Set the noise, basis and shots, then run the full-circuit comparison and benchmark separately.",
      "The selected-gate calculation, outcome counts, every term in the fidelity sum, and seven measured timing rounds with their median. Advanced program-version comparison remains optional.",
      "A matching Z histogram does not imply a matching quantum state. State fidelity uses amplitudes and phases; distribution fidelity uses one basis's probabilities.",
      "The timer includes browser-side circuit preparation, probability calculation and sampling. It excludes rendering, backend transpilation, queueing and QPU execution. It does not measure hardware noise."),
    "bell-mutation": F(
      "Mutation testing asks whether your tests would notice a bug. Two oracles can disagree about the same mutant.",
      "Open the regression tests. Run them with the phase-flip mutant, then with the global-phase mutant.",
      "PASS or FAIL for the Z-distribution test against the state test.",
      "The phase mutant survives the histogram test and is killed by the state test. The global-phase mutant is equivalent and should survive.",
      "Exact ideal comparison on the listed inputs. A surviving mutant may be equivalent rather than a missing test.",
      "Choose “Omit the CNOT” and predict whether the Z-distribution test catches it."),
    "ancilla-cleanup": F(
      "Subroutines borrow work qubits. Returning them dirty breaks later code even when the data looks right.",
      "The built circuit omits the cleanup. Go to the final step and check the assertion P(**1) = 0 (q0 q1 q2). Then build the repaired version.",
      "The data histogram, which does not change, against the work-wire assertion.",
      "The two versions agree only in the Z readout. Without cleanup the work wire stays entangled with the data, which lose their coherence: read in X, the two data bits agree only half the time instead of always. A postcondition on the work wire catches it.",
      "The assertion uses the exact logical state at one step, not sampled shots.",
      "Build “Restore the work wire”, which uncomputes q2, and predict the assertion result."),
    "vqe-energy": F(
      "A variational algorithm scores a trial state by an expectation value. This page evaluates one score by hand.",
      "The built example measures Z at a 60° trial angle. Read the energy, then move the angle towards 180°.",
      "The metric “Expected energy” at the final step.",
      "The energy is the average of the eigenvalues weighted by outcome probabilities. Lowering it steers the state to the ground state.",
      "One manual evaluation with exact probabilities: no optimizer and no shot noise.",
      "Change the Hamiltonian to X and predict which angle gives the lowest energy."),
    "qaoa-maxcut": F(
      "QAOA writes an optimization problem as alternating problem and mixer layers. One edge shows every part.",
      "The built angles are γ = 90°, β = 22.5°. Compare the expected cut before and after the mixer; then flip the sign of β.",
      "The expected-cut metric at step 5 (end of the problem layer) and at step 7 (end of the mixer).",
      "The problem layer only writes phases, so the cut stays 1/2. The mixer turns those phases into probability on 01 and 10.",
      "One evaluation at fixed angles on one edge: no optimizer and no noise.",
      "Set β to −22.5° and predict the expected cut."),
    "qubo-ising": F(
      "Binary optimization chooses yes/no decisions to minimize a cost or maximize a reward. QUBO and Ising are two equivalent ways to write that score, not two different optimization algorithms.",
      "In section 04, choose the number of devices. Press “Next assignment” twice to compare two channel assignments, then “Run to completion” to find the best ones.",
      "Add the fixed weights of the solid blue edges in the graph. The QUBO and Ising energies both equal the negative of that sum, so the largest cut gives the lowest energy.",
      "Replacing each bit x by (1-z)/2 changes the coefficients but not the score of any assignment. Keep the constant offset when comparing energies.",
      "Exact enumeration of a small classical objective. No quantum optimizer or shot sampling runs on this page; VQE and QAOA show the next steps."),
    "train-vqe": F(
      "An ansatz is a chosen circuit structure with adjustable angles: it defines the family of trial states VQE can search. Choosing that structure is different from optimizing its angles.",
      "Move the angle slider in the ansatz example, then press Next iteration in the experiment below. Choose Entangled spin pair, then Repeated layers: 2 total, then Repeated layers: 3 total. Changing structure restarts training.",
      "Problem → objective function → circuit just above Next iteration, the angle count under the selects, and the energy against the exact ground energy.",
      "The Hamiltonian sets the energy to minimize and its measurements; the trial circuit sets which states can be reached. Updates change only angles, and the energy approaches the ground energy from above.",
      "Exact noiseless expectation values with finite differences and backtracking, not noisy hardware. More angles do not guarantee a lower energy; too few cannot reach it, and the optimizer can stop in a local minimum."),
    "train-qaoa": F(
      "Watch an optimizer change only the angles while the circuit structure stays fixed, and see what extra layers buy.",
      "On the one-edge cut at p = 1, press “Next iteration” once and compare the angles in the gate ledger. Then choose “Cut a square” and compare p = 1 with p = 2.",
      "Problem → objective function → circuit just above Next iteration, the angle count 2 × p, the expected cut against the exact maximum, and the block-by-block change in probability.",
      "The problem data define the score C and the cost gates; p sets the depth and the number of angles. An update changes γ and β, never the gates. More layers do not guarantee a better result after a few updates.",
      "Exact noiseless expectation values and a brute-force reference on small instances (at most 6 variables, p up to 6). Not hardware training; the optimizer can stop at a local optimum."),
    "angle-feature": F(
      "Start with measured parcel mass in kg, not an angle. A chosen encoding makes that raw data affect a quantum state.",
      "Build 2.5 kg and 7.5 kg with Z readout, then compare them with X readout. Keep the same chosen 0-10 kg scale.",
      "The probabilities of detector bits 0 and 1, and their signed difference. No routing label is predicted yet.",
      "The designer maps mass to radians. Z readout separates 2.5 kg and 7.5 kg; X readout gives the same feature for both.",
      "One scalar, one qubit, no learned weights. Exact probabilities and separate shot samples. This toy has no claimed quantum advantage.",
      "Change the mass from 2.5 kg to 7.5 kg, then change only the readout axis. Which feature still distinguishes them?"),
    "overlap-kernel": F(
      "A kernel compares two encoded parcels. These similarities become the inputs to a later classical model.",
      "Compare a 7.5 kg query with a 2.5 kg reference. Then add 1 kg to each, keeping both inside 0-10 kg.",
      "The final probability of bit 0, or its frequency across shots. Zero means return to the starting state, not light.",
      "The squared overlap is the probability of measuring 0 after undoing the reference rotation. Identical masses give an overlap of 1.",
      "One qubit, no labels or fitted weights. This is a similarity, not a class probability, and not evidence of quantum advantage.",
      "Compare 8.5 kg with 3.5 kg. Predict the kernel before running the new pair."),
    "variational-classifier": F(
      "Separate inference from training: one parcel's mass and a fixed shared model weight produce one routing prediction.",
      "Use 2.5 kg and weight zero radians. Keep the weight fixed for 7.5 kg; then change only the weight, not the mass.",
      "The final heavy-route score, the probability of bit 1, against the one-half threshold. One bit alone is not the model's decision.",
      "Encoding and weight rotations add. A shared weight changes predictions for all parcels; a known label lets us check a prediction.",
      "One forward pass, no training set or fitting. A score of exactly 1/2 counts as class 1 (heavy). The next page trains shared weights; no quantum advantage is claimed.",
      "For 2.5 kg, set Shared model weight (radians) to 1.5708 (about π/2). Click Build circuit, then Go to final readout. Does the predicted route match the known light label?"),
    "train-classifier": F(
      "Now use known parcel labels to fit shared circuit weights: measure mass, encode it, predict, compare with the label, then update.",
      "Advance one iteration and inspect the weight update. Compare the labelled training parcels with the separate held-out parcels.",
      "The average squared prediction error and the training and held-out tables. Mass stays in kg; circuit weights use radians.",
      "The optimizer changes shared weights to reduce training loss. Held-out examples test predictions on masses not used for those updates.",
      "Tiny labelled data and exact probabilities, not noisy hardware or evidence of quantum advantage. Zero loss is a lower bound, not a promised outcome."),
    "train-kernel": F(
      "Take the parcel similarities from the comparison lesson and fit a classical prediction rule to their known labels.",
      "Advance one iteration and check which numbers changed. Inspect the overlap circuit at two different iterations.",
      "The fitted classical coefficients change; the table of parcel similarities and its encoding circuits stay fixed.",
      "The Gram matrix stores squared overlaps between training parcels. Learning reweights these similarities, not the quantum gates.",
      "Scores are not probabilities; this is not a support vector machine. Exact overlaps, no shot noise and no claimed quantum advantage."),
    builder: F(
      "An empty workspace to test your own idea with the same instruments as the lessons.",
      "Drag H from the gate palette onto q0, then drop CX on q1: q0 controls, q1 is the target. Run shots to inspect the measured outcomes.",
      "The joint-state amplitudes, each wire's arrow length, then the final counts.",
      "Compare the measured frequencies with the probabilities calculated by the ideal simulator.",
      "Ideal statevector simulation of at most 10 qubits: no noise and no measurement in the middle of a circuit.",
      "Add one gate, run again and compare the results.")
  };
  const imported = F(
    "Inspect a circuit written elsewhere with the same state and sampling instruments as the lessons.",
    "Step through the gates, then run shots to inspect the final readout.",
    "The joint-state amplitudes, each wire's arrow length, then the final counts.",
    "Compare the measured frequencies with the probabilities calculated by the ideal simulator.",
    "Ideal statevector simulation of at most 10 qubits: no noise and no measurement in the middle of a circuit.",
    "Edit one gate, run again and compare the results.");
  const glossary = {
    "qubit":"The quantum version of a bit. Reading it gives 0 or 1; before that it is described by two amplitudes.",
    "amplitude":"A number, possibly negative or complex, attached to each possible outcome. Its squared size is the probability of that outcome.",
    "computational basis":"The definite outcomes a standard measurement can return: the bit strings 00…0 to 11…1. Also called the Z basis.",
    "superposition":"A state in which more than one outcome has a nonzero amplitude.",
    "relative phase":"The angle between two amplitudes. It leaves the 0/1 probabilities of a Z measurement unchanged, but it changes X and Y predictions and whether amplitudes later add or cancel.",
    "global phase":"The same factor of size 1, such as −1 or i, on every amplitude. No measurement can detect it.",
    "interference":"Amplitudes that arrive at the same outcome add or cancel according to their signs.",
    "measurement":"Reading a qubit. The answer is random with the predicted probabilities, and the qubit is left in the state that was read.",
    "shot":"One fresh run: prepare the circuit, execute it, measure every wire once. Counts come from many shots.",
    "Bloch sphere":"A picture of one qubit as an arrow in a ball: up is 0, down is 1. A shorter arrow means a less definite (mixed) state.",
    "reduced state":"The description of one wire when all the other wires are ignored.",
    "purity":"A number, Tr(ρ²) for the density matrix ρ, that is 1 for a pure state, smaller for a mixture, and 1/2 for a completely mixed qubit.",
    "Schmidt amplitude":"One of two numbers that describe how a wire is linked to the rest of a pure state. If the second is zero, the wire is not entangled with the rest.",
    "purification":"A pure state of a larger system whose part, taken alone, is the given mixed state.",
    "mixed state":"A state that is not a single ket: a random mixture of states, or one part of an entangled whole. Its arrow is shorter than 1.",
    "maximally mixed":"The most uncertain state of a qubit: every measurement axis gives 50/50, and its Bloch arrow has length 0.",
    "entanglement":"A joint state that cannot be written as one separate state per qubit, nor as a random mixture of such product states.",
    "product state":"A joint state made of one separate state per qubit, such as |1⟩⊗|+⟩. Reading one qubit then tells nothing about the others.",
    "Bell pair":"Two qubits in the entangled state (|00⟩ + |11⟩)/√2. Each reads 0 or 1 at random, but in Z the two always agree.",
    "ket":"The notation |…⟩ for a quantum state, such as |0⟩, |01⟩ or |ψ⟩. Displayed multiwire labels read q0, q1, ... from left to right; |01⟩ means q0 = 0 and q1 = 1.",
    "statevector":"The list of all amplitudes of a register, one per bit string: 2ⁿ numbers for n qubits. It describes an ideal state completely.",
    "density matrix":"A table ρ of numbers that describes any state, pure or mixed. Its diagonal holds the probabilities of the bit strings.",
    "gate":"One reversible step of a circuit, described by a matrix.",
    "unitary":"The kind of matrix every gate must be: it can always be undone and keeps the total probability equal to 1.",
    "Hermitian":"A matrix equal to its own conjugate transpose. Measurable quantities such as energy are Hermitian.",
    "Pauli operators":"The gates X (bit flip), Z (phase flip) and Y (both at once), plus doing nothing (I). Errors, noise and energy terms are written with them.",
    "Toffoli gate":"The CCX gate: it flips its target only when both controls are 1. It can take a majority vote without a measurement.",
    "projector":"An operation that keeps the part of a state inside a chosen set of states and removes the rest. A projective measurement uses one per outcome.",
    "oracle":"A black-box gate that encodes the problem. An algorithm may call it but not look inside.",
    "phase kickback":"A controlled gate that leaves its target unchanged and changes the phase of its control instead.",
    "eigenstate":"A state that a gate only multiplies by a number, called its eigenvalue.",
    "eigenvalue":"The number by which a gate or a measurable quantity multiplies one of its eigenstates. Measuring the quantity always gives one of its eigenvalues.",
    "singular value":"A nonnegative number that tells how much a matrix stretches or shrinks a vector along one of its special input directions.",
    "conjugate transpose":"Swap the rows and columns of a matrix and reverse the sign of the imaginary part of every entry.",
    "orthonormal":"Vectors of length 1 that are perpendicular to one another: the overlap of any two different vectors is 0.",
    "GHZ state":"An entangled superposition of all zeros and all ones with equal amplitudes, for example three qubits that give either 000 or 111 when measured in Z.",
    "readout register":"The wires that are measured to give the answer. Work wires are not part of it.",
    "ancilla":"An extra helper qubit, also called a work wire or auxiliary qubit. It holds an intermediate result and must end in |0⟩ before reuse.",
    "uncompute":"Run the gates that wrote to a work wire again in reverse order, so that the wire returns to |0⟩ once its result has been used.",
    "XOR":"Exclusive OR, written ⊕: add two bits without carrying, so 0 ⊕ 0 = 1 ⊕ 1 = 0 and 0 ⊕ 1 = 1 ⊕ 0 = 1. For bit strings, apply it position by position: 110 ⊕ 011 = 101.",
    "dot product (mod 2)":"For bit strings y and s, count the positions where both have a 1. The parity is 0 if this count is even and 1 if it is odd. Example: 110 · 011 = 1.",
    "period":"The spacing after which a function repeats its values. In Simon's problem it is the bit string s with f(x) = f(x ⊕ s).",
    "modulo":"Keeping only the remainder after a division: 17 mod 15 = 2. In arithmetic modulo 2, 1 + 1 = 0.",
    "order":"In Shor's algorithm, the smallest positive integer \\(r\\) with \\(a^r \\bmod N = 1\\) for the chosen base \\(a\\). An even order often reveals a factor of \\(N\\).",
    "gcd":"Greatest common divisor: the largest whole number that divides two numbers, for example gcd(3, 15) = 3.",
    "TVD":"Total variation distance between two distributions: 0 when they are identical, 1 when they share no outcome.",
    "Hellinger fidelity":"A similarity score between two distributions: 1 when they are identical, 0 when they share no outcome.",
    "fidelity":"How close two states are: 1 if equal, 0 if perfectly distinguishable. This site reports the squared overlap |⟨a|b⟩|². Some textbooks call |⟨a|b⟩| itself the fidelity.",
    "noise channel":"A model of an unwanted change to a qubit, such as losing its phase or its energy.",
    "Markovian":"Memoryless: the noise after each gate depends only on the state at that moment, not on what happened earlier.",
    "T1 and T2":"T1 is the typical time for a qubit to lose energy (1 decays to 0). T2 is the typical time for it to lose its phase.",
    "depolarization":"With probability p, replace the qubit by a completely random state that gives both outcomes equally often in any basis.",
    "phase damping":"Noise that weakens interference by reducing the off-diagonal entries of the density matrix without changing the Z probabilities.",
    "random phase flip":"With probability p, apply a Z gate: this reverses the sign of the amplitude of 1 without changing the Z probabilities.",
    "classical readout flip":"The detector records the wrong bit, 0 as 1 or 1 as 0, with probability p; the state before measurement is unchanged.",
    "decoherence":"The loss of a qubit's phase information to its surroundings.",
    "error mitigation":"Combining many noisy runs to estimate the noiseless result. It does not repair individual shots.",
    "shot noise":"The random scatter of counts and frequencies that comes from using a finite number of shots. More shots shrink it.",
    "bias":"A systematic error: the average result sits away from the ideal value, and more shots do not remove the offset.",
    "L2 projection":"Replacing an estimate that has negative entries by the closest valid probability distribution, measured by straight-line (L2) distance.",
    "QPD":"Quasi-probability decomposition: writing the inverse of a known noise channel as a mix of runnable operations with positive and negative weights.",
    "overhead Γ":"The sum of the sizes of the QPD weights. Signed sampling can make results up to Γ times more spread out, so it can need up to Γ² times more shots.",
    "parity check":"A measurement of whether qubits agree, without reading their values.",
    "syndrome":"The results of the parity checks. It points to an error without revealing the stored data.",
    "logical qubit":"One protected qubit of information, stored across several physical qubits.",
    "assertion":"A check placed in a program that must hold if the program is correct.",
    "postcondition":"A condition that must hold when a subroutine ends, such as “the work wire is back to 0”.",
    "tolerance":"The largest difference a check accepts as sampling noise or rounding. A larger gap makes the check fail.",
    "false alarm":"A check that fails although the program is correct, for example because an unlucky sample fell outside the tolerance.",
    "p-value":"If the reference is right, the chance of a count at least as unusual as the one observed. A small value is evidence against the reference prediction.",
    "binomial test":"Compares the number of ones in independent shots with the counts expected from a fixed reference probability. A two-sided test checks for too many or too few ones.",
    "significance level":"The chosen upper limit on the chance of a false alarm in one test. At 0.05, a matching candidate is flagged by chance in at most 5% of runs.",
    "Bloch vector":"The X, Y and Z coordinates of a qubit's arrow in the Bloch sphere. Length 1 means a pure state; shorter arrows describe mixed states.",
    "test oracle":"The rule that decides whether a test passed, for example equal histograms or equal states.",
    "mutation":"A small deliberate change to a program, made to see whether the tests notice it.",
    "equivalent transformation":"A rewrite of a circuit that must not change what it computes.",
    "width and depth":"Width is the number of qubits. Depth is the number of time steps, where gates on different qubits may share a step.",
    "Hamiltonian":"The matrix that represents a system's energy. Its smallest eigenvalue is the ground energy.",
    "expectation value":"The average value the state predicts for a measured quantity. Averaging the results of many shots estimates it.",
    "ansatz":"A circuit with adjustable angles, used as a family of trial states.",
    "objective":"The number an optimizer tries to make as small, or as large, as possible.",
    "gradient":"The list of slopes of the objective, one per adjustable parameter. It points where the objective rises fastest.",
    "learning rate":"How far one update moves the parameters in the direction the gradient sets. Too large overshoots; too small learns slowly.",
    "finite differences":"Estimating a slope from two nearby evaluations: (f(θ + h) − f(θ − h)) / (2h) for a small step h.",
    "backtracking":"If a proposed update does not improve the objective enough, halve the step and try again.",
    "QUBO":"A yes/no optimization problem whose score has only single-variable and pair terms.",
    "mixer":"The QAOA layer of X rotations that moves probability between bit strings. The cost layer alone only changes phases.",
    "NISQ":"Noisy intermediate-scale quantum: devices with tens to a few hundred noisy qubits that run without full error correction.",
    "encoding":"A chosen rule for turning raw data into a quantum state. Here mass in kg is scaled by a chosen 10 kg range, then multiplied by pi to set a rotation in radians; the mass is not an angle.",
    "kernel":"A similarity between two inputs. Here it is their encoded states' squared overlap: 1 for identical states, 0 for orthogonal states. It is not a class probability.",
    "Gram matrix":"The table of kernel similarities between every pair of training parcels. It stays fixed while a classical model learns coefficients on top of it.",
    "Brier loss":"The squared difference between a class-1 probability and a known 0/1 label, averaged over examples. Zero means confident, correct predictions; one measured bit is not a probability.",
    "held-out data":"Labelled examples kept out of training. Scoring them checks how well the model predicts labels for new inputs."
  };
  const uses = {
    qubit:["qubit","amplitude","computational basis","relative phase","global phase","Bloch sphere","ket","statevector","density matrix"],
    gates:["gate","unitary","Hermitian","amplitude","shot","ket","projector"],
    measurement:["measurement","shot","computational basis","superposition","ket","projector"],
    entanglement:["entanglement","reduced state","ket","product state"],
    interference:["interference","relative phase","superposition"],
    "controlled-not":["gate","computational basis","entanglement","product state"],
    "local-purity":["decoherence","reduced state","purity","mixed state","purification","density matrix"],
    "bell-fidelity":["fidelity","relative phase","density matrix","noise channel","T1 and T2","depolarization","phase damping","random phase flip","classical readout flip"],
    "phase-kickback":["superposition","phase kickback","eigenstate","eigenvalue","relative phase","global phase","oracle","interference"],
    deutsch:["oracle","phase kickback","interference","readout register"],
    "deutsch-jozsa":["oracle","interference","readout register","ancilla"],
    bv:["oracle","XOR","dot product (mod 2)","phase kickback","readout register","interference"],
    grover:["oracle","amplitude","relative phase","readout register","ancilla","interference"],
    simon:["oracle","XOR","dot product (mod 2)","period","readout register","shot","modulo","interference"],
    "quantum-walk":["interference","superposition","readout register"],
    trotter:["Hamiltonian","eigenvalue","gate","expectation value","fidelity"],
    qft:["relative phase","amplitude","computational basis","interference"],
    "phase-estimation":["eigenstate","relative phase","readout register","oracle","interference"],
    shor:["period","order","modulo","gcd","readout register","ancilla","shot","oracle","interference"],
    "noise-compare":["noise channel","shot","TVD","Hellinger fidelity","Bell pair","density matrix","maximally mixed"],
    "noise-channels":["noise channel","T1 and T2","decoherence","Bloch sphere","Markovian","density matrix","maximally mixed"],
    zne:["error mitigation","noise channel","shot","shot noise","bias","TVD","L2 projection","density matrix"],
    pec:["error mitigation","noise channel","shot","bias","shot noise","TVD","QPD","overhead Γ","Pauli operators","L2 projection"],
    "bit-syndrome":["parity check","syndrome","logical qubit","ancilla"],
    "repetition-recovery":["logical qubit","parity check","syndrome","Toffoli gate"],
    "majority-voting":["logical qubit","parity check","syndrome","Toffoli gate"],
    "bit-repetition":["logical qubit","parity check","syndrome","ancilla","Toffoli gate"],
    "shor-code":["logical qubit","relative phase","parity check","syndrome","Toffoli gate","Pauli operators"],
    "phase-repetition":["relative phase","eigenstate","parity check","syndrome","logical qubit","ancilla"],
    "four-qubit-detection":["syndrome","parity check","logical qubit","Pauli operators","ancilla"],
    mutation:["mutation","test oracle","equivalent transformation","TVD"],
    assertions:["assertion","measurement","shot","fidelity","projector","ancilla","tolerance","false alarm","Bell pair","mixed state"],
    debugging:["fidelity","TVD","computational basis","Bloch vector","global phase"],
    qmon:["Schmidt amplitude","purity","fidelity","computational basis","p-value","binomial test","significance level","ancilla","Bloch vector"],
    "entanglement-check":["Schmidt amplitude","purity","entanglement","statevector","eigenvalue","singular value","conjugate transpose","orthonormal","GHZ state"],
    qbridge:["noise channel","shot","TVD","bias"],
    testing:["test oracle","mutation","equivalent transformation","superposition","tolerance"],
    performance:["width and depth","fidelity","shot","statevector","T1 and T2","noise channel","depolarization","phase damping","random phase flip","classical readout flip"],
    "bell-mutation":["mutation","test oracle","global phase","Bell pair","tolerance"],
    "ancilla-cleanup":["assertion","readout register","entanglement","ancilla","uncompute","postcondition","expectation value"],
    "vqe-energy":["Hamiltonian","expectation value","ansatz","eigenvalue"],
    "qaoa-maxcut":["objective","relative phase","expectation value","mixer"],
    "qubo-ising":["QUBO","objective","Hamiltonian","Pauli operators"],
    "train-vqe":["ansatz","Hamiltonian","eigenvalue","Pauli operators","expectation value","objective","gradient","learning rate","finite differences","backtracking"],
    "train-qaoa":["QUBO","objective","Hamiltonian","expectation value","mixer","NISQ","gradient","learning rate","finite differences","backtracking"],
    "angle-feature":["encoding","amplitude","Bloch sphere"],
    "overlap-kernel":["kernel","encoding","shot"],
    "variational-classifier":["encoding","gate","shot"],
    "train-classifier":["objective","encoding","Brier loss","held-out data","gradient","learning rate","finite differences","backtracking"],
    "train-kernel":["kernel","encoding","objective","Gram matrix","held-out data","gradient","learning rate"],
    builder:["gate","readout register","product state"]
  };
  // The circuit studio shows these words on circuit pages: the joint state and its amplitude bars,
  // the shots, the sphere card, the wire reading, the step note and the density matrix. Circuit pages
  // define them in a second group, below the page's own words (a page word is not repeated).
  const tools = ["ket","statevector","amplitude","relative phase","global phase","computational basis","shot",
    "Bloch sphere","reduced state","purity","maximally mixed","entanglement","TVD","density matrix","tolerance","fidelity","Schmidt amplitude"];
  const own = key => uses[key] || uses.builder;
  const terms = key => own(key).map(word => [word,glossary[word]]);
  const toolTerms = key => tools.filter(word => !own(key).includes(word)).map(word => [word,glossary[word]]);
  const labels = [["why","Why learn this"],["do","Do this first"],["watch","Where to look"],["means","What it tells you"]];
  const HELD = "Shown after you run this circuit; compare the explanation with the measured results.";
  function get(key, lesson) {
    const frame = Object.hasOwn(frames, key) ? frames[key] : imported;
    if (!lesson) return frame;
    // A circuit opened with "Inspect circuit" does not have the controls of its training page.
    if (lesson.parentLab) return {...frame,
      do:"Step through the gates to see how this iteration's angles build the state, then run shots. “Return to iteration history” takes you back to training.",
      watch:"The angle on each gate, the probabilities after the last gate, and the counts from your shots.",
      next:"Switch to Edit, choose RY and set Radians. Place the gate at the end of q0 and run again."};
    if (key === "overlap-kernel" && lesson.overlapMeaning) return {...frame, means:lesson.overlapMeaning};
    // Use the built circuit, not the unsubmitted values in the designer.
    if (Object.hasOwn(builtActions,key) && lesson.design?.fields) {
      const values = Object.fromEntries(lesson.design.fields.map(f => [f.key,f.value]));
      return {...frame, do:builtActions[key](values)};
    }
    if (key === "deutsch") return {...frame, do:deutschAction(lesson.input.value)};
    if (key === "bv") return {...frame, do:bvAction(lesson.input.value)};
    if (key === "simon") {
      const period = lesson.design.fields.find(f => f.key === "period").value;
      return {...frame, do:simonAction(period), next:simonNext(period)};
    }
    if (key === "deutsch-jozsa") return deutschJozsaFrame(lesson.readout.length);
    if (key !== "grover") return frame;
    // The built input can also come from a link, with spaces around the commas.
    const targets = lesson.input.value.split(",").map(word => word.trim());
    if (lesson.stages.length > 1) return {...frame, do:groverAction(targets.join(", "))};
    return {...frame,
      do:`Target${targets.length === 1 ? "" : "s"}: ${targets.join(", ")}. With 0 rounds, pause at “${lesson.stages[0].title}” and run shots for a baseline.`,
      watch:"Compare the exact address probabilities with the recorded counts in “Run this circuit”.",
      means:"With no oracle call, every address is equally likely. Differences in the counts come from sampling."};
  }
  let preference = null;
  // `circuit` is true when the page shows the circuit studio: its words are defined too.
  function render(host, key, circuit, lesson) {
    const frame = get(key, lesson), doc = host.ownerDocument;
    const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) {if(typeof QuantumMath!=="undefined")QuantumMath.setText(n,text);else n.textContent=text;} return n; };
    const narrow = typeof doc.defaultView.matchMedia === "function" && doc.defaultView.matchMedia("(max-width: 640px)").matches;
    const body = el("details", "lf-body"), summary = el("summary", "", "Lesson overview");
    body.open = preference === null ? !narrow : preference;
    body.addEventListener("toggle", () => { preference = body.open; });
    const grid = el("dl", "lf-grid");
    labels.forEach(([part, title], i) => {
      const cell = el("div", "lf-cell"); cell.dataset.part = part;
      const term = el("dt"); term.append(el("b", "", String(i + 1)), title);
      cell.append(term, el("dd", "", frame[part]));
      if (part === "means") {
        // Shown instead of the meaning while a page with a prediction waits for its run (hold()).
        const held = el("dd", "lf-held", HELD + " "), show = el("button", "lf-show", "Show it now");
        show.type = "button"; held.append(show); held.hidden = true; cell.append(held);
      }
      grid.append(cell);
    });
    body.append(summary, grid);
    const words = el("details", "lf-terms"), list = el("dl", "lf-words");
    words.append(el("summary", "", "Words used on this page"));
    for (const [word, meaning] of terms(key)) list.append(el("dt", "", word), el("dd", "", meaning));
    words.append(list);
    if (circuit) {
      const shared = el("dl", "lf-words lf-tools");
      for (const [word, meaning] of toolTerms(key)) shared.append(el("dt", "", word), el("dd", "", meaning));
      words.append(el("p", "lf-tools-title", "Words of the circuit tools, the same on every circuit page"), shared);
    }
    const limit = el("p", "lf-limit"); limit.dataset.part = "limit";
    limit.append(el("b", "", "Know the limit"), " " + frame.limit);
    host.replaceChildren(body, words, limit);
    host.dataset.frame = key;
    host.hidden = false;
  }
  // "What it tells you" states the answer. A page with a prediction keeps it back until the
  // current circuit has been run, or until the student asks for it with "Show it now".
  function hold(host, held, onShow) {
    const cell = host.querySelector('.lf-cell[data-part="means"]');
    if (!cell) return;
    const [text, note] = cell.querySelectorAll("dd");
    text.hidden = held; note.hidden = !held; cell.dataset.held = String(held);
    note.querySelector("button").onclick = held && onShow ? onShow : null;
  }
  return {frames, get, render, hold, held: HELD, labels, glossary, uses, tools, terms, toolTerms, keys: () => Object.keys(frames)};
})();
if (typeof module !== "undefined" && module.exports) module.exports = LessonFrame;
