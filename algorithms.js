/* Sources: LOG 8490 Lecture 3 (Deutsch and Deutsch-Jozsa), Lecture 4 (Grover) and
   Lecture 5 (Simon and Shor, with the decks on classical post-processing for Simon).
   Lectures are cited by number and topic only, never by slide number: the decks
   change from term to term. QFT and Shor belong to the spectral lessons. Page labels
   below distinguish de Wolf's printed pagination from the one-based PDF viewer pagination. */
"use strict";
const AlgorithmLessons = (() => {
  const moduleName = "Quantum algorithms";
  const deutschDeck = "The Deutsch and Deutsch-Jozsa Algorithms";
  const notes = "de Wolf, Quantum Computing: Lecture Notes";
  const wires = n => Array.from({length:n}, (_, i) => i);

  function bits(value, min, max) {
    if (typeof value !== "string" || value.length < min || value.length > max || /[^01]/.test(value))
      throw Error(`Enter ${min} to ${max} binary digits (0 or 1).`);
    return parseInt(value.split("").reverse().join(""), 2);
  }
  function choice(value, options) {
    if (!options.includes(value)) throw Error("Choose one of: " + options.join(", ") + ".");
    return value;
  }
  const word = (k,n) => k.toString(2).padStart(n,"0").split("").reverse().join("");
  // Displayed kets use the angle bracket and a true minus sign: |+⟩, |−⟩.
  const ket = s => "|" + String(s).replace(/-/g,"−") + "⟩";
  // "1 bin", "2 bins": a count with its noun in the right number.
  const amount = (k,one,many=one+"s") => k + " " + (k === 1 ? one : many);
  const textField = (key,label,value,hint) => ({key,label,type:"text",value,hint});
  const select = (key,label,value,options,hint) => ({key,label,type:"select",value,options:[...options],hint});
  const number = (key,label,value,min,max,step=1,hint) => ({key,label,type:"number",value:String(value),min,max,step,hint});
  const widthField = (n,min,max) => number("width","Input bits",n,min,max);
  // An editable truth table: the form value stays one string, outputs in the order of the rows.
  // `width` names the field that sets the number of input bits, when the table can grow.
  const truthField = (key,label,value,hint,width) => ({key,label,type:"truth",value,hint,...(width ? {width} : {})});
  function bounded(value, min, max, step=1) {
    const v = Number(value);
    if (typeof value !== "string" || !value.trim() || !Number.isFinite(v) || v<min || v>max ||
        !Number.isInteger((v-min)/step)) throw Error(`Choose a number from ${min} to ${max} in steps of ${step}.`);
    return v;
  }
  function exactWord(value,n,label) {
    if (typeof value !== "string" || value.length !== n || /[^01]/.test(value))
      throw Error(`${label} must contain exactly ${amount(n,"binary digit")}, including leading zeros.`);
    return value;
  }
  const guides = {
    "phase-kickback":{
      intro:"A controlled gate is drawn as if only its target could change. Put the control in superposition, choose the target with care, and find out which wire's state the gate really changes.",
      task:"Start with control |+⟩ and target |−⟩. Step through the gate and compare the arrows of q0 and q1. Then try target |0⟩, and control |1⟩.",
      read:"Read q0, the control. With the final H on, use the control's X coordinate just before H: P(q0 = 1) = (1 − X)/2, even when the wires are entangled. For a pure, equal-amplitude superposition this simplifies to sin²(φ/2), where φ is its relative phase. With H off, read Z directly: P(q0 = 1) = (1 − Z)/2.",
      fixed:"Two wires: q0 is the control (top wire), q1 the target. The final H on the control can be switched off."},
    deutsch:{
      intro:"Imagine a switch with two settings and a lamp behind a closed door. You want to know whether moving the switch changes the lamp, not whether the lamp is on.",
      task:"Set the two outputs of the hidden function in the table: what the lamp does for switch position 0 and for position 1. Predict the readout, then flip both outputs and run again.",
      read:"Read q0: 0 means the two outputs are equal, 1 means they differ. The target wire is not part of the answer.",
      fixed:"There is one binary input by definition. Its two paths start equally weighted; the target starts in |−⟩ for phase kickback."},
    "deutsch-jozsa":{
      validate:validateDeutschJozsa,
      intro:"A tester promises that a lamp either gives the same answer to every input or lights up for exactly half of them. Given that promise, one query distinguishes the cases without identifying every lit input.",
      task:"Choose the number of input bits and set one output per input in the table. Try a constant table (all outputs equal), then a balanced one (as many ones as zeros). Only constant or balanced tables can be built.",
      read:"Ignore the target and any work wire. An all-zero input-register result certifies constant; any nonzero result certifies balanced, under the promise.",
      fixed:"Prepare equal input amplitudes and a |−⟩ oracle target so table entries become relative signs."},
    bv:{
      intro:"A checker returns the parity of a secret subset of input bits. Each individual answer is one bit, but the signs of a superposition can encode which switches the checker used.",
      task:"Choose the number of Input bits and one Parity mask bit per input wire. Try a mask with leading zeros as well as the all-zero mask. With up to 9 inputs, switch the oracle style and compare the circuits.",
      read:"Read the input register left to right: q0, q1, ... . An ideal final shot reproduces the mask exactly; a kickback target is never read.",
      fixed:"Each 1 in the mask selects one input. Use a Z on each selected input, or a CNOT from each to a shared |−⟩ target for the same signs. The extra target limits kickback to 9 inputs."},
    grover:{
      intro:"One or more lockers hold a prize. The checker marks each winning address with a minus sign, but that sign alone does not make it any more likely to be sampled.",
      task:"Choose the number of Input bits and the Marked string (one or more targets). Compare the uniform baseline (0 rounds) with Auto, then try more rounds. Each round applies phase inversion followed by inversion about the mean.",
      read:"The metric adds the probabilities of all marked addresses. Compare it with the signed amplitude bars and their mean. The bars appear only when the whole circuit, work wires included, has at most 16 basis states (bit strings), that is with 2 or 3 input bits; from 4 input bits on, the work wires make it larger. Measure only the address; any work wires return to zero after each reflection.",
      fixed:"For one marked string among N, a rough guide is about (π/4)·√N rounds. To stop near the first success-probability peak, Auto chooses the integer nearest π/(4θ) − 1/2, where sin θ = √(M/N) for M marked strings. A later peak can be higher: for one target among 8, Auto gives about 94.53% after 2 rounds, versus 99.98% after 6. Above three input bits, each additional bit needs one clean work wire."},
    simon:{
      intro:"A label printer gives each label to two addresses. Every pair differs by the same hidden XOR mask. Instead of measuring a pair, the circuit samples linear clues about that mask.",
      task:"Set Input bits, then enter a nonzero period with that many bits. Collect independent rows y and solve their binary parity equations for the period.",
      read:"A result y obeys y dot s = 0 modulo two; y is not generally s. A zero row or a dependent row adds no information.",
      fixed:"The inputs start uniformly and the separate label register starts at zero."},
    "quantum-walk":{
      intro:"A walker carries a coin around a ring. Unlike a fresh toss at every corner, the coin keeps the phase of earlier paths, so later arrivals can cancel.",
      task:"Choose the ring size, starting site, coin state and duration. Compare the position histogram before and after two paths meet again.",
      read:"Read only the position bits, left to right q0, q1, ... . The return metric refers to your starting site; coin amplitudes at a site contribute separate probabilities."},
    trotter:{
      intro:"Two fields try to turn a spin about different axes at the same time. A gate circuit takes turns instead. The order matters, even without noise.",
      task:"Pick a starting spin, Z-field strength, duration and number of slices. Hold everything but the slice count fixed when comparing accuracy.",
      read:"At the final readout, compare P(1), the probability of measuring 1, with its exact value at the same time. A close match does not guarantee that the whole state is close.",
      fixed:"One spin requires one qubit. The X-field strength is 1 and each slice applies X rotation first, Z rotation second."}
  };
  function designed(lesson,fields,rebuild) {
    const defaults = Object.fromEntries(fields.map(f => [f.key,f.value]));
    lesson.design = {...guides[lesson.key],fields,build(values={}) {
      if (!values || typeof values !== "object" || Array.isArray(values)) throw Error("Provide named design fields.");
      for (const [k,v] of Object.entries(values))
        if (!Object.hasOwn(defaults,k) || typeof v !== "string") throw Error("Invalid design field: "+k);
      return rebuild({...defaults,...values});
    }};
    return lesson;
  }
  // At most three controls. The scratch wire is touched only for a cubic term
  // and is uncomputed immediately, so it can be reused by every term.
  function controlledX(gate,controls,target,scratch) {
    if (controls.length < 3) gate(["x","cx","ccx"][controls.length],...controls,target);
    else {
      gate("ccx",controls[0],controls[1],scratch);
      gate("ccx",scratch,controls[2],target);
      gate("ccx",controls[0],controls[1],scratch);
    }
  }
  const spinStates = ["0","1","+","-"];
  function prepareSpin(gate,q,state) {
    if (state === "1" || state === "-") gate("x",q);
    if (state === "+" || state === "-") gate("h",q);
  }
  function circuit() {
    const ops = [], stages = [];
    const gate = (g, ...q) => ops.push({g, q});
    const layer = (g, qs) => qs.forEach(q => gate(g, q));
    const stage = (title, text) => stages.push({step:ops.length, title, text});
    return {ops, stages, gate, layer, stage};
  }
  // In these circuits the readout occupies the low wires; sum over all work bits.
  function probability(width, result, label) {
    const stride = 2 ** width;
    return p => {
      let value = 0;
      for (let i = result; i < p.length; i += stride) value += p[i];
      return {label, value:Math.min(1, Math.max(0, value))};
    };
  }

  const kickGates = {"CNOT":{g:"cx"}, "Controlled-Z":{g:"cz"},
    "Controlled-S (phase pi/2)":{g:"cp",a:Math.PI/2}, "Controlled-T (phase pi/4)":{g:"cp",a:Math.PI/4}};
  // The target feels X (CNOT) or diag(1, e^{i phi}). Kickback needs the target in an
  // eigenstate of that operation and the control in superposition.
  function kickback(target="-", control="+", gateName="CNOT", finish="On") {
    choice(target,spinStates); choice(control,spinStates); choice(gateName,Object.keys(kickGates)); choice(finish,["On","Off"]);
    const spec = kickGates[gateName], flip = spec.g === "cx", angle = flip || spec.g === "cz" ? Math.PI : spec.a;
    const eigen = flip ? ["+","-"].includes(target) : ["0","1"].includes(target);
    const phase = !eigen ? null : (flip ? target === "-" : target === "1") ? angle : 0;
    const spread = ["+","-"].includes(control), turn = phase === Math.PI ? "half a turn (a sign flip)" : phase === Math.PI/2 ? "a quarter turn" : "an eighth of a turn";
    const {ops, stages, gate, stage} = circuit();
    prepareSpin(gate,0,control); prepareSpin(gate,1,target);
    if (ops.length) stage("Prepare both wires", `Control q0 is in ${ket(control)}, target q1 in ${ket(target)}. Inspect q0 and q1 before the gate: both arrows have length 1.`);
    ops.push({g:spec.g, q:[0,1], ...(spec.a === undefined ? {} : {a:spec.a})});
    const gateAt = ops.length;
    const effect = !spread ? (control === "0" ? "The control is |0⟩, so the gate does nothing at all." :
        eigen ? "The control is |1⟩, so the gate acts, but on an eigenstate: at most a global phase, which no measurement can see." :
        "The control is |1⟩, so the gate simply acts on the target. With a definite control there is nothing to kick back.") :
      !eigen ? "The target is not an eigenstate of the gate, so nothing is kicked back cleanly: the two wires become entangled and both arrows shrink." :
      !phase ? "The target is an eigenstate with eigenvalue +1: the gate changes nothing." :
      `Phase kickback. The target is an eigenstate and does not move. Its eigenvalue becomes a relative phase on the control, whose arrow turns by ${turn} around Z.`;
    stage("Apply the controlled gate", effect + " Compare the arrows of q0 and q1 with the previous step.");
    // The wire whose own state the gate changes, for exactly this preparation.
    const changes = spread ? (!eigen ? "both" : phase ? "control" : "neither") :
      control === "1" && !eigen ? "target" : "neither";
    const explain = {
      control:`The target is an eigenstate of the gate, so it stays as it was, and its eigenvalue turns the control's arrow by ${turn} around Z.`,
      target:"The control is a definite |1⟩, so the gate simply acts on the target and nothing is kicked back.",
      both:"The target is not an eigenstate of the gate, so the two wires become entangled and both arrows shrink.",
      neither:control === "0" ? "The control is |0⟩, so the gate does nothing at all." :
        !spread ? (phase ? "The control is a definite |1⟩ and the target is an eigenstate, so the gate adds only a global phase, which changes neither wire's state." :
          "The control is a definite |1⟩ and the target is an eigenstate with eigenvalue +1, so the gate changes nothing at all.") :
        "The target is an eigenstate with eigenvalue +1, so the phase sent back to the control is 0 and neither wire changes."
    }[changes];
    // One question for the card and the prediction, so the card does not ask it twice.
    const asked = "The controlled gate is drawn as acting on the target q1. For this preparation, which wire's state does the gate actually change?";
    if (finish === "On") {
      gate("h",0);
      stage("Read the control in the X basis", "H turns the control's previous X coordinate into its Z coordinate. Read q0 only.");
    }
    return designed({
      key:"phase-kickback", module:moduleName, title:"Phase kickback: which qubit changes?", short:"Phase kickback",
      n:2, ops, stages, readout:[0], at:gateAt,
      question:asked,
      predict:{question:asked,
        options:[{value:"control",label:"Control q0 only"},{value:"target",label:"Target q1 only"},
          {value:"both",label:"Both (they become entangled)"},{value:"neither",label:"Neither"}],
        answer:changes, explain},
      answer:effect + (spread && eigen ? (phase ? " This is the mechanism behind Deutsch, Deutsch-Jozsa, Grover's phase inversion and phase estimation: an oracle writes its answer into the phase of the control register." :
          " Both ingredients of kickback are here: the control is in superposition and the target is an eigenstate. But the eigenvalue is +1, so the phase sent back to the control is 0.") :
        " Kickback needs both ingredients: a control in superposition and a target in an eigenstate of the controlled operation."),
      source:`LOG 8490 Lecture 3, ${deutschDeck}: CNOT on superposition states, phase kickback and the controlled-P gate.`,
      input:{kind:"select", label:"Target state", value:target, options:[...spinStates], hint:"Preset: control |+⟩, CNOT, final H on the control."},
      configure:value => kickback(value), metric:probability(1, 1, "P(q0 = 1)")
    }, [select("control","Control q0 starts in",control,spinStates,"A kickback needs + or -."),
      select("target","Target q1 starts in",target,spinStates,"Eigenstates: + and - for CNOT; 0 and 1 for the phase gates."),
      select("gate","Controlled gate",gateName,Object.keys(kickGates)),
      select("finish","Final H on the control",finish,["On","Off"])],
    v => kickback(v.target,v.control,v.gate,v.finish));
  }

  function deutsch(table) {
    const options = ["00", "01", "10", "11"];
    choice(table, options);
    const different = table[0] !== table[1];
    const {ops, stages, gate, stage} = circuit();
    gate("h", 0); gate("x", 1); gate("h", 1);
    stage("Two paths through the oracle", "The input is |+⟩. The target is |−⟩, so flipping it multiplies that path by −1.");
    // f(x) = f(0) XOR (x AND (f(0) XOR f(1))).
    if (table[0] === "1") gate("x", 1);
    if (different) gate("cx", 0, 1);
    if (table !== "00") stage("One oracle call", `The paths for 0 and 1 acquire signs ${table[0] === "1" ? "-" : "+"} and ${table[1] === "1" ? "-" : "+"}. Their probabilities are still equal.`);
    else stages[0].text += " For table 00 the oracle is the identity; neither path changes sign.";
    gate("h", 0);
    stage("Compare the signs", "The final H makes the two paths reinforce at 0 when f(0) = f(1), and cancel at 0 (reinforcing at 1) when f(0) ≠ f(1). Measure q0 only: the Hadamards changed the question, not the amount of information.");
    return designed({
      key:"deutsch", module:moduleName, title:"Deutsch: compare two function values", short:"Deutsch",
      n:2, ops, stages, readout:[0], at:ops.length,
      question:"Can one oracle call tell whether f(0) and f(1) differ without revealing their individual values?",
      answer:`For f(0) = ${table[0]} and f(1) = ${table[1]}, q0 reads ${Number(different)}: the two outputs ${different ? "differ" : "are equal"}. Flip both outputs and try again. Both signs reverse together, so the readout cannot tell the two functions apart.`,
      meaning:bits => bits === "1" ? "f(0) and f(1) differ" : "f(0) and f(1) are equal",
      source:`LOG 8490 Lecture 3, ${deutschDeck}: the circuit, the state at each time step, and why one evaluation suffices.`,
      input:{kind:"select", label:"Truth table", value:table, options, hint:"Left digit: f(0). Right digit: f(1)."}, configure:deutsch
    }, [truthField("table","Hidden function f",table,"Click an output to change it. The first row is f(0), the second row is f(1).")], v => deutsch(v.table));
  }

  function deutschJozsa(value) {
    const options = ["constant", "balanced"];
    // Balanced default: the parity oracle (a CNOT from every input).
    return tableLesson(3,choice(value,options) === "balanced" ? "01101001" : "11111111");
  }
  function validateDeutschJozsa(values) {
    const n=bounded(values.width,1,4),N=2**n;
    exactWord(values.table,N,"Truth table");
    const ones=[...values.table].filter(bit=>bit==="1").length;
    if (ones!==0 && ones!==N && 2*ones!==N)
      throw Error("Invalid Deutsch-Jozsa input: "+amount(N-ones,"output")+(N-ones===1?" is":" are")+" 0 and "+ones+(ones===1?" is":" are")+" 1. Use all 0, all 1, or exactly "+N/2+" of each (balanced).");
  }
  function tableLesson(n,table) {
    validateDeutschJozsa({width:String(n),table});
    const N = 2**n, zero = word(0,n);
    exactWord(table,N,"Truth table");
    const ones = Array.from(table,Number).reduce((a,b) => a+b,0), balanced = ones === N/2;
    const readout = wires(n), {ops, stages, gate, layer, stage} = circuit();
    layer("h", readout); gate("x", n); gate("h", n);
    stage("Uniform queries", `Each of the ${N} inputs has probability 1/${N}. The target q${n} is prepared in |−⟩.`);
    // Binary Moebius transform: coefficient[mask] selects an AND monomial.
    // For n=4 every promised table has even weight, so its quartic coefficient is zero.
    const coeff = Array.from(table,Number);
    for (const q of readout) for (let m=0; m<N; m++) if (m & (1<<q)) coeff[m] ^= coeff[m^(1<<q)];
    const terms = wires(N).filter(m => coeff[m]).map(m => readout.filter(q => m & (1<<q)))
      .sort((a,b) => a.length-b.length);
    // Every allowed four-input table has even weight, hence no quartic term.
    for (const term of terms) controlledX(gate,term,n,n+1);
    if (terms.length) stage("Write function values as signs", `Table entry f(x) is the sign bit of path x: ${ones} of ${N} paths ${ones === 1 ? "acquires" : "acquire"} a minus sign.`);
    else stages[0].text += " The all-zero table needs no oracle gates.";
    layer("h", readout);
    stage("Look for "+zero, `At ${zero} all signed paths contribute with equal weight. Their sum distinguishes the two promised cases.`);
    return designed({
      key:"deutsch-jozsa", module:moduleName, title:"Deutsch-Jozsa: test a promise", short:"Deutsch-Jozsa",
      n:n+1+Number(terms.some(t => t.length===3)), ops, stages, readout, at:ops.length,
      question:`For this table, is ${zero} certain or impossible at the final readout? How do the signs explain it?`,
      answer:balanced ? `${zero} is impossible: half the paths cancel the other half. Any nonzero result certifies balance under the promise.`
        : `${zero} is certain because all signs agree. A global sign cannot distinguish the two constant functions.`,
      source:`LOG 8490 Lecture 3, ${deutschDeck}: problem statement, circuit and examples; ${notes}, sec. 2.4.1, pp. 18-19 (PDF 30-31).`,
      input:{kind:"select", label:"Oracle family", value:balanced?"balanced":"constant",
        options:["constant","balanced"], hint:"Compare an always-one function with the parity function."},
      configure:deutschJozsa, metric:probability(n, 0, "P("+zero+")"),
      meaning:bits => bits === zero ? "constant, if the promise holds" : "not constant: balanced, if the promise holds"
    }, [widthField(n,1,4),truthField("table","Hidden function f",table,"Click an output to change it. Read each input label left to right: q0, q1, ... . Choose all 0, all 1, or exactly half 0 and half 1. Other tables are invalid and cannot be built.","width")],
    v => tableLesson(bounded(v.width,1,4),v.table));
  }

  const oracleStyles = ["phase","kickback"];
  function bv(secret, style="phase") {
    choice(style,oracleStyles);
    const mask = bits(secret, 1, 10), n = secret.length, readout = wires(n), kick = style === "kickback";
    if (kick && n > 9) throw Error("The kickback oracle adds one target wire: use at most 9 mask bits.");
    const {ops, stages, gate, layer, stage} = circuit();
    layer("h", readout);
    if (kick) { gate("x", n); gate("h", n); }
    stage("All possible queries", `Each of the ${2 ** n} inputs is equally likely. The first secret bit belongs to q0, the next to q1, and so on.` +
      (kick ? ` The target q${n} is prepared in |−⟩.` : ""));
    const selected = readout.filter(i => mask & (1 << i));
    if (kick) selected.forEach(i => gate("cx", i, n));
    // The phase query needs no kickback wire.
    else layer("z", selected);
    if (mask) stage("One parity query", kick ? `Each CNOT applies X to the |−⟩ target when its input bit is 1. Since X|−⟩ = −|−⟩, the target stays as it was and only a sign is kicked back. Together the signs give (−1)^(s dot x) on the inputs.` :
      "Each Z supplies a minus sign when its input bit is 1. Together they give the sign (−1)^(s dot x), with the dot product taken modulo two.");
    else stages[0].text += " The zero secret gives the identity oracle: no gates are needed.";
    layer("h", readout);
    stage("Read the hidden string", "Each H maps |+⟩ to 0 and |−⟩ to 1. A single ideal shot now reads every secret bit." + (kick ? " The target wire is not read." : ""));
    return designed({
      key:"bv", module:moduleName, title:"Bernstein-Vazirani: recover a parity mask", short:"Bernstein-Vazirani",
      n:n+Number(kick), ops, stages, readout, at:ops.length, question:"A classical parity query returns just one bit. Which property lets one quantum query reveal the entire mask?",
      answer:`The oracle sign factors into one sign per selected input bit. The final Hadamards decode these relative phases as ${secret}, including any leading zeros.` +
        (kick ? " Each 1 in the mask selects a CNOT for phase kickback." : " The kickback oracle (CNOTs onto a |−⟩ target) writes exactly the same signs."),
      source:`${notes}, sec. 2.4.2, p. 19 (PDF 31); phase-query convention on p. 18 (PDF 30). Kickback form: LOG 8490 Lecture 3, ${deutschDeck}.`,
      input:{kind:"bits", label:"Secret mask", value:secret, hint:"Enter 1 to 10 bits. Leading zeros count."}, configure:value => bv(value),
      metric:probability(n, mask, `P(${secret})`)
    }, [widthField(n,1,10),textField("secret","Parity mask",secret,"Exactly one bit per input wire, left to right: q0, q1, ... ."),
      select("style","Oracle style",style,oracleStyles,"For each 1 in the mask, phase uses a Z and kickback uses a CNOT onto a |−⟩ target.")],
    v => bv(exactWord(v.secret,bounded(v.width,1,10),"Parity mask"),v.style));
  }

  function grover(target,roundChoice="auto") {
    const maxWidth = 6, words = String(target).split(",").map(w => w.trim());
    const marks = words.map(w => bits(w,2,maxWidth)), width = words[0].length, readout = wires(width);
    if (words.some(w => w.length !== width)) throw Error("Give every marked string the same number of bits.");
    if (new Set(marks).size !== marks.length) throw Error("List each marked string once.");
    const roundOptions = ["auto",...wires(9).map(String)];
    choice(roundChoice,roundOptions);
    const scratch = Math.max(0,width-3), n = width+scratch, N = 2 ** width, M = marks.length;
    if (2*M >= N) throw Error("For this exercise, mark fewer than half of the "+N+" strings so that the first round increases the total marked probability.");
    // Work wire width+k holds the AND of address bits 0 through k+1.
    const ladder = wires(scratch).map(k => [k===0 ? 0 : width+k-1,k+1,width+k]);
    const theta = Math.asin(Math.sqrt(M / N)), rounds = roundChoice === "auto" ?
      Math.round(Math.PI / (4 * theta) - 0.5) : bounded(roundChoice,0,8);
    function successText(r) {
      const p = Math.sin((2 * r + 1) * theta) ** 2;
      if (p === 1) return "100%";
      const percent = Number((100 * p).toPrecision(4));
      return percent === 100 ? "over 99.99%" : "about " + percent + "%";
    }
    const names = words.join(" and "), plural = M > 1;
    // The signed bars are drawn only when all wires together have at most 16 basis states.
    const drawn = 2 ** n <= 16;
    const {ops, stages, gate, layer, stage} = circuit();
    function mark(index) {
      const zeros = readout.filter(i => !(index & (1 << i)));
      layer("x", zeros);
      if (width === 2) gate("cz", 0, 1);
      else {
        for (const rung of ladder) gate("ccx",...rung);
        const last = width - 1;
        gate("h", last);
        gate("ccx",scratch ? n-1 : 0,last-1,last);
        gate("h", last);
        for (let k=ladder.length-1; k>=0; k--) gate("ccx",...ladder[k]);
      }
      layer("x", zeros);
    }
    layer("h", readout);
    stage("Uniform search register", `Each of the ${N} strings starts with amplitude 1/√${N} and probability 1/${N}.`);
    for (let r = 1; r <= rounds; r++) {
      marks.forEach(mark);
      // Only the first inversion lowers the mean for every search. The bars fix the global sign
      // so that their mean is not negative (state-view.js), and the amplitude sum is proportional
      // to cos(2(r-1)θ) before oracle call r and to cos(2rθ) after it. When those two signs differ
      // (never in round 1) the bars show every other amplitude changing sign instead, or nothing
      // at all when those amplitudes are already 0. The unit tests check this against the bars.
      const others = Math.cos(2*(r-1)*theta) * Math.cos(2*r*theta) < 0;
      const whole = others && Math.abs(Math.cos((2*r-1)*theta)) < 1e-9;
      const seen = whole ? " Every other amplitude is already 0, so this flips the sign of the whole state, which changes no measurement." +
          (drawn ? " The bars keep their mean at or above zero, so they do not change at all." : "") :
        others && drawn ? ` On the bars, every other bar changes sign instead, and ${names} ${plural ? "keep their signs" : "keeps its sign"}. That is the same state: to keep their mean at or above zero, the bars change the sign of every amplitude at once, which changes no measurement.` : "";
      stage(`Phase inversion ${r}`, `The oracle flips the sign of ${plural ? "the amplitudes of" : "the amplitude of"} ${names}${r === 1 ? " and lowers the mean" : ""}.${seen} Compare the probabilities with the preceding stage: none change.`);
      layer("h", readout); mark(0); layer("h", readout);
      stage(`Inversion about the mean ${r}`, `Every amplitude is reflected about the mean (this circuit does it up to a global sign). P(${plural ? "any marked string" : names}) becomes ${successText(r)}.`);
    }
    const label = plural ? "P(" + words.join(" or ") + ")" : `P(${words[0]})`;
    return designed({
      key:"grover", module:moduleName, title:plural ? "Grover: amplify several marked strings" : "Grover: amplify a marked string", short:"Grover search",
      n, ops, stages, readout, at:(stages[1] || stages[0]).step, question:rounds ? "Does the first phase inversion alone make a marked address more likely to be measured?" : "Without an oracle call, is any address favored?",
      answer:rounds ? `No. Phase inversion changes a relative phase; inversion about the mean turns it into a probability difference. After ${amount(rounds,"round")}, the ideal ${label} is ${successText(rounds)}. More rounds can reduce success.` :
        `No. All addresses have probability 1/${N}.` + (plural ? ` Together, the marked addresses have probability ${M}/${N}.` : ""),
      source:`LOG 8490 Lecture 4, Grover's Search Algorithm; ${notes}, sec. 7.2, pp. 53-56 (PDF 65-68).`,
      input:{kind:"bits", label:"Marked string", value:target, hint:"Enter 2 to 6 input bits. Six-bit search uses three clean work wires."},
      configure:grover, metric:p => {
        const stride = 2 ** width; let value = 0;
        for (const m of marks) for (let i = m; i < p.length; i += stride) value += p[i];
        return {label, value:Math.min(1, Math.max(0, value))};
      }
    }, [widthField(width,2,maxWidth),textField("target","Marked string",target,"Exactly one bit per input wire, left to right: q0, q1, ... . For several marked strings, separate them with commas (010,101)."),
      select("rounds","Search rounds",roundChoice,roundOptions,"Auto stops near the first probability peak; 0 shows the baseline.")],
    v => {
      const w = bounded(v.width,2,maxWidth);
      return grover(v.target.split(",").map(t => exactWord(t.trim(),w,"Marked string")).join(","),v.rounds);
    });
  }

  function simon(period="101") {
    const mask = bits(period,2,5), width = period.length, readout = wires(width);
    if (!mask) throw Error("Simon's two-to-one oracle requires a nonzero period.");
    const {ops, stages, gate, layer, stage} = circuit();
    layer("h", readout);
    const labels = width === 3 ? "q3 and q4" : `q${width} to q${2*width-2}`;
    stage("Candidate inputs", `All ${2**width} inputs are equally weighted. Read labels from q0 on the left. ` +
      (width === 2 ? "The label wire q2 (drawn at the bottom) starts at zero." : `The label wires ${labels} (drawn at the bottom) start at zero.`));
    // Delete a set pivot bit. f_i(x) = x_i XOR (s_i AND x_pivot), i != pivot.
    // Its kernel is exactly {0,s}: all non-pivot bits are fixed once x_pivot is known.
    const pivot = 31-Math.clz32(mask);
    readout.filter(i => i !== pivot).forEach((i,k) => {
      gate("cx",i,width+k);
      if (mask & (1<<i)) gate("cx",pivot,width+k);
    });
    stage("Label pairs of inputs", `Each pair x and x XOR ${period} gets the same label. Compare ${word(0,width)} and ${period} in the full ket: ` +
      (width === 2 ? "their label bit (q2, the last bit of the ket) is zero." : `their label bits (${labels}, the last ${width-1} bits of the ket) are all zero.`));
    layer("h", readout);
    stage("Sample an equation", "Ignore the label register. Within each pair, the paths to y cancel if y dot s is odd and add if it is even. Each shot gives an equation, not the period itself.");
    return designed({
      key:"simon", module:moduleName, title:"Simon: reconstruct an XOR period", short:"Simon",
      n:2*width-1, ops, stages, readout, at:ops.length, question:period==="101" ? "Suppose two shots give 010 and 101. Which nonzero period fits both? Would another shot of 111 narrow it down?" : "When do the sampled equations determine one nonzero period?",
      answer:period==="101" ? "The row 010 says the middle bit of the hidden string is 0. The row 101 says its two outer bits are equal. The only nonzero solution is 101. The row 111 is the XOR of the other two and adds no constraint; 000 adds none either. Check the candidate: 000 and 101 both give oracle label 00." :
        `Each observed y supplies y dot s = 0 modulo two. With ${amount(width-1,"independent row")}, the only solutions are the zero string and ${period}; the promise excludes zero.`,
      source:`LOG 8490 Lecture 5, Simon and Shor, with the two decks on classical post-processing for Simon; ${notes}, secs. 3.1-3.2, pp. 23-24 (PDF 35-36).`
    }, [widthField(width,2,5),textField("period","Hidden XOR period",period,"Enter one digit per input bit, including leading zeros. At least one digit must be 1. The oracle uses one fewer label wire than input bits.")],
    v => simon(exactWord(v.period,bounded(v.width,2,5),"Period")));
  }
  function cycleWalk(value) {
    return walkDesign(2,0,"0",Number(choice(value,["2","4","8"])));
  }
  const siteLimit = {
    key:"width", max:bits => 2**bits-1,
    message:max => `choose a site from 0 to ${max} (the ring has ${max+1} sites).`
  };
  function walkDesign(width,start,coin,steps) {
    const readout = wires(width), N = 2**width, address = word(start,width);
    const legacy = width===2 && start===0 && coin==="0";
    const {ops, stages, gate, stage} = circuit();
    const observations = [
      "From site 0, coin 0 moves clockwise to site 1 (bits 10); coin 1 moves counterclockwise to site 3 (bits 11). Read the position wires left to right: q0 q1.",
      "The position histogram is half at 00 and half at 01, just as for two classical steps. The full ket still records the signs of the paths.",
      "The Hadamard combines amplitudes arriving at each site. Paths to 11 cancel and all probability reaches 10.",
      "At site 10 the coin amplitudes add for a clockwise move and cancel for a counterclockwise move. The walker reaches 01 with certainty; a fair classical walk returns to 00 half the time.",
      "The walker leaves 01 for its two neighbors. No measurement or coin reset took place at 01.",
      "The even sites are equally likely again. Equal probabilities alone do not tell us how the next paths will interfere.",
      "This time the paths to 10 cancel. The walker reaches 11 with certainty.",
      "The walker returns to 00 with certainty. Compare with the four-step readout, which was entirely at 01."
    ];
    for (const q of readout) if (start & (1<<q)) gate("x",q);
    prepareSpin(gate,width,coin);
    for (let i = 0; i < steps; i++) {
      gate("h",width);
      if (i === 0) stage("A coherent coin at site "+address, `The coin started in ${ket(coin)}. After H, coin 0 directs a step forward and coin 1 a step backward. Do not measure it between steps.`);
      if (width === 2) {
        gate("cx", 0, 1); gate("cx", width, 1); gate("x", 0);
      } else {
        // Complement, increment, complement implements decrement on coin-1 paths.
        for (const q of readout) gate("cx",width,q);
        for (let q=width-1; q>=0; q--) controlledX(gate,readout.slice(0,q),q,width+1);
        for (const q of readout) gate("cx",width,q);
      }
      stage(`Walk step ${i + 1}`, legacy ? observations[i] :
        `Branches move one site modulo ${N}. At the next coin operation only amplitudes meeting at the same site can interfere.`);
    }
    const forecast = {2:"1/2", 4:"0", 8:"1"};
    return designed({
      key:"quantum-walk", module:moduleName, title:`A coined quantum walk on ${N===4 ? "a four" : N===8 ? "an eight" : "a sixteen"}-site cycle`, short:"Cycle walk",
      n:width+1+Number(width===4), ops, stages, readout, at:ops.length,
      question:`After ${amount(steps,"step")}, how likely is a return to ${address}? ` +
        (legacy && forecast[steps] ? "Would tossing a fresh classical coin give the same result?" : "Why does it matter whether the number of steps is odd or even?"),
      answer:legacy && forecast[steps] ? `The quantum return probability is ${forecast[steps]}. For a fair classical walk on this cycle it is 1/2 after every positive even number of steps: from either odd site, one of two moves reaches 00. Try 2, 4 and 8 steps to see when the coherent walk departs from that prediction.` :
        `Read the probability at ${address}, summing both coin outcomes. The walk changes position parity every step, so a return after an odd step is impossible. At even steps, relative signs affect how much comes back.`,
      source:`${notes}, Quantum Walk Algorithms, secs. 8.1-8.2, pp. 63-66 (PDF 75-78). This original coined-cycle experiment illustrates unitary walk dynamics; it is not the chapter's two-reflection search algorithm.`,
      input:{kind:"select", label:"Walk steps", value:String(steps), options:["2","4","8"], hint:"Legacy preset: start at site 00 with coin 0."},
      configure:cycleWalk, metric:probability(width,start,"P(return to "+address+")")
    }, [number("width","Position bits",width,2,4,1,"With \\(n\\) position bits, the ring has \\(2^n\\) sites."),
      {...number("start","Starting site",start,0,N-1,1,"Choose a site from 0 through \\(2^n-1\\), where \\(n\\) is the number of position bits."),maxFrom:siteLimit},
      select("coin","Initial coin state",coin,spinStates,"Choose the state before the first Hadamard."),
      number("steps","Walk steps",steps,1,8)], v => {
      const w = bounded(v.width,2,4);
      if (Number(v.start) >= 2**w) throw Error("Starting site: "+siteLimit.message(siteLimit.max(w)));
      return walkDesign(w,bounded(v.start,0,2**w-1),choice(v.coin,spinStates),bounded(v.steps,1,8));
    });
  }

  function trotter(value) {
    return spinDesign(Number(choice(value,["1","2","4","8"])),1,1,"+");
  }
  function spinDesign(slices,time,z,initial) {
    const {ops, stages, gate, stage} = circuit();
    // exp(-itH) = cos(wt) I - i sin(wt) H/w for H = X + z Z, w^2 = 1+z^2.
    const a = initial==="0" ? 1 : initial==="1" ? 0 : Math.SQRT1_2;
    const b = initial==="0" ? 0 : initial==="1" ? 1 : initial==="+" ? Math.SQRT1_2 : -Math.SQRT1_2;
    const w = Math.hypot(1,z), exactOne = (Math.cos(w*time)*b)**2 + (Math.sin(w*time)*(a-z*b)/w)**2;
    const legacy = z===1 && time===1 && initial==="+";
    prepareSpin(gate,0,initial);
    stage("Initial spin", `Start in ${ket(initial)}. Evolve for time ${time} under X + (${z}) Z.`);
    for (let i = 1; i <= slices; i++) {
      ops.push({g:"rx", q:[0], a:2*time/slices}, {g:"rz", q:[0], a:2*z*time/slices});
      const elapsed = Number((time*i/slices).toPrecision(6));
      stage(`Time slice ${i} of ${slices}`, `Apply RX(2 t / slices), then RZ(2 z t / slices). Elapsed time: ${elapsed}. Compare P(1) with the exact value only after the last slice.`);
    }
    // Counterexample checked in the unit tests: |+>, z = 2, t = 2 has P(1) gaps 0.377 (one
    // slice) and 0.721 (two), and state infidelities 0.258 and 0.870.
    const converge = "With one RX and one RZ per slice, the error shrinks roughly like t²/N once the N slices are short enough.";
    return designed({
      key:"trotter", module:moduleName, title:"Trotter simulation of a spin in two fields", short:"Trotter simulation",
      n:1, ops, stages, readout:[0], at:ops.length,
      question:"For the same total time, do more slices always bring the final probability P(1) closer to its exact value?",
      answer:legacy ? `Exact evolution exp(−i(X + Z)) gives P(1) = cos²(√2)/2, about ${exactOne.toFixed(5)}. One slice gives 0.5; eight give about 0.03005. Here more slices help, but not always: for |+⟩ with z = 2 and t = 2, one slice misses the exact P(1) by 0.377 and two slices by 0.721, and the whole state is farther off too. ${converge} The metric checks only P(1), not the whole state.` :
        `The exact final P(1) is ${exactOne.toFixed(5)}. Compare the circuit's final P(1) with that target as you vary the slice count. More slices are not always better: while the slices are long, adding one can move P(1) and the whole state farther from the exact result (for |+⟩ with z = 2 and t = 2, two slices do worse than one). ${converge}`,
      source:`${notes}, Hamiltonian Simulation, sec. 9.2, pp. 72-73 (PDF 84-85), eq. 9.2. Original one-spin example using the physical exp(-iHt) sign convention.`,
      input:{kind:"select", label:"Time slices", value:String(slices), options:["1","2","4","8"], hint:"Legacy preset: compare time slices at t = 1."},
      configure:trotter, metric:p => ({label:"Absolute P(1) gap to exact at time "+time, value:Math.abs(p[1] - exactOne)})
    }, [select("initial","Starting spin",initial,spinStates),number("z","Z-field strength",z,-2,2,0.25),
      number("time","Total evolution time",time,0,4,0.25),number("slices","Time slices",slices,1,32)],
    v => spinDesign(bounded(v.slices,1,32),bounded(v.time,0,4,0.25),bounded(v.z,-2,2,0.25),choice(v.initial,spinStates)));
  }
  return [kickback(), deutsch("01"), deutschJozsa("balanced"), bv("101"), grover("11"), simon(), cycleWalk("4"), trotter("4")];
})();

