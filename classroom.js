/* Circuit regression uses exact ideal simulations; shot counts are a separate oracle. */
"use strict";
const Classroom = (() => {
  const K=typeof module!=="undefined"&&typeof require==="function"?require("./engine.js"):Ket;
  const tol=1e-8;
  function distance(a,b,roundoff){
    let re=0,im=0,tv=0,gain=0,loss=0;
    for(let i=0;i<a.length;i+=2){
      re+=a[i]*b[i]+a[i+1]*b[i+1];im+=a[i]*b[i+1]-a[i+1]*b[i];
      tv+=Math.abs(a[i]**2+a[i+1]**2-b[i]**2-b[i+1]**2)/2;
      if(roundoff){
        const p=a[i]**2+a[i+1]**2,q=b[i]**2+b[i+1]**2,delta=p-q;
        if(Math.abs(delta)>roundoff*(Math.sqrt(p)+Math.sqrt(q))){
          if(delta>0)gain+=delta;else loss-=delta;
        }
      }
    }
    // Either direction totals TVD. A tiny gain can survive when the loss rounds
    // away at probability one. Keep the unfiltered distance for the verdict.
    const fidelity=Math.min(1,re*re+im*im);
    return {fidelity,displayFidelity:roundoff&&Math.sqrt(fidelity)<=roundoff?0:fidelity,tv,displayTV:Math.max(gain,loss)};
  }
  function regress(ref,cand,all=false){
    if(ref.n!==cand.n)throw Error("Wire counts differ. Match the register sizes or capture a new reference.");
    const n=ref.n,N=1<<n,probes=all&&n<=4?[...Array(N).keys(),"+"]:[0];
    const roundoff=K.display.amplitudeRoundoff(ref.ops.length+cand.ops.length);
    let minFidelity=1,displayMinFidelity=1,maxTV=0,displayMaxTV=0;
    for(const input of probes){
      const v=new Float64Array(2*N);
      if(input==="+"){for(let i=0;i<N;i++)v[2*i]=1/Math.sqrt(N)}
      else v[2*input]=1;
      const d=distance(K.evolve(n,ref.ops,v),K.evolve(n,cand.ops,v),roundoff);
      minFidelity=Math.min(minFidelity,d.fidelity);maxTV=Math.max(maxTV,d.tv);
      displayMaxTV=Math.max(displayMaxTV,d.displayTV);displayMinFidelity=Math.min(displayMinFidelity,d.displayFidelity);
    }
    const a=K.states(n,ref.ops),b=K.states(n,cand.ops);
    let first=null;
    for(let i=1;i<Math.max(a.length,b.length);i++){
      if(distance(a[Math.min(i,a.length-1)],b[Math.min(i,b.length-1)]).fidelity<1-tol){first=i;break}
    }
    return {probes:probes.length,tolerance:tol,minFidelity,displayMinFidelity,maxTV,displayMaxTV,
      distributionPass:maxTV<=tol,statePass:minFidelity>=1-tol,firstZeroInputDivergence:first};
  }
  const bell=[{g:"h",q:[0]},{g:"cx",q:[0,1]}];
  const plural=(k,word)=>k+" "+word+(k===1?"":"s");
  // Every mutant reads two outcomes half the time each, so a bit-string guess cannot tell
  // them apart. The prediction asks what the lesson is about: does the Z test catch it?
  const caught={
    "No mutation":["no","There is no mutation: the candidate is the reference, so the Z-distribution test passes."],
    "Omit the CNOT":["yes","Without the CNOT the readout gives 00 and 01 instead of 00 and 11, so the Z-distribution test fails, and the state test fails too."],
    "Insert a phase flip":["no","Z on q0 only flips the sign in front of |11⟩: the readout is still 00 or 11, half the time each, so only the state test catches this mutant."],
    "Add only a global phase":["no","X Z X Z multiplies the whole state by −1, which no measurement can see: this mutant is equivalent and passes both tests."]
  };
  function mutant(value="Insert a phase flip"){
    const opts=["No mutation","Omit the CNOT","Insert a phase flip","Add only a global phase"];
    if(!opts.includes(value))throw Error("Choose a listed mutation.");
    const one=g=>({g,q:[0]});
    const ops=value===opts[1]?[bell[0]]:value===opts[2]?[...bell,one("z")]:
      value===opts[3]?[...bell,...["x","z","x","z"].map(one)]:bell;
    const [answer,explain]=caught[value];
    return {key:"bell-mutation",module:"Software engineering",title:"Bell mutation testing: which test sees the fault?",short:"Bell mutation testing",
      n:2,ops,reference:{n:2,ops:bell},configure:mutant,input:{kind:"select",label:"Mutation",options:opts,value,hint:"A clean Bell preparation is loaded as the test oracle."},
      stages:[{step:ops.length,title:"Run the test suite",text:"Compare the mutant against the reference with both tests: the Z-distribution test and the state test."}],
      question:"Can a histogram test miss a fault in this circuit?",at:ops.length,
      predict:{question:"Will the Z-distribution test catch this mutant?",
        options:[{value:"yes",label:"Yes: the Z-distribution test fails"},{value:"no",label:"No: the Z-distribution test passes"}],answer,explain},
      answer:"Z on one Bell wire changes the relative sign, not the computational-basis probabilities. The faulty state is orthogonal to the reference. XZXZ instead adds an unobservable global phase and both final-state tests should pass.",
      source:"LOG 8490, Quantum Software Engineering Research: fidelity and software quality. Original mutation-testing exercise."};
  }
  const escText = n => Number(n.toPrecision(6));
  function cleanup(value="Omit cleanup"){
    const options=["Omit cleanup","Restore the work wire"];
    if(!options.includes(value))throw Error("Choose a listed implementation.");
    const good=[{g:"h",q:[0]},{g:"cx",q:[0,2]},{g:"cx",q:[2,1]},{g:"cx",q:[0,2]}];
    const ops=value===options[0]?good.slice(0,-1):good,clean=ops.length===4;
    return {key:"ancilla-cleanup",module:"Software engineering",title:"Ancilla cleanup: a work wire is not disposable",short:"Ancilla cleanup",
      n:3,ops,readout:[0,1],reference:{n:3,ops:good},assertion:{mask:"1**",expected:0},configure:cleanup,
      input:{kind:"select",label:"Implementation",options,value,hint:"The specification requires q2 to be returned to zero before reuse."},
      stages:[{step:1,title:"Prepare both branches",text:"The control q0 is in an equal superposition."},
        {step:3,title:"Use the work bit",text:"q1 now matches q0 in each branch, but q2 still holds a copy of q0."},
        ...(clean?[{step:4,title:"Uncompute",text:"A final CNOT restores q2 to zero without erasing either data branch."}]:[])],
      question:"Can the data counts look right while the work wire still holds information?",at:ops.length,
      // Both versions read 00 and 11 half the time each, so ask about the work wire instead.
      predict:{question:"Will the work-wire postcondition P(**1) = 0 hold? (q0 q1 q2)",
        options:[{value:"holds",label:"It holds: q2 always reads 0"},{value:"fails",label:"It fails: q2 sometimes reads 1"}],
        answer:clean?"holds":"fails",
        explain:clean?"The last CNOT undoes the copy of q0 on q2, so q2 always reads 0 and P(**1) = 0.":
          "Without the last CNOT, q2 keeps a copy of q0 and reads 1 half the time: P(**1) = 1/2, although the data counts look the same."},
      answer:"Yes, but only in a Z readout: both versions read 00 and 11 on the data wires, half the time each. Without cleanup, q2 keeps a copy of q0, so the data pair is no longer the entangled pair the clean version makes: "+
        "on its own it is an even mixture of 00 and 11, and read in X its two bits agree only half the time instead of always. "+
        "At the final step the assertion P(**1) = 0 gives 1/2 for that version and 0 for the clean one. The regression tests, which compare all three wires, fail it too.",
      source:"Original LOG 8490 software-testing exercise: ancilla postconditions and uncomputation."};
  }
  function assertion(v,mask,expected,tolerance){
    const n=Math.log2(v.length/2);
    if(typeof mask!=="string"||mask.length!==n||/[^01*]/.test(mask)||
      ![expected,tolerance].every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error("Enter "+plural(n,"mask character")+" (0, 1 or *), an expected probability and a tolerance from 0 to 1.");
    let care=0,value=0;
    for(const bit of mask){care=(care<<1)|Number(bit!=="*");value=(value<<1)|Number(bit==="1")}
    const actual=K.probabilities(v).reduce((s,p,i)=>s+((i&care)===value?p:0),0);
    return {mask,actual,expected,tolerance,pass:Math.abs(expected-actual)<=tolerance+1e-14};
  }
  const clone = c => ({n:c.n,ops:c.ops.map(op=>({...op,q:[...op.q]}))});
  function download(name,body,type){
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([body],{type}));a.download=name;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  function init({snapshot,evidence,jump}){
    const by=id=>document.getElementById(id);
    let ref=null,result=null,lastAssertion=null;
    by("test-bench").innerHTML='<p>A regression test checks whether an edit changes the result. Capture a circuit you trust as the reference, then edit it or import another circuit. Run regression compares both the final Z probabilities and the final quantum states, without sampling. A fixture is a file that saves the test so you can run it again.</p>'+
      '<div class="se-actions"><button id="capture-ref">Capture current circuit as reference</button><label>Inputs <select id="probes"><option value="zero">Zero register</option><option value="all">All basis inputs + uniform superposition (up to 4 wires)</option></select></label><button id="test-run">Run regression</button></div>'+
      '<p id="ref-status"></p><output id="test-output" aria-live="polite"></output><div class="se-actions"><button id="debug-step" hidden>Inspect first divergent step</button><button id="fixture" hidden>Download regression fixture (JSON)</button></div>'+
      '<h3>Assert the current frame</h3><p id="mask-help"></p><div class="se-actions"><label>Bit mask <input id="assert-bits" maxlength="10"></label><label>Expected P <input id="assert-p" type="number" min="0" max="1" step="any" value="0.5"></label><label>Tolerance <input id="assert-tol" type="number" min="0" max="1" step="any" value="0.001"></label><button id="assert-run">Check assertion</button><button id="assert-fixture" hidden>Download assertion fixture</button></div><output id="assert-output" aria-live="polite"></output>';
    function clearAssertion(){lastAssertion=null;by("assert-fixture").hidden=true;by("assert-output").textContent=""}
    function invalidate(){
      result=null;clearAssertion();by("test-output").textContent="";
      by("debug-step").hidden=by("fixture").hidden=true;
      by("ref-status").textContent=ref?"Reference: "+plural(ref.n,"wire")+", "+plural(ref.ops.length,"gate")+".":"No reference yet.";
      const {n}=snapshot(), wild="*".repeat(n-1);
      const wires=Array.from({length:n},(_,i)=>"q"+i).join(", ");
      by("mask-help").textContent="Read the mask from left to right: "+wires+". Use * to ignore a wire. "+
        "For example, 1"+wild+" checks for 1 on q0"+(n>1?"; "+wild+"1 checks for 1 on q"+(n-1):"")+
        ". The check uses the exact state at this step. The downloaded test reverses the mask to match Qiskit bit order.";
    }
    by("capture-ref").onclick=()=>{ref=clone(snapshot());invalidate()};
    by("probes").onchange=invalidate;
    by("test-run").onclick=()=>{
      try{
        if(!ref)throw Error("First capture a reference circuit.");
        const c=snapshot();
        if(by("probes").value==="all"&&c.n>4)throw Error("Choose the zero-register probe for circuits with more than four wires.");
        result=regress(ref,c,by("probes").value==="all");
        const r=result,first=r.firstZeroInputDivergence;
        const tv=escText(r.displayMaxTV),fidelity=escText(r.displayMinFidelity);
        const shownTV=!r.distributionPass&&tv<=tol?r.maxTV:tv;
        // Three digits, unless rounding would cross the tolerance and contradict PASS or FAIL.
        const loss=1-r.minFidelity,short=+loss.toPrecision(3);
        const shownFidelity=fidelity===1&&loss>0&&(!r.statePass||!r.distributionPass)
          ?"1 − "+((short<=tol)===r.statePass?short:loss):fidelity;
        by("test-output").textContent=(r.distributionPass?"PASS":"FAIL")+" · Z-basis distribution: max total variation "+shownTV+
          "\n"+(r.statePass?"PASS":"FAIL")+" · Logical state: min fidelity "+shownFidelity+
          "\n"+plural(r.probes,"test input")+", tolerance "+tol+". "+(first===null?"No divergent zero-input checkpoint.":"First differing zero-input prefix: "+first+"."+
            (r.statePass&&r.distributionPass?" The final states still agree: the two circuits differ only part of the way through.":""))+
          (r.statePass&&!r.distributionPass?" The states are close, but the readout probabilities differ. The fidelity loss is within tolerance; the total variation distance is not.":"")+
          " We compare the states after the same number of gates. If one circuit ends first, we use its final state for the remaining steps. Different steps can still lead to the same result.";
        by("debug-step").hidden=first===null;by("fixture").hidden=false;
      }catch(e){invalidate();by("test-output").textContent=e.message}
    };
    by("debug-step").onclick=()=>{jump(result.firstZeroInputDivergence);by("wires").scrollIntoView({block:"center"})};
    by("fixture").onclick=()=>{
      const c=snapshot();download("moose-quantum-regression.json",JSON.stringify({schema:"ketlab.regression.v1",inputSet:by("probes").value,
        referenceQasm:K.qasm(ref.n,ref.ops),candidateQasm:K.qasm(c.n,c.ops),result},null,2),"application/json");
    };
    for(const id of ["assert-bits","assert-p","assert-tol"])by(id).oninput=clearAssertion;
    by("assert-run").onclick=()=>{
      const c=snapshot(),bits=by("assert-bits").value.trim(),p=by("assert-p").valueAsNumber,t=by("assert-tol").valueAsNumber;
      clearAssertion();
      try{
        const nativeMask=bits.split("").reverse().join("");
        const {pass,actual}=assertion(c.v,nativeMask,p,t);
        const shown=assertion(K.display.vector(c.v,c.step),nativeMask,p,t).actual;
        lastAssertion=(pass?"PASS":"FAIL")+" · step "+c.step+": P("+bits+") = "+escText(shown)+"; expected "+p+" ± "+t+".";
        by("assert-output").textContent=lastAssertion;by("assert-fixture").hidden=false;
        by("assert-fixture").onclick=()=>download("moose-quantum-assertion.json",JSON.stringify({schema:"ketlab.assertion.v1",
          circuitQasm:K.qasm(c.n,c.ops.slice(0,c.step)),mask:nativeMask,expected:p,tolerance:t},null,2),"application/json");
      }catch(e){by("assert-output").textContent=e.message}
    };
    Notes.init({root:by("class-journal"), evidence:() => {
      const ev=evidence();
      return {...ev, tests:ev.circuit ? [result&&by("test-output").textContent,lastAssertion].filter(Boolean).join("\n") : ""};
    }});
    return {newCircuit(l){
      if(l.reference)ref=clone(l.reference);invalidate();by("assert-bits").value=l.assertion?.mask.split("").reverse().join("")||"0".repeat(l.n);
      by("assert-p").value=l.assertion?.expected??0.5;
      by("regression").open=!!l.reference;
    },changed:invalidate,frame:clearAssertion};
  }
  return {regress,mutant,cleanup,assertion,init};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=Classroom;
