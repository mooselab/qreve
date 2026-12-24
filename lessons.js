/* A step counts gates already applied; readout is least-significant selected
   wire first. Metrics receive the full distribution, including work wires. */
const Lessons = (() => {
  const notes = "de Wolf, Quantum Computing: Lecture Notes";
  const gate = (g, ...q) => ({g, q});
  const rot = (g, q, a) => ({g, q:[q], a});
  const h = i => gate("h", i), x = i => gate("x", i), z = i => gate("z", i);
  const cx = (c,t) => gate("cx", c, t), ry = (i,a) => rot("ry",i,a);
  const rad = degrees => Number(degrees) * Math.PI / 180;
  const show = n => {
    const x=Number(n.toFixed(6));
    // A rounded 0.5 or 5 kg can put a displayed value on the wrong side of a decision.
    if((x===0.5||x===5)&&Math.abs(n-x)>2*Number.EPSILON)return String(n);
    if(x===0&&n!==0&&Math.abs(n)>Number.EPSILON)return String(Number(n.toPrecision(5)));
    return String(x);
  };
  const stage = (step, title, text) => ({step, title, text});
  const metric = (label, f) => p => {
    const v = f(p);
    const value=(Math.abs(v)<0.0005?0:v).toFixed(3);
    return {label,value:value==="0.500"&&Math.abs(v-0.5)>4*Number.EPSILON?show(v):value};
  };
  // The designer takes degrees; the circuit labels the same gate in radians.
  const angle = (key,label,value) => ({key,label:label+" (degrees)",type:"number",
    value:String(value), min:-360,max:360,step:"any",hint:"Degrees here; the circuit shows radians: 180° = π rad ≈ 3.14 rad."});
  // Displayed kets use the angle bracket and a true minus sign: |+⟩, |−⟩, |+i⟩.
  const ket = s => "|" + String(s).replace(/-/g,"−") + "⟩";
  const degrees = v => v + "°";
  const choice = (key,label,value,options) => ({key,label,value,options,type:"select"});
  const selectPresets = (label,hint,items) => ({label,hint,entries:Array.isArray(items)?items:Object.entries(items)});
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  // Legacy preset links and design submissions go through the same builder.
  // A custom combination must not masquerade as one of the named presets.
  function lesson(base, design, circuit, presets) {
    const defs = design.fields;
    const defaults = Object.fromEntries(defs.map(f => [f.key,f.value]));
    const custom = "Custom design";
    function build(values) {
      const fields = defs.map(f => {
        const v = values[f.key];
        if (typeof v !== "string" || !v.trim() ||
            (f.type === "select" && !f.options.includes(v)) ||
            (f.type === "number" && (!decimal.test(v) || !Number.isFinite(+v) || +v < f.min || +v > f.max))) {
          throw new RangeError("Invalid " + f.label + (f.type === "number" ? ": use " + f.min + " to " + f.max : "") + ".");
        }
        return {...f, ...(f.options ? {options:[...f.options]} : {}), value:v};
      });
      const result = {...base,...circuit(values),design:{...design,fields,
        build: edits => build({...values,...edits})}};
      if (base.readout) result.readout = [...base.readout];
      if (presets?.entries) {
        const entries = presets.entries;
        const selected = entries.find(([,patch]) => defs.every(({key}) => values[key] === (patch[key] ?? defaults[key])))?.[0];
        const options = entries.map(([name]) => name);
        if (!selected) options.push(custom);
        result.input = {kind:"select",label:presets.label,hint:presets.hint,value:selected ?? custom,options};
        result.configure = name => {
          if (!selected && name === custom) return build({...values});
          const match = entries.find(([label]) => label === name);
          if (!match) throw Error("Choose one of the listed presets.");
          return build({...defaults,...match[1]});
        };
      } else if (presets?.key) {
        result.input = {kind:"bits",label:presets.label,hint:presets.hint,value:values[presets.key]};
        result.configure = (v=defaults[presets.key]) => build({...values,[presets.key]:v});
      }
      return result;
    }
    return build(defaults);
  }

  function interferenceAnswer(phase){
    const degrees=Math.abs(Number(phase))%360;
    const exact=degrees===0||degrees===180||degrees===90||degrees===270;
    const p=degrees===0?0:Math.sin(rad(degrees)/2)**2;
    const value=exact?show(p):p>0.9999995?"> 0.999999":Number(p.toPrecision(6));
    return "Before the final H, P(1) is 1/2. After it, P(1) = sin²(phase/2) "+(exact?"= ":p>0.9999995?"":"≈ ")+value+".";
  }
  const interference = lesson({
    key:"interference", module:"Foundations", short:"Two-path interference",
    title:"Can a phase change which bit you see?", n:1,
    source:"LOG 8490 Lecture 2, Quantum Gates and Circuits; "+notes+", printed p. 9."
  }, {
    intro:"Two equally likely paths can carry different phases even when their histogram looks identical. Think of light split by a half-silvered mirror: the first H splits the qubit into two paths, the phase gate delays one of them, and the second H brings the two paths back together, like a second half-silvered mirror. Only then does the delay decide which output is brighter.",
    task:"Choose the phase delay. Predict which output port will be brighter after the paths recombine.",
    read:"Compare P(1) immediately before and after the second H.",
    fixed:"One wire, with the same splitter and recombiner in every run.",
    fields:[angle("phase","Phase delay",180)]
  }, ({phase}) => ({
    ops:[h(0),rot("rz",0,rad(phase)),h(0)], at:3,
    question:"With a phase delay of "+phase+"°, what is P(1) before and after the final H?",
    answer:interferenceAnswer(phase),
    stages:[stage(1,"Split","H prepares two equal amplitudes."),stage(2,"Delay one path","RZ changes their relative phase, not their probabilities."),
      stage(3,"Recombine","H converts interference into a difference between the output probabilities.")]
  }), selectPresets("Phase between paths","Compare the histogram before and after the last Hadamard.",
    {"0":{phase:"0"},"pi/2":{phase:"90"},"pi":{phase:"180"}}));

  const cnot = lesson({
    key:"controlled-not",module:"Foundations",short:"Reversible logic",title:"Which bit does CNOT change?",n:2,
    source:"LOG 8490 Lecture 2, Quantum Gates and Circuits (CNOT); "+notes+", printed p. 9."
  }, {
    intro:"A reversible switch flips its target only when its control is 1.",
    task:"Enter a two-bit input and wire the control. Predict the register after one switch and after two.",
    read:"Read the whole register from left to right as q0 q1. With q0 as control, input 10 means q0 = 1 and q1 = 0; one CNOT changes it to 11.",fixed:"Two wires; the wire not chosen as control is the target.",
    fields:[{key:"bits",label:"Input bits (q0 q1)",type:"text",value:"10",hint:"Exactly two bits: first q0, then q1."},
      choice("control","Control wire","q0",["q0","q1"])]
  }, ({bits,control}) => {
    if (!/^[01]{2}$/.test(bits)) throw Error("Enter two bits in q0 q1 order.");
    const c = Number(control[1]), t = 1-c, input = parseInt([...bits].reverse().join(""),2);
    const first = (input ^ (((input >> c) & 1) << t)).toString(2).padStart(2,"0").split("").reverse().join("");
    const prep = [1,0].filter(q => (input >> q) & 1).map(x);
    return {ops:[...prep,cx(c,t),cx(c,t)],at:prep.length+1,
      question:"Starting at "+bits+", what changes when "+control+" controls q"+t+"?",
      answer:"One CNOT gives "+first+"; the second restores "+bits+". The control bit never changes.",
      stages:[stage(prep.length,"Set the input","The prepared register reads "+bits+"."),
        stage(prep.length+1,"Switch once",control+" controls q"+t+"."),stage(prep.length+2,"Undo","Repeat the same switch and compare with the input.")]};
  }, {key:"bits",label:"Input bits",hint:"Read left to right: q0, q1."});

  const purity = lesson({
    key:"local-purity",module:"Foundations",short:"Bell pairs and purity",title:"A pure pair can contain a mixed qubit",n:2,readout:[0],
    source:"LOG 8490 Lecture 1, Introduction to Quantum Computing; Lecture 6, Quantum Hardware and Error Correction (purity extension); "+notes+", printed p. 158."
  }, {
    intro:"A qubit can lose local coherence when its partner records which branch it took. This is decoherence in miniature: it works like a measurement whose result is lost.",
    task:"Choose the preparation angle. Repeat with the branch marker on and off, without changing the angle. Then add a relative phase of 45 degrees: where can you still see it?",
    read:"Inspect q0's Bloch vector, not just its Z histogram. A pure qubit has a unit-length Bloch vector.",
    fixed:"q0 carries the signal; q1 starts at zero and plays the role of the environment.",fields:[angle("theta","Preparation angle",90),
      angle("phase","Relative phase before marking",0),choice("marker","Mark the branch on q1","On",["On","Off"])]
  }, ({theta,phase,marker}) => {
    // The optional phase gate follows the example H, P(pi/4), CNOT: the marker hides it.
    const marked = marker === "On", p = Math.sin(rad(theta)/2)**2, twist = Number(phase) ? [rot("rz",0,rad(phase))] : [];
    const prepared = 1+twist.length;
    return {ops:[ry(0,rad(theta)),...twist,...(marked ? [cx(0,1)] : [])],at:prepared+Number(marked),
      question:"If P(q0=1) stays at "+show(p)+", must q0 still be pure?",
      answer:(marked ? "Tracing out the branch marker leaves a diagonal state. Local purity = (1 − p)² + p² = "+show((1-p)**2+p**2)+". The full pair is pure." :
        "Without the marker the two wires stay separable. Local purity = 1 even if both outcomes occur.")+
        (twist.length ? (marked ? " The relative phase of "+degrees(phase)+" has left q0's own state: its off-diagonal terms are zero for every phase." :
          " The relative phase of "+degrees(phase)+" is visible in q0's arrow, which has turned around Z.") : ""),
      stages:[stage(prepared,"Prepare q0","Before coupling, q0 is pure and P(1) = "+show(p)+(twist.length?". Its arrow carries a relative phase of "+degrees(phase)+".":".")),
        ...(marked?[stage(prepared+1,"Ignore the marker","CNOT correlates the branch labels. Inspect q0 alone, then the pair.")]:[])]};
  }, selectPresets("Probability of the 11 branch","Presets enable the CNOT branch marker.",
    {"0":{theta:"0"},"1/4":{theta:"60"},"1/2":{theta:"90"}}));

  const pairFaults = ["None","Bit flip on q0","Phase flip on q0"];
  const fidelity = lesson({
    key:"bell-fidelity",module:"Foundations",short:"Bell-state fidelity",title:"Test a Bell pair against its target",n:2,
    source:"LOG 8490 Lecture 7, Quantum Software Engineering Research (expanded introduction: fidelity)."
  }, {
    intro:"A Bell source can pass a Z-histogram check even when its relative phase is wrong.",
    task:"Disturb the prepared pair with a Pauli fault and a tunable phase offset. Test it against the undisturbed pair.",
    read:"After the inverse target circuit, P(00) is the squared overlap with the target. This site calls that number the fidelity: the squared overlap |⟨target|state⟩|².",
    fixed:"The reference is always (|00⟩ + |11⟩)/√2.",fields:[choice("fault","Pauli fault",pairFaults[2],pairFaults),
      angle("phase","Additional q0 phase offset",0)]
  }, ({fault,phase}) => {
    const flip = fault===pairFaults[1], sign = fault===pairFaults[2];
    const errors = [...(flip?[x(0)]:sign?[z(0)]:[]),...(+phase?[rot("rz",0,rad(phase))]:[])];
    const score = flip?0:(sign?Math.sin(rad(phase)/2):Math.cos(rad(phase)/2))**2;
    const end = 4+errors.length;
    return {ops:[h(0),cx(0,1),...errors,cx(0,1),h(0)],at:end,
      metric:metric("P(00) at this step (the final step gives the squared overlap with the target)",p=>p[0]),
      question:"How much of the disturbed state still overlaps the original Bell pair?",
      answer:"P(00) after inverse preparation is "+show(score)+". "+(flip?"The bit flip moves both branches outside the target subspace.":"The relative phase determines how much of the pair returns to 00."),
      stages:[stage(2,"Prepare the reference","H and CNOT produce equal, in-phase 00 and 11 branches."),
        ...(errors.length?[stage(2+errors.length,"Disturb the pair",fault+"; additional phase "+degrees(phase)+".")]:[]),
        stage(end,"Measure the overlap","Undo the reference CNOT and H before reading both wires.")]};
  }, selectPresets("Change to prepared pair","Presets apply a single fault with no additional phase.",
    Object.fromEntries(pairFaults.map(fault=>[fault,{fault}]))));

  const locations = ["None","q0","q1","q2","q0+q1","q0+q2","q1+q2","q0+q1+q2"];
  const syndrome = lesson({
    key:"bit-syndrome",module:"Error correction",short:"Parity syndromes",title:"Locate a bit flip without reading the data",n:5,readout:[3,4],
    source:"LOG 8490 Lecture 6, Quantum Hardware and Error Correction; "+notes+", printed p. 186."
  }, {
    intro:"Two adjacent parity checks locate a single flipped data wire without learning the logical bit.",
    task:"Choose a logical input. Toggle X errors on the three marked circuit positions: none, one, two or all three. Compare the actual error pattern with what a single-error decoder would infer.",
    read:"Measure only auxiliary wires q3 and q4, not data wires q0, q1, q2. Read the displayed syndrome left to right as q3 q4. q3 records q0 XOR q1; q4 records q1 XOR q2. A check bit 0 means its two data bits agree, and 1 means they disagree.",
    fixed:"Assume at most one X error: syndrome q3 q4 = 00 → no X error; 10 → X on q0; 11 → X on q1; 01 → X on q2. These checks do not detect Z errors. This example extracts the syndrome only; it does not apply a correction.",fields:[choice("state","Logical input","+",
      ["0","1","+","-","+i"]),choice("fault","Bit flip location","q1",locations)]
  }, ({state,fault}) => {
    const prep = state==="0"?[]:state==="1"?[x(0)]:[h(0),...(state==="-"?[z(0)]:state==="+i"?[gate("s",0)]:[])];
    const errors=fault==="None"?[]:fault.split("+").map(w=>Number(w.slice(1))),encoded=prep.length+2,start=encoded+errors.length;
    const [a,b,c]=[0,1,2].map(q=>Number(errors.includes(q))),bits=String(a^b)+String(b^c),inferred={"00":"no X error","10":"X on q0","11":"X on q1","01":"X on q2"}[bits];
    return {ops:[...prep,cx(0,1),cx(0,2),...errors.map(x),cx(0,3),cx(1,3),cx(1,4),cx(2,4)],at:start+4,
      circuitStory:{title:"Find the faulty wire without measuring the stored qubit",purpose:"The task is to locate at most one X error while preserving the amplitudes of one encoded logical qubit. q0, q1 and q2 hold the encoded data; q3 and q4 start at 0 and collect the two parity checks. "+(!errors.length?"No fault is injected in this configuration.":"Selected deliberate faults: "+errors.map(q=>"X on q"+q).join(", ")+". These are not recovery gates."),
        steps:[
          {at:prep.length,title:"1. Prepare the logical input",text:prep.length?(prep.length===1?"Gate 1 prepares ":"Gates 1–"+prep.length+" prepare ")+ket(state)+" on q0; q1–q4 are still 0. This is the information we want to preserve.":"No preparation gate is needed: the chosen input is |0⟩ on q0."},
          {at:encoded,title:"2. Encode across three data wires",text:"Gates "+(prep.length+1)+" and "+encoded+" are CNOT(q0→q1) and CNOT(q0→q2). They map α|0⟩ + β|1⟩ to α|000⟩ + β|111⟩. They do not make three independent copies of the unknown input."},
          {at:start,title:"3. Inject the selected errors",text:!errors.length?"No X error is selected; the data stays in the code space.":errors.map((q,i)=>"Gate "+(encoded+i+1)+" applies X to q"+q).join(". ")+". The diagnosis is computed from the circuit, not copied from the selector."},
          {at:start+2,title:"4. Store the first parity in q3",text:"Gates "+(start+1)+" and "+(start+2)+" target q3. Starting at 0, it becomes q0 XOR q1: 0 if those data bits agree, 1 if they differ. Neither data wire is measured."},
          {at:start+4,title:"5. Store the second parity in q4",text:"Gates "+(start+3)+" and "+(start+4)+" target q4. It becomes q1 XOR q2. Now measure only q3 and q4 and use the syndrome table below."}
        ]},
      question:"With logical input "+ket(state)+", which checks detect the chosen fault?",
      answer:"The syndrome q3 q4 is "+bits+": q3 = "+bits[0]+" checks q0 against q1; q4 = "+bits[1]+" checks q1 against q2. A decoder assuming at most one X would infer "+inferred+". "+(errors.length>1?"That inference is WRONG for the selected multi-error pattern. ":"")+"Both components of the encoded superposition have the same two parities. These checks do not measure the logical amplitudes. However, two X errors can imitate one X error, and three X errors produce 00. No correction has been applied.",
      stages:[stage(prep.length,"Prepare the logical input","Prepare "+ket(state)+" on q0. This logical qubit is the information to protect."),stage(encoded,"Encode the input","The two CNOTs produce α|000⟩ + β|111⟩ on data wires q0, q1, q2; q3 and q4 are still 0."),
        ...(errors.length?[stage(start,"Inject the selected errors","Apply X to "+errors.map(q=>"q"+q).join(", ")+".")]:[]),
        stage(start+2,"Check the first pair","q3 stores q0 XOR q1."),stage(start+4,"Check the second pair","q4 stores q1 XOR q2. The checks locate but do not correct a single X.")]};
  }, selectPresets("Bit flip location","Presets use the logical |+⟩ state.",Object.fromEntries(locations.map(fault=>[fault,{fault}]))));

  const recoveryFaults = ["None","X on q0","X on q1","X on q2","Z on q0","X on q0 and q1","X on q0 and q2","X on q1 and q2","X on q0 and q1 and q2"];
  const recovery = lesson({
    key:"repetition-recovery",module:"Error correction",short:"Repetition-code recovery",title:"Recover a qubit and find the code's limit",n:3,readout:[0],
    source:"LOG 8490 Lecture 7, Quantum Software Engineering Research (repetition codes)."
  }, {
    intro:"A three-bit majority vote protects against one X, but a single test state can hide an uncorrected logical fault. One way to recover is to measure the syndrome and then apply X; here a Toffoli gate (an X on q0 controlled by both other wires) takes the same majority vote without a measurement. If each wire flips independently with probability p, the vote fails with probability 3p² − 2p³, which is below p whenever p < 1/2.",
    task:"Design a test state with RY then RZ. Choose a fault and check whether decoding actually restores your state.",
    read:"After inverse preparation, read q0 alone. A pass on one input does not prove recovery for every input.",
    fixed:"Three data wires; the two decoded check wires are not required to return to zero.",
    fields:[angle("theta","Input polar angle",60),angle("phase","Input relative phase",0),
      choice("fault","Fault after encoding",recoveryFaults[1],recoveryFaults)]
  }, ({theta,phase,fault}) => {
    const t=rad(theta), a=rad(phase), i=recoveryFaults.indexOf(fault);
    const errors=fault==="None"?[]:fault==="Z on q0"?[z(0)]:[...fault.matchAll(/q([012])/g)].map(m=>x(Number(m[1])));
    const prep=[ry(0,t),...(a?[rot("rz",0,a)]:[])], undo=[...(a?[rot("rz",0,-a)]:[]),ry(0,-t)];
    const ops=[...prep,cx(0,1),cx(0,2),...errors,cx(0,1),cx(0,2),gate("ccx",1,2,0),...undo];
    const majority=ops.length-undo.length, pass=i<4?1:i===4?Math.cos(t)**2:(Math.sin(t)*Math.cos(a))**2;
    return {ops,at:ops.length,question:i===0?"With no fault injected, does majority recovery leave this test input intact?":"Does majority recovery undo "+fault+" for this test input?",
      answer:(i<4?"The logical state is restored.":i===4?"A logical Z survives; a Z eigenstate would hide it.":"A logical X survives; an X eigenstate would hide it.")+
        " For this input the final P(q0=0) is "+show(pass)+".",
      stages:[stage(prep.length+2,"Encode","The logical 1 branch has probability "+show(Math.sin(t/2)**2)+"."),
        stage(majority-1,"Decode the checks","Two CNOTs store each neighbor's disagreement with q0."),
        stage(majority,"Take the majority","Toffoli flips q0 when both neighbors disagree with it."),
        stage(ops.length,"Test the input","Undo the chosen preparation on q0 in reverse order.")]};
  }, selectPresets("Fault after encoding","Presets test the RY(60 degrees) state.",Object.fromEntries(recoveryFaults.map(fault=>[fault,{fault}]))));

  const vqe = lesson({
    key:"vqe-energy",module:"Optimization",short:"One-qubit VQE",title:"Find the lowest variational energy",n:1,parameter:"Trial angle",
    source:"LOG 8490 Lecture 11, VQE-QAOA; "+notes+", printed p. 169."
  }, {
    intro:"A trial state has an average energy. Which angle lowers that average depends on the Hamiltonian.",
    task:"Pick a Hamiltonian and prepare a trial angle; compare its energy with a second angle.",
    read:"Use the final energy metric. Compare it to -1, the lowest eigenvalue of each listed Hamiltonian.",
    fixed:"One spin and one trial RY; this is a manual energy evaluation, not an optimizer run.",
    fields:[choice("hamiltonian","Hamiltonian","Z",["Z","-Z","X","-X"]),angle("theta","Trial angle",60)]
  }, ({hamiltonian,theta}) => {
    const xb=hamiltonian.endsWith("X"), sign=hamiltonian.startsWith("-")?-1:1;
    const ops=[ry(0,rad(theta)),...(xb?[h(0)]:[])];
    const best=xb?(sign<0?90:-90):(sign<0?0:180);
    return {ops,at:ops.length,metric:metric(xb?"Signed readout at this step (the final step gives the expected energy)":"Expected energy",p=>sign*(p[0]-p[1])),
      question:"Which rotation minimizes the energy of "+hamiltonian+"?",
      answer:"The energy is "+(sign<0?"-":"")+(xb?"sin(theta)":"cos(theta)")+". A trial angle of "+best+" degrees reaches -1.",
      stages:[stage(0,"Choose a trial state","Prepare a candidate ground state using one Y rotation."),
        stage(1,"Prepare the candidate",xb?"Before readout, change from the X basis to the Z basis.":"Read the two Z outcomes and weight them by their energies."),
        ...(xb?[stage(2,"Read X","H converts X into a Z measurement. Now read the signed probability difference.")]:[])]};
  }, selectPresets("Hamiltonian","Sweep the angle to minimize energy, not a particular histogram bar.",{"Z":{hamiltonian:"Z"},"-Z":{hamiltonian:"-Z"}}));

  const qaoa = lesson({
    key:"qaoa-maxcut",module:"Optimization",short:"One-edge MaxCut",title:"Cut one edge with one QAOA layer",n:2,
    source:"LOG 8490 Lecture 11, VQE-QAOA, and its QAOA supplement."
  }, {
    intro:"Two sites share one link. Putting them on different sides scores one point; equal sides score zero.",
    task:"Choose the phase angle gamma and the mixing angle beta independently. Try changing only the sign of beta.",
    read:"At the end add P(01) and P(10). Compare with the same sum immediately before mixing.",
    fixed:"One edge, two wires, one cost/mixer layer; this is a single evaluation.",
    fields:[angle("gamma","Cost angle gamma",90),angle("beta","Mixer angle beta",22.5)]
  }, ({gamma,beta}) => {
    const g=rad(gamma), b=rad(beta);
    return {ops:[h(0),h(1),cx(0,1),rot("rz",1,-g),cx(0,1),rot("rx",0,2*b),rot("rx",1,2*b)],at:7,
      metric:metric("Expected cut: P(01) + P(10)",p=>p[1]+p[2]),
      question:"Will these angles favor equal or unequal bits?",
      answer:"Before mixing the expected cut is 1/2. After mixing it is (1 + sin(gamma) sin(4 beta))/2 = "+show((1+Math.sin(g)*Math.sin(4*b))/2)+".",
      stages:[stage(2,"Prepare four assignments","Two of the four assignments cut the edge."),
        stage(5,"Phase by parity","Compute parity, apply RZ(-gamma), then undo the parity calculation."),
        stage(7,"Mix and score","Each RX turns by twice beta; count unequal endpoints.")]};
  }, selectPresets("Cost and mixer angles","A cut scores one for unequal endpoints.",
    {"No cost phase":{gamma:"0"},"No mixing":{beta:"0"},"Favor a cut":{},"Favor an uncut edge":{beta:"-22.5"}}));

  // ML inputs are measured masses, not angles. The designer validates [0,10]
  // before this fixed, designer-chosen normalization is applied in radians.
  const mass = (key,label,value) => ({key,label:label+" (kg)",type:"number",value:String(value),min:0,max:10,step:"any",
    hint:"Measured parcel mass, from 0 to 10 kg. This chosen range maps to 0 through pi radians; out-of-range data are rejected, not clipped."});
  const massAngle = value => Math.PI * Number(value) / 10;
  const texNumber = n => show(n).replace(/e([+-]?\d+)$/, "\\times10^{$1}");
  const encodedMass = value => "\\(\\theta("+texNumber(Number(value))+")=\\pi\\frac{"+texNumber(Number(value))+"}{10}\\approx "+texNumber(massAngle(value))+"\\,\\mathrm{rad}\\)";
  const weightAngle = {key:"weight",label:"Shared model weight (radians)",type:"number",value:"0",min:-2*Math.PI,max:2*Math.PI,step:"any",
    hint:"An adjustable model parameter, not a mass. Enter radians; the same weight applies to every parcel."};

  const feature = lesson({
    key:"angle-feature",module:"Machine learning",short:"1. Encode a parcel",title:"From measured mass to a qubit",n:1,parameter:"Parcel mass",
    source:"LOG 8490 Lecture 12, Quantum Machine Learning (angle encoding)."
  }, {
    intro:"Encode a measured parcel mass, not a sensor angle. This step prepares data for later comparison or prediction; it does not learn or assign a route.",
    task:"Build 2.5 kg and 7.5 kg with Z readout, then repeat with X readout. Which readout separates these masses?",
    read:"Compare the signed difference between the probabilities of detector bits 0 and 1. The bits are not light/heavy labels on this page.",
    fixed:"One qubit. The chosen 0-10 kg range is divided by 10, then multiplied by pi to give radians. No trainable weight or fitting.",
    fields:[mass("feature","Parcel mass",2.5),choice("basis","Readout axis","Z",["Z","X"])]
  }, ({feature,basis}) => {
    const theta=massAngle(feature),xb=basis==="X",ops=[ry(0,theta),...(xb?[h(0)]:[])];
    const signed=xb?Math.sin(theta):Math.cos(theta),one=(1-signed)/2;
    return {ops,at:ops.length,metric:metric(xb?"X feature at final readout: P(0) - P(1)":"Z feature: P(0) - P(1)",p=>p[0]-p[1]),
      question:"For "+feature+" kg with "+basis+" readout, is 0 more likely, is 1 more likely, or are they equally likely?",
      answer:"For "+feature+" kg, "+encodedMass(feature)+". "+basis+" readout gives \\(P(1)\\approx "+texNumber(one)+"\\) and signed feature \\(P(0)-P(1)="+(xb?"\\sin":"\\cos")+"\\theta\\approx "+texNumber(signed)+"\\). For 2.5 kg versus 7.5 kg, Z separates the masses; X gives the same feature. Neither readout is a trained classifier.",
      stages:[stage(0,"Start from a known state","Prepare bit-state 0 on each fresh shot. The input is a measured mass in kg; scaling it is a classical calculation."),
        stage(1,"Encode the mass",encodedMass(feature)+". RY uses that angle so the amplitudes depend on this parcel's mass."),
        ...(xb?[stage(2,"Choose what to read","H converts the encoded state's X information into Z-detector probabilities. It changes the readout axis, not the raw mass.")]:[])]};
  });

  const kernel = lesson({
    key:"overlap-kernel",module:"Machine learning",short:"4. Compare two parcels",title:"Compare encoded parcel masses",n:1,
    source:"LOG 8490 Lecture 12, Quantum Machine Learning (quantum kernels); Quantum Machine Learning: A Hands-on Tutorial, section 3.2.2, printed pp. 77-79."
  }, {
    intro:"Compare two parcels using the squared overlap of their encoded states. This supplies a similarity score for a later kernel model, not a routing decision.",
    task:"Compare 7.5 kg with 2.5 kg. Then add 1 kg to both, staying within the chosen 0-10 kg range. Predict what stays unchanged.",
    read:"At the final step, the fraction of shots returning bit 0 estimates the kernel. Bit 0 means return to the starting state, not light; bit 1 is the other outcome, not heavy.",
    fixed:"Both masses use the same fixed normalization and RY encoder. No labels or learned weights are used in this comparison.",
    fields:[mass("query","Query parcel mass",7.5),mass("reference","Reference parcel mass",2.5)]
  }, ({query,reference}) => {
    const q=massAngle(query),r=massAngle(reference),apart=Math.abs(Number(query)-Number(reference));
    const overlap=apart===10?0:Math.cos((q-r)/2)**2;
    return {ops:[ry(0,q),ry(0,-r)],at:2,metric:metric("P(0) at this step (the final step gives the kernel)",p=>p[0]),
      overlapMeaning:"For "+query+" kg and "+reference+" kg, the squared overlap is "+
        (apart===0?"1. The two rotations cancel, so every final measurement returns 0.":
         apart===10?"0. The two encoded states are orthogonal, so every final measurement returns 1.":
         "about "+Number(overlap.toPrecision(6))+". This is the probability of measuring 0 at the end. Only the mass difference matters with this encoding."),
      question:"How similar are the encoded query of "+query+" kg and reference of "+reference+" kg?",
      answer:"The masses encode to "+show(q)+" and "+show(r)+" radians: \\(k=P(0)=\\cos^2\\!\\frac{\\theta_q-\\theta_r}{2}\\approx\\cos^2\\!\\frac{"+texNumber(q)+"-"+texNumber(r)+"}{2}\\approx "+texNumber(overlap)+"\\). This is the chance of detector bit 0, not the chance of a light parcel. The kernel is 1 for identical masses and 0 for opposite range endpoints.",
      stages:[stage(0,"Start from a known state","Each shot begins in bit-state 0. Normalize both raw masses with the same chosen 10 kg scale."),
        stage(1,"Encode the query",encodedMass(query)+". RY prepares the query state for "+query+" kg."),
        stage(2,"Undo the reference encoder","RY turns by "+show(-r)+" radians. Undoing the reference, rather than the query, makes return-to-zero probability measure how well their states match.")]};
  }, selectPresets("Parcel pair","Every pair uses the same chosen 0-10 kg range; compare the final return probability.",
    {"Same mass":{query:"2.5"},"5 kg apart":{},"Opposite range endpoints":{query:"10",reference:"0"}}));

  const classifier = lesson({
    key:"variational-classifier",module:"Machine learning",short:"2. Predict one route",title:"One prediction, before training",n:1,
    source:"LOG 8490 Lecture 12, Quantum Machine Learning (variational models)."
  }, {
    intro:"Make one routing prediction from a parcel mass and a chosen shared weight. This is inference: changing a weight by hand is not training.",
    task:"Keep the weight at zero and compare 2.5 kg with 7.5 kg. Then keep the mass fixed and change only the weight in radians.",
    read:"The final probability of bit 1 is the heavy-route score. A score at least one half predicts heavy (class 1); otherwise predict light (class 0). A single shot is not this decision.",
    fixed:"Known toy labels: below 5 kg is light; at or above 5 kg is heavy. One forward pass, no loss or optimizer. 3. Train circuit weights is the next page.",
    fields:[mass("feature","Parcel mass",2.5),weightAngle]
  }, ({feature,weight}) => {
    const theta=massAngle(feature),w=Number(weight),total=theta+w,score=Math.sin(total/2)**2;
    // Compare the angle at exact ties: sin^2(pi/4) can round below one half.
    const mod=Math.abs(total%(2*Math.PI)),predicted=mod>=Math.PI/2&&mod<=3*Math.PI/2?1:0;
    const known=Number(feature)>=5?1:0;
    return {ops:[ry(0,theta),ry(0,w)],at:2,metric:metric("Heavy-route score: P(1), not one shot",p=>p[1]),
      question:"With this fixed model weight, will the "+feature+" kg parcel be predicted light or heavy?",
      answer:encodedMass(feature)+". The heavy-route score is \\(p_w=P(1)=\\sin^2\\!\\frac{\\theta+w}{2}\\approx\\sin^2\\!\\frac{"+texNumber(theta)+"+("+texNumber(w)+")}{2}\\approx "+texNumber(score)+"\\). Predict "+(predicted?"heavy (class 1)":"light (class 0)")+"; the known toy label is "+(known?"heavy (class 1)":"light (class 0)")+". Exactly one half predicts heavy. No weight was fitted.",
      stages:[stage(0,"Keep data and model separate","The mass is measured in kg. The shared weight is a model setting in radians; it is not part of the parcel data."),
        stage(1,"Encode this parcel",encodedMass(feature)+". After this RY, \\(P(1)\\approx "+texNumber(Math.sin(theta/2)**2)+"\\)."),
        stage(2,"Apply the model and read","A second RY applies the shared weight of "+show(w)+" radians. Repeated shots estimate the heavy-route score; compare it with one half to predict a route.")]};
  }, selectPresets("Chosen model weight","Use a 2.5 kg parcel. These are manual settings in radians, not learned weights.",
    [["Cancel this parcel's encoding",{weight:String(-Math.PI/4)}],["Zero weight",{}],["Shift toward heavy",{weight:String(Math.PI/2)}]]));

  return [interference,cnot,purity,fidelity,syndrome,recovery,vqe,qaoa,feature,kernel,classifier];
})();

if (typeof module !== "undefined" && module.exports) module.exports = Lessons;
