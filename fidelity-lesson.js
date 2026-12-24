"use strict";
const FidelityLesson=(()=>{
  const isNode=typeof module!=="undefined"&&module.exports;
  const noiseEngine=()=>isNode?require("./noise-engine.js"):NoiseEngine;
  // P(a) = exp(i a/2) RZ(a). Drop that global phase only for noise calculations, never for CP or the editor.
  const noiseOp=op=>op.g==="p"&&op.q.length===1?{...op,g:"rz"}:op;
  function limitWarning(count){
    const max=noiseEngine().limits.gates;
    return count>max?"This circuit expands to "+count+" elementary gates. Shorten it to at most "+max+" for noise simulation, timing or transfer.":"";
  }
  function noiseProgram(program,selectedCount=0){
    // A checkpoint executes both the prefix and the selected gate's expansion.
    const warning=limitWarning(program.ops.length+selectedCount);
    if(warning)throw Error(warning);
    return {...program,ops:program.ops.map(noiseOp)};
  }
  const number=x=>Number(x.toPrecision(8)).toString();
  const word=(i,n)=>i.toString(2).padStart(n,"0").split("").reverse().join("");
  // Clean only the worked example, after calculating the full-precision fidelity.
  // A cancelled amplitude can leave first-order residue in coherences, but
  // populations and the corresponding pure-state contributions are quadratic.
  function displayCheckpoint(r,beforeCount,selectedCount){
    if(!r.exactTurns)return; // A free rotation can prepare an arbitrarily small amplitude.
    const {up,down}=r.channel;
    function clean(v,gates,...matrices){
      const eps=NoiseEngine.amplitudeRoundoff(gates);
      for(let i=0;i<r.d;i++){
        if(Math.hypot(v[2*i],v[2*i+1])>eps)continue;
        v[2*i]=v[2*i+1]=0;
        for(const rho of matrices)for(let j=0;j<r.d;j++){
          if(i===j&&(up||down))continue; // A physical decay tail is not gate roundoff.
          for(const k of [2*(i*r.d+j),2*(j*r.d+i)]){
            if(Math.hypot(rho[k],rho[k+1])<=(i===j?eps**2:eps))rho[k]=rho[k+1]=0;
          }
        }
        if(v===r.idealAfter){
          const term=r.terms[i];
          term.re=term.im=0;
          if(Math.hypot(...term.rhoPsi)<=eps)term.rhoPsi=[0,0];
        }
      }
    }
    clean(r.idealBefore,beforeCount,r.before);
    clean(r.idealAfter,beforeCount+selectedCount,r.gateOnly,r.after);
    for(const column of r.columns)clean(column,selectedCount);
  }
  function calculationCode(p,counts,shots){
    return `function distributionFidelity(p, q) {
  if (p.length !== q.length || !p.length) throw Error("Match the outcomes first.");
  for (const v of [p, q]) {
    if (!v.every(x => Number.isFinite(x) && x >= 0 && x <= 1) ||
        Math.abs(v.reduce((a, b) => a + b, 0) - 1) > 1e-10)
      throw Error("Use normalized nonnegative probabilities.");
  }
  const overlap = p.reduce((s, probability, i) => s + Math.sqrt(probability * q[i]), 0);
  return Math.min(1, overlap ** 2);
}

const p = ${JSON.stringify(p)};
const counts = ${JSON.stringify(counts)};
const q = counts.map(c => c / ${shots});
console.log(distributionFidelity(p, q));`;
  }
  function calculate(program,noise,{shots=1000,basis="Z",rng=Math.random}={}){
    const E=noiseEngine(),circuit=noiseProgram(program),report=E.runDistribution(circuit,noise,{shots,basis,zne:false,pec:false,rng});
    const state=E.evaluate(circuit,noise),p=report.idealProbabilities,q=report.raw.frequencies;
    const terms=p.map((x,i)=>({index:i,p:x,count:report.raw.counts[i],q:q[i],root:Math.sqrt(x*q[i])}));
    return {report,state,terms,sum:terms.reduce((s,t)=>s+t.root,0),
      exactF:E.hellingerFidelity(p,report.raw.exact),sampledPairF:E.hellingerFidelity(report.ideal.frequencies,q)};
  }
  const defaultProgram={n:2,ops:[{g:"ry",q:[0],a:.9},{g:"ry",q:[1],a:.4},{g:"cx",q:[0,1]},{g:"rz",q:[1],a:.7}]};
  function timingCode(program,noise,basis,shots){
    return `// Run in this page's developer console: Ket and NoiseEngine are loaded.
const program = ${JSON.stringify(noiseProgram(program))};
const noise = ${JSON.stringify(noise)};
const basis = ${JSON.stringify(basis)}, shots = ${shots};
function execute(noisy) {
  // Readout-only noise applies detector flips to ideal basis probabilities.
  const p = NoiseEngine.distribution(program, noisy ? noise : {...noise, p:0, time:0}, basis).probabilities;
  return Ket.sample(p, shots);
}
for (let i=0; i<3; i++) { execute(false); execute(true); }
const durations = [[], []];
for (let round=0; round<7; round++) {
  for (const side of (round % 2 ? [1,0] : [0,1])) {
    const start = performance.now();
    execute(Boolean(side));
    durations[side].push(performance.now() - start);
  }
}
for (const [i, label] of ['Ideal','Noisy'].entries()) {
  const sorted = [...durations[i]].sort((a,b) => a-b);
  console.log(label, 'ms:', durations[i], 'median:', sorted[3]);
}`;
  }
  const sessions=new WeakMap(),snapshots=new WeakMap();
  function evidence(root){
    const page=snapshots.has(root)?root:root?.querySelector?.("[data-fidelity-lesson]");
    return snapshots.get(page)?.()??"";
  }
  function runSummary(r){
    const d=r.report;
    return [
      "Noisy frequencies vs exact ideal: F_H = "+number(d.raw.hellinger)+"; TVD = "+number(d.raw.tvd),
      "Exact noisy vs ideal F_H = "+number(r.exactF)+"; sampled noisy vs sampled ideal F_H = "+number(r.sampledPairF),
      "State fidelity = "+number(r.state.fidelity)+"; noisy register purity = "+number(r.state.purity),
      "Outcome (q0 first): ideal count / noisy count",
      ...d.raw.counts.map((count,i)=>word(i,d.n)+": "+d.ideal.counts[i]+" / "+count)
    ].join("\n");
  }
  function mount(root,owner=root){
    const saved=sessions.get(owner)||{editor:defaultProgram,noise:{kind:"depolar",p:.08,time:5,t1:80,t2:60},shots:1000,basis:"Z"};sessions.set(owner,saved);
    const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
    const formula=tex=>{const n=el("div",null,"qm-equation");n.append(QuantumMath.tex(tex,tex,true));return Foundation.watchMath(n);};
    const button=(label,fn)=>{const b=el("button",label);b.type="button";b.onclick=fn;return b;};
    const section=(label,title)=>{const s=el("section");s.append(el("p",label,"eyebrow"),el("h2",title));root.append(s);return s;};
    root.className="fl-lesson";root.dataset.fidelityLesson="";
    root.append(el("h2","Does your circuit survive noise?"),el("p","Fidelity is a comparison, not a property reserved for Bell states. Build any circuit supported here, keep its gates fixed, and change only the environment. Start with its ideal probability distribution, then measure many fresh noisy executions and quantify the difference."));
    const build=section("01 / Same program","Build the state you want to evaluate"),host=el("div");
    build.append(el("p","All wires start at |0⟩. Drag gates to prepare a product state, a superposition or an entangled state. This exact density-matrix experiment supports 1–5 qubits and up to 128 elementary gates after decomposition; it is a browser simulation, not a QPU run."),host);
    const examples=el("div",null,"fl-examples");build.append(examples);
    const design=section("02 / Two environments","Set the noise and the sampling budget"),form=el("form",null,"fl-form"),controls={};
    function field(name,label,value,choices){const l=el("label"),c=el(choices?"select":"input");l.append(el("span",label),c);c.name=name;c.dataset.fidelityControl=name;if(choices)choices.forEach(([v,t])=>c.add(new Option(t,v)));else{c.type="number";c.required=true;c.step="any";}c.value=value;form.append(l);controls[name]=c;return c;}
    field("kind","Noise channel",saved.noise.kind,Object.entries(NoiseEngine.names));
    for(const [k,label] of Object.entries(NoiseEngine.fields))field(k,label,saved.noise[k]);
    field("shots","Shots per environment",saved.shots).min=1;controls.shots.max=8192;controls.shots.step=1;
    field("basis","Measurement basis (all wires)",saved.basis,[["Z","Z · 0 / 1"],["X","X · + / −"],["Y","Y · +i / −i"]]);
    const run=el("button","Run this circuit: ideal and noisy","primary");run.type="submit";form.append(run);
    const model=el("p"),status=el("p");status.setAttribute("role","status");status.dataset.fidelityStatus="";design.append(form,model,status);
    const how=section("03 / Metric","From counts to fidelity"),cards=el("div",null,"fl-equations");how.append(cards);
    const card=(title,text,tex)=>{const s=el("section");s.append(el("h3",title),el("p",text),formula(tex));cards.append(s);return s;};
    card("Hellinger distribution fidelity","pₓ is the exact ideal probability. cₓ is the noisy count out of N independent shots; q̂ₓ = cₓ/N. Include every output, including zero counts. Multiply, take square roots, add, then square.",String.raw`\widehat q_x=\frac{c_x}{N},\qquad F_H(p,\widehat q)=\left(\sum_x\sqrt{p_x\widehat q_x}\right)^2`);
    card("TVD: how much probability moved?","Fidelity ranges from 0 (no overlap) to 1 (identical distributions). TVD reverses that sense: 0 means identical. Both depend on the measurement basis.",String.raw`\operatorname{TVD}(p,\widehat q)=\frac12\sum_x|p_x-\widehat q_x|`);
    how.append(el("p","Even ideal finite-shot counts fluctuate. The primary score compares noisy counts / N with the exact ideal probabilities, not with a second noisy estimate of the reference. We also print the empirical-vs-empirical score separately. More shots reduce sampling variation, not physical noise."));
    const worked=section("04 / Selected gate","Calculate what this gate does"),workedBody=el("div");worked.dataset.gateCalculation="";worked.append(el("p","Select a numbered gate in the circuit above. This calculation follows that exact gate and angle, with the noise settings from step 2. It is an exact checkpoint calculation, not a new shot experiment."),workedBody);
    const result=section("05 / Execute and inspect","Your distributions and worked calculation"),chart=el("div"),calculation=el("div",null,"fl-result"),states=el("div");
    result.append(chart,calculation,states);
    const timing=section("06 / Running time","Time this same circuit, not a fixed example"),timingBody=el("div"),timingStatus=el("p");timingStatus.setAttribute("role","status");
    timing.append(el("p","After three warm-ups, the benchmark measures seven executions per environment. The timer includes browser-side circuit preparation, probability calculation and sampling. It excludes rendering, backend transpilation, queueing and QPU execution. A QPU is the quantum processor itself. Transpilation rewrites a circuit using the gates and qubit connections a device supports."),
      el("p","For gate noise, the simulator propagates a density matrix. For readout-only noise, it applies detector flips to the ideal probabilities instead."),timingBody,timingStatus);
    const timeButton=button("Benchmark this circuit",async()=>{
      const stamp=token;timeButton.disabled=true;timingStatus.textContent="Warming up, then measuring seven runs per environment...";
      try{readSettings();await new Promise(resolve=>setTimeout(resolve,25));if(disposed||stamp!==token)return;
        const circuit=noiseProgram(selection.program);
        const execute=k=>Ket.sample(NoiseEngine.distribution(circuit,k?saved.noise:{...saved.noise,p:0,time:0},saved.basis).probabilities,saved.shots);
        const r=SoftwarePractice.timeBatches(execute,1),resolution=SoftwarePractice.timerStep(),ms=x=>SoftwarePractice.timeText(x,resolution);
        timingBody.replaceChildren(table(["Run","Ideal ms","Noisy ms"],r.times[0].map((x,i)=>[i+1,ms(x),ms(r.times[1][i])])),
          el("pre","Ideal median = "+ms(r.medians[0])+" ms\nNoisy median = "+ms(r.medians[1])+" ms\nSeven values sorted; the median is the fourth value.\nTimer step observed: "+(resolution?ms(resolution)+" ms":"unresolved")+". Zero means below timer resolution, not zero work."));
        const code=el("details");code.append(el("summary","Actual timing procedure with your circuit and settings"),el("pre",timingCode(selection.program,saved.noise,saved.basis,saved.shots)));timingBody.append(code);timingStatus.textContent="Fresh measurements on this browser. Repeating the benchmark will give different times.";
      }catch(e){timingStatus.textContent=e.message;}finally{if(stamp===token)timeButton.disabled=!valid;}
    });timing.insertBefore(timeButton,timingBody);
    const next=section("07 / Ask the next question","A good histogram is not the whole story");
    next.append(el("p","A phase error can leave all Z probabilities unchanged. For example, |+⟩ and |−⟩ both give 50/50 in Z, so their distribution fidelity is 1, although their quantum state fidelity is 0. Load “Phase error hidden in Z” and switch Z to X: the error becomes visible."),
      formula(String.raw`F(\rho,\sigma)=\left(\operatorname{Tr}\sqrt{\sqrt\rho\,\sigma\sqrt\rho}\right)^2`),
      el("p","For this experiment the ideal state ψ is pure, while the noisy output ρ may be mixed. The simulator knows ρ, so it can calculate the true state overlap below. Hardware counts in one basis do not give this quantity; additional characterization is needed."),
      formula(String.raw`F_{\rm state}=\langle\psi|\rho_{\rm noisy}|\psi\rangle,\qquad F(|\psi\rangle,|\phi\rangle)=|\langle\psi|\phi\rangle|^2`));
    const links=el("div",null,"fl-next");next.append(links);
    const debugging=el("a","Find where a program diverges → Debugging");debugging.href="#lab=debugging";links.append(debugging);
    const transfer=button("Take this circuit to quantum noise",()=>{
      try{readSettings();NoiseStudio.state.update("noise-compare",{program:noiseProgram(selection.program),noise:saved.noise,shots:saved.shots,basis:saved.basis,wire:0});location.hash="lab=noise-compare";}
      catch(e){status.textContent=e.message;}
    });links.append(transfer);
    next.append(el("p","The transfer button explicitly replaces the noise module's shared experiment with this circuit and noise model. From Compare executions, you can use that same experiment for zero-noise extrapolation (ZNE) and probabilistic error cancellation (PEC). Mitigation reduces bias in estimates; it does not repair the already measured quantum state."));
    const refs=el("details");refs.append(el("summary","Metric definitions and public references"));
    for(const [title,url] of [["Hellinger fidelity (Qiskit definition)","https://quantum.cloud.ibm.com/docs/en/api/qiskit/quantum_info#hellinger_fidelity"],["Quantum state fidelity (squared convention)","https://quantum.cloud.ibm.com/docs/en/api/qiskit/quantum_info#state_fidelity"],["Application-Oriented Performance Benchmarks for Quantum Computing","https://arxiv.org/abs/2110.03137"],["SupermarQ: A Scalable Quantum Benchmark Suite","https://arxiv.org/abs/2202.11045"]]){const p=el("p"),a=el("a",title);a.href=url;a.target="_blank";a.rel="noopener noreferrer";p.append(a);refs.append(p);}next.append(refs);
    let token=0,disposed=false,selection=null,valid=false,summary="";
    function invalidate(){
      token++;summary="";chart.replaceChildren();states.replaceChildren();timingBody.replaceChildren();
      calculation.replaceChildren(el("p","No result for the current settings. Run the circuit to collect fresh counts."));
      timingStatus.textContent="Not timed for the current settings.";
      delete calculation.dataset.distributionFidelity;delete states.dataset.stateFidelity;
      run.disabled=timeButton.disabled=transfer.disabled=!valid;
    }
    function explain(){
      const ranges=NoiseEngine.inputRanges(controls.kind.value);
      if(ranges.p)controls.p.parentElement.firstChild.textContent=NoiseEngine.strength[controls.kind.value];
      for(const key of ["p","time","t1","t2"]){
        const input=controls[key],range=ranges[key];
        input.parentElement.hidden=input.disabled=!range;input.required=!!range;
        if(range)[input.min,input.max]=range;
      }
    }
    function readSettings(){
      const n={...saved.noise,kind:controls.kind.value};
      for(const k of Object.keys(NoiseEngine.inputRanges(n.kind))){if(!controls[k].value.trim())throw Error("Complete the noise settings.");n[k]=Number(controls[k].value);}
      const shots=Number(controls.shots.value);if(!Number.isInteger(shots)||shots<1||shots>8192)throw Error("Use 1–8,192 whole shots per environment.");
      saved.noise=NoiseEngine.experimentNoise(n);saved.shots=shots;saved.basis=controls.basis.value;model.textContent=NoiseEngine.describe(n)+" Basis-analysis gates are ideal. No hidden device noise is added.";
    }
    const checkpoint=el("div",null,"sl-state");build.append(checkpoint);
    // Mount emits the final frame synchronously. Keep the previous cursor until we can seek.
    const restoreStep=saved.step;
    const bench=Foundation.mountCircuit(host,{program:saved.editor,maxQubits:5,maxOps:128,sampling:false,
      onUpdate:s=>{
        selection=s;
        saved.editor={n:s.program.n,ops:s.sequence};
        saved.step=s.step;
        checkpoint.replaceChildren(el("h3","Ideal checkpoint "+s.step+" / "+s.steps),StateLessons.stateDisplay(s.state,s.program.n),el("p","Labels read q0, q1, ... from left to right. The noisy comparison always uses the final checkpoint, not this inspection position."));
        showGateCalculation();
      },
      onChange:p=>{invalidate();if(valid)status.textContent=limitWarning(p.ops.length)||"Circuit changed. Previous scores cleared.";}});
    if(restoreStep!=null&&restoreStep!==selection.step)bench.seek(restoreStep);
    build.append(el("p","The editor's Play/Previous/Next controls inspect gate checkpoints. The comparison below always executes the complete circuit in both environments. Set shots and basis once, below. Controlled rotations and adjoint gates are decomposed into the simulator's elementary gates; noise is applied after those elementary gates."));
    function load(p,noise){
      bench.set(p);
      controls.kind.value=noise.kind;
      controls.basis.value="Z";
      if(noise.p!=null)controls.p.value=noise.p;
      updateSettings("Example loaded; edit any gate before running.");
    }
    examples.append(button("Unequal superposition",()=>load(defaultProgram,{kind:"depolar",p:.08})),button("Phase error hidden in Z",()=>load({n:1,ops:[{g:"h",q:[0]}]},{kind:"dephase",p:1})),button("Excited state and T1",()=>load({n:1,ops:[{g:"x",q:[0]}]},{kind:"t1"})));
    function table(headers,rows){const box=el("div",null,"ml-table"),t=el("table"),h=el("tr");headers.forEach(x=>h.append(el("th",x)));const head=el("thead");head.append(h);const body=el("tbody");rows.forEach(row=>{const tr=el("tr");row.forEach(x=>tr.append(el("td",x)));body.append(tr);});t.append(head,body);box.append(t);return box;}
    function showGateCalculation(){
      workedBody.replaceChildren();
      delete worked.dataset.selectedGate;delete worked.dataset.gateStateFidelity;
      // The last valid settings are retained for reentry, never for an invalid live form.
      if(!valid){workedBody.append(el("p","Complete valid noise settings to calculate this gate."));return;}
      if(!selection?.step){workedBody.append(el("p","No gate is selected yet. Choose gate 1 (or Next frame) to see its matrix and numerical calculation. At step 0 all amplitudes except the all-zero amplitude are zero; no noise channel has been applied."));return;}
      try{
        const s=selection,op=s.sequence[s.step-1],r=NoiseEngine.gateCalculation(noiseProgram(s.beforeProgram,s.selectedOps.length),s.selectedOps.map(noiseOp),saved.noise),complex=(re,im)=>Ket.format.complex(re,im);
        displayCheckpoint(r,s.beforeProgram.ops.length,s.selectedOps.length);
        workedBody.append(el("h3","Gate "+s.step+": "+op.name.toUpperCase()+" on "+op.q.map(q=>"q"+q).join(", ")+(op.a==null?"":"; angle = "+number(op.a)+" rad")),
          el("p","1. Apply the selected gate to the ideal input state. The gate inspector beside the circuit shows its local matrix and parameter. Below, the amplitudes refer to the entire register."),
          formula(String.raw`|\psi_{k}\rangle=U_k|\psi_{k-1}\rangle`),StateLessons.stateDisplay(r.idealBefore,r.n),el("p","After this gate:"),StateLessons.stateDisplay(r.idealAfter,r.n));
        const multiply=el("details"),pick=el("select"),values=el("div"),pickLabel=el("label","Output amplitude to calculate ");
        pick.setAttribute("aria-label","Output amplitude to calculate");for(let i=0;i<r.d;i++)pick.add(new Option("|"+word(i,r.n)+"⟩",i));
        pickLabel.append(pick);multiply.append(el("summary","Multiply a matrix row by the incoming statevector"),formula(String.raw`\psi_{k,i}=\sum_j (U_k)_{ij}\,\psi_{k-1,j}`),pickLabel,values);
        const row=()=>{
          const i=+pick.value,output=complex(r.idealAfter[2*i],r.idealAfter[2*i+1]);
          values.replaceChildren(table(["Input j","Matrix entry Uᵢⱼ","Input amplitude ψⱼ","Product Uᵢⱼ ψⱼ"],r.columns.map((v,j)=>{const a=v[2*i],b=v[2*i+1],x=r.idealBefore[2*j],y=r.idealBefore[2*j+1];return [word(j,r.n),complex(a,b),complex(x,y),complex(a*x-b*y,a*y+b*x)];})),
            el("p","Add the last column: output amplitude for |"+word(i,r.n)+"⟩ "+(output.startsWith("≈")?"":"= ")+output+"."));
        };
        pick.onchange=row;row();
        workedBody.append(multiply,el("p","2. For the noisy state, apply the same gate, then the configured channel on each operand. Earlier noise is already included in the incoming density matrix."),formula(String.raw`\rho_k=\mathcal E_k(U_k\rho_{k-1}U_k^\dagger)`));
        if(op.name==="P"||s.sequence.slice(0,s.step).some(o=>o.name==="P"))workedBody.append(el("p","The exported P operation is represented by RZ, which differs only by a global phase. This numerical calculation uses that exported representation consistently; fidelities and probabilities are unchanged."));
        if(s.selectedOps.length>1)workedBody.append(el("p","This displayed gate expands into "+s.selectedOps.length+" elementary gates. Noise follows EACH elementary gate. The gate-only column omits all those new noise events; the final column includes them.","ml-caution"));
        const entries=el("details"),matrix=rho=>Array.from({length:r.d},(_,i)=>Array.from({length:r.d},(_,j)=>{const x=rho[2*(i*r.d+j)];return complex(i===j?Math.max(0,x):x,rho[2*(i*r.d+j)+1]);}).join("  ")).join("\n"),probability=(rho,i)=>number(Math.max(0,rho[2*i*(r.d+1)]));
        entries.append(el("summary","Density matrices: before / gate only / after noise (q0-first basis labels)"),el("p","Row and column order: "+Array.from({length:r.d},(_,i)=>word(i,r.n)).join(", ")),
          el("pre","Before gate:\n"+matrix(r.before)+"\n\nGate only, no new noise:\n"+matrix(r.gateOnly)+"\n\nAfter gate and noise:\n"+matrix(r.after)));workedBody.append(entries);
        workedBody.append(table(["x (q0 first)","Ideal amplitude before","Ideal amplitude after","Noisy P(x) before","After gate only","After gate + noise"],Array.from({length:r.d},(_,i)=>[word(i,r.n),complex(r.idealBefore[2*i],r.idealBefore[2*i+1]),complex(r.idealAfter[2*i],r.idealAfter[2*i+1]),probability(r.before,i),probability(r.gateOnly,i),probability(r.after,i)])));
        // The expectation of a density matrix is real. Bound roundoff only in the sum, not the terms.
        const imaginary=r.terms.reduce((s,t)=>s+t.im,0),roundoff=8*r.d*Number.EPSILON;
        workedBody.append(el("h4","3. Substitute these states into the state-fidelity formula"),formula(String.raw`F_k=\langle\psi_k|\rho_k|\psi_k\rangle=\sum_i\psi_{k,i}^*(\rho_k\psi_k)_i`),
          table(["i (q0 first)","Ideal ψᵢ","(ρψ)ᵢ","Contribution ψᵢ* (ρψ)ᵢ"],r.terms.map(t=>[word(t.i,r.n),complex(r.idealAfter[2*t.i],r.idealAfter[2*t.i+1]),complex(...t.rhoPsi),complex(t.re,t.im)])),
          el("pre","Sum of real contributions = "+number(r.fidelity)+"\nSum of imaginary contributions = "+number(Math.abs(imaginary)<=roundoff?0:imaginary)+"\nState fidelity after selected gate = "+number(r.fidelity)),
          el("p","A density matrix always makes ⟨ψ|ρ|ψ⟩ real. The imaginary contributions cancel; any tiny remainder from rounding is shown as zero."),
          el("p","This is the full-register state fidelity at the selected checkpoint, not distribution fidelity or a per-gate hardware calibration. Readout errors affect later counts, not this premeasurement state. The full-circuit sampling results below are separate."));
        worked.dataset.selectedGate=s.step;worked.dataset.gateStateFidelity=r.fidelity;
      }catch(e){workedBody.append(el("p",e.message));}
    }
    function updateSettings(message){
      explain();
      try{readSettings();valid=true;status.textContent=limitWarning(selection.program.ops.length)||message;}
      catch(e){valid=false;model.textContent="";status.textContent=e.message;}
      invalidate();showGateCalculation();
    }
    form.oninput=form.onchange=()=>updateSettings("Settings changed. Run again.");
    form.onsubmit=async e=>{
      e.preventDefault();if(!valid)return;
      invalidate();const id=token;run.disabled=true;status.textContent="Simulating the same gates twice and drawing independent shots…";
      try{
        readSettings();await new Promise(r=>setTimeout(r,25));if(disposed||token!==id)return;
        const r=calculate(selection.program,saved.noise,{shots:saved.shots,basis:saved.basis}),d=r.report;
        DistributionView.render(chart,d);
        calculation.replaceChildren(el("h3","Compute the score from this run"),
          table(["x (q0 first)","Exact ideal pₓ","Exact noisy qₓ","Noisy cₓ / N","Observed q̂ₓ","√(pₓ q̂ₓ)"],r.terms.map(t=>[word(t.index,d.n),number(t.p),number(d.raw.exact[t.index]),t.count+" / "+d.shots,number(t.q),number(t.root)])),
          formula(String.raw`F_H=\left(`+number(r.sum)+String.raw`\right)^2=`+number(d.raw.hellinger)),
          el("pre","Noisy frequencies vs exact ideal: F_H = "+number(d.raw.hellinger)+"\nTVD = "+number(d.raw.tvd)+"\nExact noisy probabilities vs exact ideal: F_H = "+number(r.exactF)+"\nIdeal sampled frequencies vs exact ideal: F_H = "+number(d.ideal.hellinger)+"\nNoisy sampled vs ideal sampled frequencies: F_H = "+number(r.sampledPairF)),
          el("p","The table shows rounded numbers; calculations use full precision. No score is computed from the rounded display."));
        const code=el("details");code.append(el("summary","Runnable JavaScript: the formula and this run's values"),el("pre",calculationCode(d.idealProbabilities,d.raw.counts,d.shots)+"\n// Output: "+d.raw.hellinger));calculation.append(code);
        states.replaceChildren(el("h3","Simulator-only cross-check: the state before readout"),el("p","State fidelity = "+number(r.state.fidelity)+"; noisy register purity = "+number(r.state.purity)+". These are calculated from the density matrix, not inferred from the histogram. Readout-only errors leave this premeasurement state unchanged."));
        states.dataset.stateFidelity=r.state.fidelity;calculation.dataset.distributionFidelity=r.exactF;
        summary=runSummary(r);
        status.textContent="Completed "+d.shots+" ideal and "+d.shots+" noisy shots on the same "+d.n+"-qubit circuit in "+d.basis+". Every displayed score uses this run.";
      }catch(e){status.textContent=e.message;}finally{if(id===token&&!disposed)run.disabled=false;}
    };
    updateSettings("Ready. Run the circuit to collect counts.");
    const snapshot=()=>{
      return [
        valid?saved.shots+" shots per environment; basis "+saved.basis+". "+NoiseEngine.describe(saved.noise):"Invalid settings: "+status.textContent,
        summary||"No result for the current settings.",
        Foundation.circuitSummary(selection.program.n,selection.sequence)
      ].join("\n");
    };
    snapshots.set(root,snapshot);
    return {evidence:snapshot,destroy(){disposed=true;token++;snapshots.delete(root);bench.destroy();}};
  }
  return {calculate,calculationCode,timingCode,mount,evidence};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=FidelityLesson;