// Visual gate indices only: never sort the operations used by simulation, export,
// or the numbered timeline. Spectral lessons use the same stage-based layout.
AlgorithmLessons.layout = lesson => {
  const supported = new Set(["phase-kickback","deutsch","deutsch-jozsa","bv","grover","simon",
    "quantum-walk","trotter","qft","phase-estimation","shor"]);
  if (lesson.module !== "Quantum algorithms" || !supported.has(lesson.key)) return null;
  const {ops, n, key} = lesson, columnGroups = [], bands = [];
  const labels = {preparation:"PREPARE",oracle:"ORACLE",interference:"INTERFERE",evolution:"EVOLVE",readout:"READOUT"};
  const colors = {preparation:"encode",oracle:"recover",interference:"test",evolution:"recover"};
  const checkpoints = lesson.stages || [];
  const role = (s, i) => {
    if (key === "phase-kickback") return s.step < lesson.at ? "preparation" : s.step === lesson.at ? "oracle" : "interference";
    if (!i) return "preparation";
    if (key === "quantum-walk" || key === "trotter") return "evolution";
    if (key === "grover") return i % 2 ? "oracle" : "interference";
    return i === checkpoints.length - 1 ? "interference" : "oracle";
  };
  let from = 0;
  const stages = checkpoints.map((s,i) => {
    const stage = {...s, from, to:s.step, role:role(s,i)};
    from = s.step;
    return stage;
  });
  if (stages[0]?.role !== "preparation") stages.unshift({from:0,to:0,step:0,role:"preparation",
    title:"Prepare the zero register",text:"Both wires already start in the selected zero state."});
  if (["deutsch","deutsch-jozsa","bv"].includes(key) && !stages.some(s => s.role === "oracle")) {
    const step = stages[0].to;
    stages.splice(1,0,{from:step,to:step,step,role:"oracle",title:"Identity oracle",
      text:"This chosen oracle needs no gates. Preparation and interference remain separate stages."});
  }
  for (const stage of stages) {
    const {from,to,role} = stage;
    if (to === from) continue;
    const groups = [], next = Array(n).fill(0), layers = [];
    for (let i = from; i < to; i++) {
      const op = ops[i], last = layers.at(-1), lo = Math.min(...op.q), hi = Math.max(...op.q);
      // Builders emit H/X/Z register layers consecutively. Keep those layers
      // intact rather than letting an early-ready wire run ahead of the others.
      if (last && ops[last[0]].g === op.g && last.every(j =>
        Math.max(...ops[j].q) < lo || Math.min(...ops[j].q) > hi)) last.push(i);
      else layers.push([i]);
    }
    // Right-align preparation so X then H on an ancilla does not leave the
    // independent input Hadamards stranded in an earlier visual layer.
    const reverse = role === "preparation";
    if (reverse) layers.reverse();
    for (const layer of layers) {
      const spans = layer.map(i => [Math.min(...ops[i].q),Math.max(...ops[i].q)]);
      let column = 0;
      for (const [lo,hi] of spans) for (let q = lo; q <= hi; q++) column = Math.max(column,next[q]);
      (groups[column] ||= []).push(...layer);
      // Reserving the entire span also keeps crossing connectors apart.
      for (const [lo,hi] of spans) for (let q = lo; q <= hi; q++) next[q] = column+1;
    }
    if (reverse) groups.reverse();
    columnGroups.push(...groups.map(group => group.sort((a,b) => a-b)));
    const round = key === "grover" ? Math.ceil(stages.indexOf(stage)/2) : stages.indexOf(stage);
    const label = labels[role] + ((key === "grover" || role === "evolution") && round ? " "+round : "");
    bands.push({from,to,kind:colors[role],label,role,title:stage.title});
  }
  const readout = lesson.readout || Array.from({length:n},(_,q) => q);
  stages.push({from:ops.length,to:ops.length,step:ops.length,role:"readout",title:"Readout",
    text:"Run shots after all numbered gates; measure "+readout.map(q => "q"+q).join(", ")+". No measurement runs while stepping."});
  return {columnGroups,bands,stages};
};
if (typeof module !== "undefined") module.exports = AlgorithmLessons;
