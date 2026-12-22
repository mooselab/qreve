/* Fourier circuits use q0 as the low bit, including the swaps that restore bit order. */
"use strict";
const SpectralLessons = (() => {
  const seq = n => Array.from({length:n}, (_,i)=>i);
  const g = (name,...q) => ({g:name,q});
  const cp = (a,c,t) => ({g:"cp",q:[c,t],a});
  const group = "Quantum algorithms";
  function fourier(n,inverse=false){
    const ops=[];
    for(let high=n-1;high>=0;high--){
      ops.push(g("h",high));
      for(let low=high-1;low>=0;low--)ops.push(cp(Math.PI/2**(high-low),low,high));
    }
    for(let i=0;i<Math.floor(n/2);i++)ops.push(g("swap",i,n-1-i));
    return inverse?ops.reverse().map(op=>op.g==="cp"?{...op,a:-op.a}:op):ops;
  }
  function stage(step,title,text){return {step,title,text}}
  function integer(value,min,max,label){
    if(typeof value!=="string" || !/^\d{1,2}$/.test(value) || +value<min || +value>max)
      throw RangeError(label+" must be an integer from "+min+" to "+max+".");
    return +value;
  }
  const countField=(key,label,value,min,max,hint)=>({key,label,type:"number",value:String(value),min,max,step:1,hint});
  const binary=(x,width)=>x.toString(2).padStart(width,"0").split("").reverse().join("");
  const qftMax=10;
  const basisWord=(v,min)=>typeof v==="string" && v.length>=min && v.length<=qftMax && !/[^01]/.test(v);
  function qft(value="110"){
    if(!basisWord(value,2))throw RangeError("Enter a basis string of 2 to "+qftMax+" bits.");
    const n=value.length,N=2**n,x=parseInt([...value].reverse().join(""),2);
    const prep=seq(n).filter(i=>x&(1<<i)).map(i=>g("x",i));
    const ops=[...prep,...fourier(n)];
    const advance="the phase advances by "+x+"/"+N+" of a turn ("+Number((360*x/N).toFixed(3))+"°) per basis index.";
    const stages=[stage(prep.length,"Encode the input","Prepare the selected computational basis state."),
      stage(ops.length,"Transform to frequencies","Hadamards create equal magnitudes; controlled phases encode the input as a phase ramp. Final swaps restore bit order.")];
    return {key:"qft",module:group,title:"Quantum Fourier transform",short:"Fourier transform",formula:"Fₙ |x⟩",n,ops,stages,
      input:{kind:"bits",value,label:"Basis input x",hint:"2 to "+qftMax+" bits, left to right q0, q1, ... ."},configure:qft,
      design:{
        intro:"The Fourier transform writes a basis input into relative phases, not into the heights of the probability bars.",
        task:"At the same width, compare inputs 0 and 1. Which part of the final state can tell them apart?",
        read:"All "+N+" bars have probability 1/"+N+". In the joint state, "+advance+" "+
          "Each phase is measured from one reference row, so only the differences between rows matter. "+
          "The phase column shows every angle between −180° and 180°, adding or removing whole turns of 360°, so 270° is shown as −90°.",
        fixed:"At 10 qubits the QFT uses 55 Hadamard and controlled-phase gates plus 5 swaps. Basis preparation adds at most 10 X gates.",
        fields:[countField("width","Register width",n,2,qftMax,"2 to "+qftMax+" qubits (up to 1,024 basis states)."),
          {key:"basis",label:"Basis input (q0 first)",type:"text",value,hint:"Read left to right: q0, q1, ... . Short inputs add zeroes on the right. The numeric value is \\(x=\\sum_q b_q2^q\\), where \\(b_q\\) is the bit on wire q."}],
        build({width,basis}){
          const w=integer(width,2,qftMax,"Register width");
          if(!basisWord(basis,1) || basis.length>w)
            throw RangeError("Enter at most "+w+" binary digits, q0 first.");
          return qft(basis.padEnd(w,"0"));
        }
      },
      question:"Can the probability histogram distinguish two Fourier-transformed basis inputs?",at:ops.length,
      answer:"No. Every outcome has probability 1/"+N+". Compare row |"+binary(1,n)+"⟩ (index 1) with row |"+binary(0,n)+"⟩: "+advance,
      source:"Ronald de Wolf, Quantum Computing: Lecture Notes, §§4.4–4.5."};
  }
  function phaseFraction(value){
    if(typeof value==="string"){
      const f=/^(\d{1,4})\/(\d{1,4})$/.exec(value);
      if(f && +f[1]<+f[2] && +f[2]<=1024)return [+f[1],+f[2]];
      const d=/^0(?:\.(\d{1,6}))?$/.exec(value);
      if(d)return [+(d[1]||0),10**(d[1]||"").length];
    }
    throw RangeError("Use a phase in [0,1): p/q with denominator 1 to 1024, or a decimal with up to six places.");
  }
  function phase(value,precision){
    const t=integer(precision,1,6,"Counting precision"),[p,q]=phaseFraction(value);
    const N=2**t,n=t+1,reg=seq(t),ops=[g("x",t),...reg.map(i=>g("h",i))];
    for(const i of reg)ops.push(cp(2*Math.PI*p*2**i/q,i,t));
    const powered=ops.length;
    ops.push(...fourier(t,true));
    const k=Math.floor(N*p/q),remainder=N*p%q;
    const nearest=2*remainder===q?[k,(k+1)%N]:[(k+Number(2*remainder>q))%N];
    const bits=nearest.map(y=>binary(y,t)).join(" and ");
    // One counting wire is "the counting wire q0"; more are "the counting wires q0 to q2".
    const one=t===1,counting=one?"counting wire":"counting wires";
    const read=remainder===0?"The only ideal counting outcome is "+bits+": "+k+"/"+N+" of a turn, exactly the phase "+value+".":
      "The phase lies between grid points. The most likely counting "+(nearest.length===1?"bin is ":"bins are ")+bits+
      ". A shot that reads y estimates the phase as y/"+N+" of a turn, wrapping at one turn.";
    const choices=seq(8).map(i=>i+"/8");
    if(!choices.includes(value))choices.push(value);
    return {key:"phase-estimation",module:group,title:"Quantum phase estimation",short:"Phase estimation",formula:"U |u⟩",n,ops,readout:reg,
      input:{kind:"select",value,label:"Eigenphase φ",options:choices,hint:"The counting grid is spaced by 1/"+N+" of a turn. Displayed bits are q0 first; their integer is y = Σ bit(q) × 2^q."},
      configure:(v="3/8")=>phase(v,precision),
      design:{
        intro:"Each controlled power of U adds a phase to a counting wire. The inverse Fourier transform turns those phases into a binary estimate.",
        task:"Compare 3/8 with 1/3 using three counting qubits, then four. Which peak stays exact, and which estimate gets finer?",
        read,fixed:"U = diag(1, e^(2πiφ)) for the eigenphase φ in turns; the target starts in its eigenstate |1⟩. Only the "+
          (one?"counting wire q0 is":"counting wires q0 to q"+(t-1)+" are")+" read.",
        fields:[{key:"phase",label:"Eigenphase (turns)",type:"text",value,hint:"Use p/q (denominator at most 1024) or 0 to 0.999999. Turns here; the circuit shows radians: 1 turn = 2π rad ≈ 6.28 rad."},
          countField("precision","Counting qubits",t,1,6,"1 to 6 counting qubits plus one target.")],
        build:values=>phase(values.phase,values.precision)
      },
      stages:[stage(1+t,"Prepare an eigenstate","The target is |1⟩; the "+counting+(one?" explores ":" explore ")+N+" exponents."),
        stage(powered,"Kick back the phase","Controlled powers of the phase gate write a relative phase on the counting register without changing the eigenstate."),
        stage(ops.length,"Decode with inverse QFT","Read only the "+counting+"; each bin represents 1/"+N+" of a turn on the phase grid.")],
      at:ops.length,question:"Does the counting register give this phase exactly?",
      answer:read+" The target q"+t+" stores the eigenstate, not an extra digit.",
      source:"Ronald de Wolf, Quantum Computing: Lecture Notes, §4.6 (phase estimation)."};
  }
  const gcd = (a,b) => b?gcd(b,a%b):a;
  const bases=["2","4","7","8","11","13","14"];
  function power15(base,exponent){
    let result=1;
    for(;exponent;exponent=Math.floor(exponent/2)){
      if(exponent%2)result=result*base%15;
      base=base*base%15;
    }
    return result;
  }
  function factorOutcome(y,base,t){
    const N=2**t;
    if(!Number.isInteger(y) || y<0 || y>=N)throw RangeError("Outcome outside the counting register.");
    if(y===0)return binary(0,t)+" gives phase 0. It reveals no period; repeat the readout.";
    const d=gcd(y,N),r=N/d,fraction=(y/d)+"/"+r;
    if(power15(base,r)!==1)return "Phase "+fraction+" gives denominator "+r+". It fails the order check: "+base+"^"+r+" mod 15 is not 1. Take another shot.";
    const half=power15(base,r/2);
    if(half===1)return "Denominator "+r+" is not the least order: its half already returns to 1. Check another outcome.";
    if(half===14)return "Order "+r+" passes the check, but the halfway power "+base+"^("+r+"/2) mod 15 = 14 is −1 modulo 15, so the gcds are trivial: gcd(13, 15) = 1 and gcd(15, 15) = 15. Change the base, not just the shot.";
    // Name the halfway power: for bases 2, 7, 8 and 13 it equals the order 4, which invites reading gcd(r ± 1, 15).
    return "Phase "+fraction+" gives candidate order "+r+". Verify "+base+"^"+r+" mod 15 = 1. Then the halfway power is "+base+"^("+r+"/2) mod 15 = "+half+
      ", so gcd("+half+" − 1, 15) = "+gcd(half-1,15)+" and gcd("+half+" + 1, 15) = "+gcd(half+1,15)+".";
  }
  // On nonzero residues x=1..14, rotate-left by s multiplies by 2^s;
  // bitwise complement gives 15-x. The unused work words 0 and 15 need not encode residues.
  const swapPlans=[[],[[2,3],[1,2],[0,1]],[[0,2],[1,3]],[[0,1],[1,2],[2,3]]];
  function controlledProduct(ops,c,offset,multiplier){
    const powers=[1,2,4,8],negate=!powers.includes(multiplier);
    const shift=powers.indexOf(negate?15-multiplier:multiplier);
    for(const [i,j] of swapPlans[shift]){
      const a=offset+i,b=offset+j;
      ops.push(g("cx",b,a),g("ccx",c,a,b),g("cx",b,a));
    }
    if(negate)for(let i=0;i<4;i++)ops.push(g("cx",c,offset+i));
  }
  function shor(value,precision){
    if(!bases.includes(value))throw RangeError("Choose a compiled base modulo 15: "+bases.join(", ")+".");
    const base=Number(value),t=integer(precision,2,6,"Counting precision"),N=2**t,reg=seq(t);
    const ops=[g("x",t),...reg.map(i=>g("h",i))];
    for(const i of reg)controlledProduct(ops,i,t,power15(base,2**i));
    const powered=ops.length;ops.push(...fourier(t,true));
    const orbit=[1];
    for(let x=base;x!==1;x=x*base%15)orbit.push(x);
    const r=orbit.length;
    return {key:"shor",module:group,title:"Shor: factor fifteen",short:"Shor factoring",formula:base+"ʳ ≡ 1",n:t+4,ops,readout:reg,
      interpret:y=>factorOutcome(y,base,t),
      design:{
        intro:"Factor 15 by finding when repeated multiplication by a base first returns to 1. The work register repeats; the counting register reveals that spacing.",
        task:"Compare bases 2 and 14. Does learning the order always give a nontrivial factor?",
        read:"Read only the counting wires q0 to q"+(t-1)+" (the top "+t+" wires). The "+r+" ideal peaks are spaced "+N/r+(N/r===1?" bin":" bins")+" apart. Reduce y/"+N+", then verify the denominator before taking gcds.",
        fixed:"N = 15; the four work qubits are prepared in |1000⟩ (value 1, q"+t+" through q"+(t+3)+" from left to right). Rotations and complements implement only the listed multipliers on residues 1 through 14; this is not a general modular multiplier or factorizer.",
        fields:[{key:"base",label:"Compiled base modulo 15",type:"select",value,options:[...bases]},
          countField("precision","Counting qubits",t,2,6,"2 to 6 counting qubits plus four work qubits; at most 10 wires.")],
        build:values=>shor(values.base,values.precision)
      },
      stages:[stage(1+t,"Prepare the registers","Prepare work value 1 and all "+N+" exponents on the counting wires."),
        stage(powered,"Compute modular powers","On exponent x, the work register holds "+base+"^x mod 15. Its repeating values are "+orbit.join(", ")+"."),
        stage(ops.length,"Find the order","Inverse QFT on the counting register produces "+r+" peaks. Draw an outcome to try classical factor recovery.")],
      question:"Does every measured bit string give factors of 15?",at:ops.length,
      answer:base===14?"No. Even the correct order 2 has halfway power -1 modulo 15; the gcds are 1 and 15. Choose a different base.":
        "No. Zero reveals nothing. Bin "+binary(N/r,t)+" gives 1/"+r+", whose denominator is the order; a reduced fraction can also hide part of the order.",
      source:"LOG 8490 Lecture 5, Simon and Shor (order finding and classical post-processing); de Wolf, §§5.2–5.4."};
  }
  return [qft(),phase("3/8","3"),shor("2","3")];
})();
if(typeof module!=="undefined") module.exports=SpectralLessons;
