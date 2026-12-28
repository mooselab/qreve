"use strict";

const Optimization = (() => {
  const sim = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const pi = Math.PI;
  const gate = (g,...q) => ({g,q});
  const rot = (g,a,q=0) => ({g,a,q:[q]});
  function parcelMassToAngle(z) {
    if (!Number.isFinite(z) || z<0 || z>10) throw new RangeError("Parcel mass must be a finite number from 0 to 10 kg.");
    return pi*z/10;
  }
  // Only the raw-data boundary encodes masses. All circuit APIs continue to consume x in radians.
  function parcelData(raw={train:[1,2,8,9],held:[1.5,2.5,7.5,8.5]}) {
    const seen=new Set(),out={domain:"parcel-mass-kg"};
    for (const [split,min] of [["train",2],["held",1]]) {
      const rows=raw?.[split];
      if (!Array.isArray(rows) || rows.length<min || rows.length>8)
        throw new RangeError("Use 2-8 training parcels and 1-8 held-out parcels.");
      out[split]=rows.map(record=>{
        const z=typeof record==="number"?record:record?.z,x=parcelMassToAngle(z);
        const label=typeof record==="number"?Number(z>=5):record.label;
        if (label!==0 && label!==1) throw new RangeError("Each known label must be 0 (light) or 1 (heavy).");
        if (label!==Number(z>=5)) throw new RangeError("For this toy dataset, masses below 5 kg are light (0); masses at least 5 kg are heavy (1).");
        if (seen.has(z)) throw new RangeError("Use distinct masses within each split and keep held-out masses separate from training.");
        seen.add(z);return {z,x,label};
      });
    }
    if (new Set(out.train.map(r=>r.label)).size!==2) throw new RangeError("Include both light (0) and heavy (1) training parcels.");
    return out;
  }
  const parcelDefaults=parcelData(),training=parcelDefaults.train,validation=parcelDefaults.held;
  const sources = {
    vqe:"Evan Anderson, Variational Quantum Eigensolver (2020): variational bound, Pauli measurements and classical updates; LOG 8490 Lecture 11, VQE-QAOA; de Wolf, Quantum Computing: Lecture Notes, section 19.4.1, p. 169. Spin-pair example constructed for this activity.",
    qaoa:"LOG 8490 Lecture 11, VQE-QAOA, and its revised QAOA supplement.",
    classifier:"LOG 8490 Lecture 12, Quantum Machine Learning: encoding, variational model, cost and optimization.",
    kernel:"LOG 8490 Lecture 12, Quantum Machine Learning: overlap circuit, kernel evaluation and classical post-processing."
  };
  const specs = {
    vqe:{
      title:"Variational ground-state search", objective:"Energy of Z + 0.5 X", direction:"min",
      problem:"Find the lowest energy of one spin in a tilted field.", equation:"H = Z + 0.5 X",
      reference:-Math.sqrt(1.25), referenceLabel:"Exact ground-state energy",
      parameters:["theta"], initial:[1.1], rate:0.55, iterations:24,
      description:"Choose the rotation that minimizes the mean energy. Neither measuring Z alone nor minimizing the probability of 1 solves this Hamiltonian.",
      procedure:["Prepare RY(theta)|0⟩. Replay shows this trial state before measurement.",
        "Use separate Z and X measurements: for X, append H before reading Z (a basis change: a rotation just before the readout). Add ⟨Z⟩ + 0.5⟨X⟩.",
        "Descend the energy gradient. Compare against the lower eigenvalue, -sqrt(1.25)."]
    },
    qaoa:{
      title:"Optimize a one-edge cut", objective:"Expected cut: P(01) + P(10)", direction:"max",
      problem:"Put the two endpoints of an edge on opposite sides.", equation:"C = (I - ZZ)/2",
      reference:1, referenceLabel:"Maximum cut on one edge",
      parameters:["gamma","beta"], initial:[0.42,0.18], rate:0.45, iterations:32,
      description:"Two wires assign the endpoints to sides of a cut. Optimize one cost layer and one mixer layer; the score is one only when the endpoints differ.",
      procedure:["Prepare |++⟩. Encode C = (I - ZZ)/2 with CNOT, RZ(-gamma), CNOT (up to global phase).",
        "Apply RX(2 beta) to each wire. Score the two outcomes with unequal bits.",
        "Ascend the expected-cut gradient. The value 1 is reachable, for example at gamma = pi/2 and beta = pi/8."]
    },
    classifier:{
      title:"Train a variational classifier", objective:"Mean binary Brier loss", direction:"min",
      problem:"Predict whether a parcel is light (0) or heavy (1) from its measured mass.", equation:"p(x) = P(1); L = mean((p(x) - label)^2)",
      reference:0, referenceLabel:"Universal loss lower bound (not a claimed optimum)",
      parameters:["weight Y","weight X"], initial:[1.1,0.45], rate:1, iterations:36,
      description:"Labeled parcel masses share the same two learned rotations. Predict heavy when the probability of measuring 1 is at least 0.5. Held-out parcels never contribute to the gradient.",
      procedure:["Convert each measured mass to a fixed rotation in radians, then apply shared Y and X rotations. Replay shows training example Ex1.",
        "For each training example, compute P(1), then average (P(1) - label)^2.",
        "Descend this loss, not the discrete accuracy. Compare training and held-out predictions."],
      dataset:training, validationDataset:validation
    },
    kernel:{
      title:"Fit a quantum-kernel classifier", objective:"Mean squared score error", direction:"min",
      problem:"Learn classical weights on fixed quantum overlaps; there is no fitted intercept.",
      equation:"K(x,t) = |<phi(t)|phi(x)>|^2; score(x) = sum_j alpha_j K(x,x_j)", intercept:0,
      reference:0, referenceLabel:"Squared-loss lower bound",
      parameters:training.map((_,i)=>"alpha "+(i+1)), initial:[0,0,0,0], rate:0.65, iterations:32,
      description:"The quantum feature map stays fixed. Classical coefficients weight similarities to the four training examples. The resulting scores are not probabilities; classify at score >= 0.5.",
      procedure:["Compute each Gram entry exactly as P(0) after RY(x) then RY(-x_ref). Replay shows training examples Ex1 and Ex2, independent of the coefficients.",
        "Compute each score as the dot product of its kernel row and alpha; compare the score to its 0/1 label.",
        "Descend the training mean squared error. Use held-out-to-training overlaps, never held-out labels, to score held-out examples."],
      dataset:training, validationDataset:validation
    }
  };

  const spinPair={
    title:"Ground state of a coupled spin pair", objective:"Spin-pair energy", direction:"min",
    problem:"Find the entangled ground state of two spins with unequal local fields. Pauli strings are ordered q1 q0.",
    equation:"H = -0.75 ZZ - XX + 0.5 ZI + 0.25 IZ",
    reference:-2, referenceLabel:"Exact ground-state energy", parameters:["theta","phi"],
    initial:[1.1,0.35], rate:0.55, iterations:28,
    description:"XX mixes |00⟩ and |11⟩, while the fields favor |11⟩. No product state gives the lowest energy.",
    procedure:["Prepare RY(theta) on q0, then CX(q0,q1). A final RY(phi) on q1 can also explore odd parity.",
      "Read both spins in Z for ZZ and the local fields. For XX, apply H to both spins before readout. Average the product of the selected signs.",
      "Even parity has eigenvalues -0.75 +/- sqrt(1 + 0.75^2); odd parity has +0.75 +/- sqrt(1 + 0.25^2). The lowest of all four is -2."]
  };
  const choices={
    vqe:[{id:"one-spin",title:"One spin in a tilted field"},{id:"spin-pair",title:"Entangled spin pair"}],
    classifier:[{id:"labeled-angles",title:"Light or heavy parcels"}],
    kernel:[{id:"angle-overlap",title:"Parcel-similarity classifier"}]
  };
  const copy=value=>JSON.parse(JSON.stringify(value));
  const number=x=>String(+x.toFixed(6));
  const plural=(k,word)=>k+" "+word+(k===1?"":"s");

  // ---- Hamiltonians as lists of Pauli terms. Strings are written highest wire first (q1 q0). ----
  const textbookHamiltonians={
    "one-spin":{n:1,terms:[["Z",1],["X",0.5]]},
    "spin-pair":{n:2,terms:[["ZZ",-0.75],["XX",-1],["ZI",0.5],["IZ",0.25]]}
  };
  const maxSpins=3, maxTerms=16, maxAnsatzLayers=4;
  const sampleTerms=["Z + 0.5 X","-0.75 ZZ - XX + 0.5 ZI + 0.25 IZ","-ZZI - IZZ + 0.5 XII + 0.5 IXI + 0.5 IIX"];
  const spinsError="Choose 1, 2 or 3 spins.";
  function checkHamiltonian(h) {
    if (!h || typeof h!=="object" || !Number.isInteger(h.n) || h.n<1 || h.n>maxSpins) throw new RangeError(spinsError);
    const {n,terms}=h, hint=" For example: "+sampleTerms[n-1];
    if (!Array.isArray(terms) || !terms.length) throw new RangeError("Type at least one term."+hint);
    if (terms.length>maxTerms) throw new RangeError("Use at most "+maxTerms+" terms.");
    const seen=new Set();
    for (const term of terms) {
      if (!Array.isArray(term) || term.length!==2 || typeof term[0]!=="string" || !term[0])
        throw new RangeError("Write each term as a number followed by a Pauli string."+hint);
      const [pauli,coefficient]=term, bad=pauli.replace(/[IXYZ]/g,"");
      if (bad) throw new RangeError('"'+pauli+'" contains '+bad[0]+". Use only the letters I, X, Y and Z.");
      if (pauli.length!==n) throw new RangeError('"'+pauli+'" has '+plural(pauli.length,"letter")+", but you chose "+plural(n,"spin")+". "+
        (n===1?"Write exactly one letter.":"Write one letter per spin, q"+(n-1)+" first and q0 last.")+hint);
      if (!Number.isFinite(coefficient) || Math.abs(coefficient)>100) throw new RangeError("Keep every coefficient between -100 and 100.");
      if (seen.has(pauli)) throw new RangeError(pauli+" appears twice. Add its coefficients and write it once.");
      seen.add(pauli);
    }
    if (!terms.some(([pauli,c])=>c && /[XYZ]/.test(pauli)))
      throw new RangeError("Add at least one term with a nonzero coefficient and a letter other than I; otherwise every state has the same energy.");
  }
  // Reads text such as "-0.75 ZZ - XX + 0.5 ZI"; a missing coefficient means 1.
  function parseHamiltonian(text,spins) {
    const n=Number(spins);
    if (!Number.isInteger(n) || n<1 || n>maxSpins) throw new RangeError(spinsError);
    const hint=" For example: "+sampleTerms[n-1];
    const src=String(text??"").replace(/[−‒–—]/g,"-").replace(/[×·]/g,"*").replace(/\s+/g,"");
    if (!src) throw new RangeError("Type at least one term."+hint);
    const pattern=/([+-]?)((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)?\*?([A-Za-z]*)/y, terms=[];
    for (let i=0; i<src.length;) {
      pattern.lastIndex=i;
      const m=pattern.exec(src);
      if (!m || !m[0] || (terms.length && !m[1]) || (m[2]===undefined && !m[3]))
        throw new RangeError('Could not read "'+src.slice(i,i+12)+'". Join the terms with + or -, and write each term as a number followed by a Pauli string.'+hint);
      if (!m[3]) throw new RangeError('"'+m[0]+'" has no Pauli string. Write a constant with I letters, for example 0.5 '+"I".repeat(n)+", or leave it out.");
      const coefficient=m[2]===undefined?1:Number(m[2]);
      if(coefficient===0 && /[1-9]/.test(m[2].split(/[eE]/)[0]))
        throw new RangeError("The coefficient "+m[2]+" is too small to represent. Use a larger magnitude.");
      terms.push([m[3].toUpperCase(),(m[1]==="-"?-1:1)*coefficient]);
      i+=m[0].length;
    }
    const h={n,terms};
    checkHamiltonian(h);
    return h;
  }
  function formatHamiltonian({terms},{explicitUnit=false}={}) {
    return terms.map(([pauli,c],i)=>{
      const m=Math.abs(c), sign=c<0?(i?" - ":"-"):(i?" + ":"");
      // Keep the editable decimal form even when the input used scientific notation.
      const coefficient=m.toLocaleString("en-US",{useGrouping:false,maximumSignificantDigits:21});
      return sign+(m===1&&!explicitUnit?"":coefficient+" ")+pauli;
    }).join("");
  }
  function spinHamiltonian({n,model="ising",coupling=-1,xField=0.5,zField=0,periodic=false}) {
    if(!Number.isInteger(n)||n<1||n>maxSpins)throw new RangeError(spinsError);
    if(!["ising","heisenberg"].includes(model))throw Error("Choose an Ising or Heisenberg spin model.");
    if(![coupling,xField,zField].every(v=>Number.isFinite(v)&&Math.abs(v)<=100))throw Error("Keep J, hx and hz between -100 and 100.");
    const terms=[],add=(sites,axis,c)=>{
      if(!c)return;
      const letters=Array(n).fill("I");sites.forEach(q=>{letters[n-1-q]=axis;});terms.push([letters.join(""),c]);
    };
    const edges=Array.from({length:n-1},(_,q)=>[q,q+1]);
    if(periodic&&n>2)edges.push([n-1,0]);
    for(const edge of edges)for(const axis of model==="ising"?["Z"]:["X","Y","Z"])add(edge,axis,coupling);
    for(let q=0;q<n;q++){add([q],"X",xField);add([q],"Z",zField);}
    const h={n,terms};checkHamiltonian(h);return h;
  }
  // Dense matrix of sum c P. Y|0> = i|1> and Y|1> = -i|0>; q0 is the rightmost letter.
  function hamiltonianMatrix({n,terms}) {
    const size=1<<n, re=Array.from({length:size},()=>Array(size).fill(0)), im=re.map(row=>row.slice());
    for (const [pauli,c] of terms) {
      const axes=Array.from(pauli).reverse();
      const flip=axes.reduce((mask,a,q)=>a==="X"||a==="Y"?mask|(1<<q):mask,0);
      for (let col=0; col<size; col++) {
        let power=0, sign=1;
        axes.forEach((a,q)=>{
          const bit=(col>>q)&1;
          if (a==="Y") power++;
          if ((a==="Y" || a==="Z") && bit) sign=-sign;
        });
        const row=col^flip, v=sign*c, k=power%4;
        re[row][col]+=k===0?v:k===2?-v:0;
        im[row][col]+=k===1?v:k===3?-v:0;
      }
    }
    return {re,im};
  }
  // Cyclic Jacobi rotations for a real symmetric matrix; returns eigenvalues in increasing order.
  function symmetricEigenvalues(input) {
    const size=input.length, a=input.map(row=>Array.from(row));
    const total=a.reduce((s,row)=>s+row.reduce((t,x)=>t+x*x,0),0);
    for (let sweep=0; sweep<100; sweep++) {
      let off=0;
      for (let p=0; p<size; p++) for (let q=p+1; q<size; q++) off+=a[p][q]**2;
      if (off<=1e-30*total) break;
      for (let p=0; p<size; p++) for (let q=p+1; q<size; q++) {
        if (a[p][q]===0) continue;
        const theta=(a[q][q]-a[p][p])/(2*a[p][q]);
        const t=(theta>=0?1:-1)/(Math.abs(theta)+Math.sqrt(theta*theta+1));
        const c=1/Math.sqrt(t*t+1), s=t*c;
        for (let k=0; k<size; k++) {
          const kp=a[k][p], kq=a[k][q];
          a[k][p]=c*kp-s*kq; a[k][q]=s*kp+c*kq;
        }
        for (let k=0; k<size; k++) {
          const pk=a[p][k], qk=a[q][k];
          a[p][k]=c*pk-s*qk; a[q][k]=s*pk+c*qk;
        }
      }
    }
    return a.map((row,i)=>row[i]).sort((x,y)=>x-y);
  }
  // A Hermitian A + iB has the eigenvalues of the real symmetric [[A,-B],[B,A]], each twice.
  function hermitianEigenvalues({re,im}) {
    const size=re.length;
    const big=Array.from({length:2*size},(_,i)=>Array.from({length:2*size},(_,j)=>{
      const r=i%size, c=j%size, top=i<size, left=j<size;
      return top===left?re[r][c]:top?-im[r][c]:im[r][c];
    }));
    return symmetricEigenvalues(big).filter((_,i)=>i%2===0);
  }
  const groundEnergy=h=>hermitianEigenvalues(hamiltonianMatrix(h))[0];

  // ---- Trial circuits (ansatz). The structure is fixed by the configuration; training changes angles only. ----
  const layeredStarts=[1.1,0.35,-0.7,0.55,1.4,-0.25,0.9,-1.05,0.2,0.65,-0.45,1.25];
  const plans=new Map();
  function layeredPlan(n,layers) {
    const id=n+":"+layers;
    if (plans.has(id)) return plans.get(id);
    const ops=[], annotations=[], parameters=[];
    for (let layer=1; layer<=layers; layer++) {
      for (let q=0; q<n; q++) {
        // On one wire RY(a)RY(b) = RY(a+b), so alternate the axis to make each layer count.
        const g=n===1 && layer%2===0?"rz":"ry", name=n===1?"theta"+layer:"theta"+layer+" q"+q, k=parameters.length;
        parameters.push(name);
        ops.push({g,q:[q],parameter:k});
        annotations.push(note(layer,"Rotation",name,g==="ry"?"Trained RY on q"+q+": moves amplitude between |0⟩ and |1⟩.":
          "Trained RZ on q0: turns the relative phase, so the state can point away from the X-Z plane.",k));
      }
      for (let q=0; q+1<n; q++) {
        ops.push({g:"cx",q:[q,q+1]});
        annotations.push(note(layer,"Entangler","","CX(q"+q+", q"+(q+1)+"): flips q"+(q+1)+" when q"+q+" is 1, so the two spins can become correlated."));
      }
    }
    const plan={ops,annotations,parameters};
    plans.set(id,plan);
    return plan;
  }
  function hamiltonianOf(config) {
    if (config.hamiltonian) return config.hamiltonian;
    if (config.field) return {n:1,terms:[["Z",config.field[0]],["X",config.field[1]]]};
    return textbookHamiltonians[config.example];
  }
  function vqeConfiguration(config) {
    let out;
    if (config.hamiltonian) {
      checkHamiltonian(config.hamiltonian);
      out={example:"custom",hamiltonian:{n:config.hamiltonian.n,terms:config.hamiltonian.terms.map(([p,c])=>[p,c])}};
    } else {
      const example=config.example??choices.vqe[0].id;
      if (!choices.vqe.some(choice=>choice.id===example)) throw new RangeError("Unknown vqe example.");
      out={example};
      if (example==="one-spin" && config.field) {
        if(!Array.isArray(config.field)||config.field.length!==2||!config.field.every(x=>Number.isFinite(x)&&Math.abs(x)<=100)||!config.field.some(Boolean))throw Error("Use finite Z and X coefficients within ±100; at least one must be nonzero.");
        out.field=config.field.slice();
      }
    }
    // A custom Hamiltonian has no textbook circuit, so it always uses the generated layers.
    const ansatz=out.hamiltonian?"layered":config.ansatz??"textbook";
    if (ansatz!=="textbook" && ansatz!=="layered") throw new RangeError("Use the textbook or the layered trial circuit.");
    if (ansatz==="layered") {
      const layers=config.layers??1;
      if (!Number.isInteger(layers) || layers<1 || layers>maxAnsatzLayers) throw new RangeError("Use 1 to 4 layers in the trial circuit.");
      Object.assign(out,{ansatz,layers});
    }
    return out;
  }
  function vqeDefinition(config) {
    const h=hamiltonianOf(config), n=h.n, layered=config.ansatz==="layered";
    let s;
    if (config.hamiltonian) {
      const reference=groundEnergy(h);
      s={...specs.vqe,title:"Your "+(n===1?"one-spin":n+"-spin")+" Hamiltonian",objective:"Energy of your trial state",
        problem:"Find the lowest energy of your Hamiltonian on "+plural(n,"spin")+"."+(n>1?" Pauli strings are ordered "+Array.from({length:n},(_,i)=>"q"+(n-1-i)).join(" ")+".":""),
        equation:"H = "+formatHamiltonian(h),reference,
        description:"Your "+plural(h.terms.length,"Pauli term")+(h.terms.length===1?" defines":" define")+" both the energy to minimize and the readouts it needs.",
        procedure:["",
          "Prepare a fresh copy of the trial state for each basis setting. H turns X into Z, RX(pi/2) turns Y into Z, and I needs no readout. Weight each mean by its coefficient and add.",
          "Descend the energy gradient. Compare against "+number(reference)+", the lowest eigenvalue of the "+(1<<n)+" × "+(1<<n)+" matrix of H, computed exactly."]};
    } else if (config.field) {
      const [z,x]=config.field;
      s={...specs.vqe,title:"Your one-spin Hamiltonian",objective:"Energy of your trial state",equation:"H = ("+z+") Z + ("+x+") X",reference:-Math.hypot(z,x),
        procedure:["Prepare RY(theta) on q0.","Measure Z directly and X after a separate H basis rotation. Weight the two means by "+z+" and "+x+".","Descend the energy and compare with the lowest eigenvalue, -sqrt(z² + x²)."]};
    } else s=config.example==="spin-pair"?spinPair:specs.vqe;
    s={...s,hamiltonian:copy(h)};
    const textbookCount=s.parameters.length;
    if (layered) {
      const plan=layeredPlan(n,config.layers);
      s.parameters=plan.parameters.slice();
      s.initial=layeredStarts.slice(0,plan.parameters.length);
      s.rate=0.5; s.iterations=32;
    }
    const count=layered?n*config.layers:textbookCount;
    s.parameterSummary=layered?plural(n,"wire")+" × "+plural(config.layers,"layer")+" = "+plural(count,"angle"):"Basic circuit: "+plural(count,"angle");
    const shape=n===1?"applies one rotation, alternating RY and RZ from layer to layer":"applies RY to every wire, then CX between neighbouring wires";
    if (layered) s.procedure=["Prepare the layered trial state: "+plural(config.layers,"layer")+"; each layer "+shape+". Replay shows this trial state before measurement.",...s.procedure.slice(1)];
    const terms=h.terms.map(([p,c])=>measurement(p,c)).filter(t=>t.read.length);
    // Terms share a setting only when their basis changes are identical: a count, not a minimal grouping.
    const settings=new Set(terms.map(t=>t.key)).size;
    s.chain={problem:s.problem,
      objective:"The mean energy ⟨H⟩ of the trial state: "+plural(terms.length,"Pauli term")+", each read after its basis change ("+plural(settings,"measurement setting")+
        " used here) and weighted by its coefficient; it can never go below the exact ground energy "+number(s.reference)+".",
      circuit:layered?"A layered trial circuit; each layer "+shape+": "+s.parameterSummary+" to train.":
        config.example==="spin-pair"?"The textbook trial circuit RY(theta) on q0, CX(q0, q1), RY(phi) on q1: 2 angles to train.":
        "The textbook trial circuit, one RY(theta) on q0: 1 angle to train."};
    // RY and CX keep every amplitude real. Only the one-wire layers from L = 2 add an RZ, which can make them complex.
    const realOnly=!(layered && n===1 && config.layers>=2);
    s.limit="More angles let the circuit reach more states, but they do not guarantee a lower energy. Too few cannot reach the ground state (the spin pair needs an entangling CX), and the optimizer can stop in a poor local minimum."+
      (realOnly && h.terms.some(([p])=>(p.match(/Y/g)||[]).length%2)?" This trial circuit makes only real amplitudes ("+(n>1?"it uses only RY and CX":"only RY: choose Repeated layers: 2 total or more to add an RZ")+
        "), so a term with an odd number of Y letters always averages 0 on it.":"");
    return s;
  }
  function qaoaModel() {
    if (typeof QaoaModel!=="undefined") return QaoaModel;
    if (typeof module!=="undefined" && module.exports) return require("./qaoa-model.js");
    // Older standalone pages load just engine.js and optimization.js.
    return legacyEdge;
  }
  function examples(key) {
    if (key==="qaoa") return copy(qaoaModel().examples());
    if (!Object.hasOwn(choices,key)) throw new RangeError("Unknown optimization experiment.");
    return copy(choices[key]);
  }
  function configuration(key,config) {
    if (!config || typeof config!=="object" || Array.isArray(config))
      throw new TypeError("Use an object for the experiment configuration.");
    if (key==="qaoa") {
      const {example="edge",layers=1}=config;
      return {...config,example,layers};
    }
    if (!Object.hasOwn(choices,key)) throw new RangeError("Unknown optimization experiment.");
    if (key==="vqe") return vqeConfiguration(config);
    const example=config.example??choices[key][0].id;
    if (!choices[key].some(choice=>choice.id===example)) throw new RangeError("Unknown "+key+" example.");
    const out={example};
    if(["kernel","classifier"].includes(key)&&config.data){
      const valid=(a,min)=>Array.isArray(a)&&a.length>=min&&a.length<=8&&a.every(r=>r&&Number.isFinite(r.x)&&Math.abs(r.x)<=100&&(r.label===0||r.label===1));
      if(!valid(config.data.train,2)||!valid(config.data.held,1))throw Error("Use 2–8 training points and 1–8 held-out points, with angles within ±100 radians and binary labels.");
      if(config.data.domain==="parcel-mass-kg"){
        const checked=parcelData(config.data);
        for(const split of ["train","held"])checked[split].forEach((r,i)=>{
          if(Math.abs(r.x-config.data[split][i].x)>1e-12)throw Error("Encoded radians must equal pi times mass divided by 10. Do not encode twice.");
        });
      }
      out.data=copy(config.data);
    }
    return out;
  }
  function definition(key,config) {
    if (key==="qaoa") return qaoaModel().spec(config);
    if (key==="vqe") return vqeDefinition(config);
    if(config.data){
      const base=specs[key],{train,held}=config.data;
      return {...base,title:key==="kernel"?"Your quantum-kernel classifier":"Your variational classifier",dataset:train,validationDataset:held,
        problem:"Fit "+train.length+" labeled training "+(config.data.domain==="parcel-mass-kg"?"parcels":"angles")+"; evaluate separately on "+plural(held.length,"held-out input")+".",
        description:"Train on known labels; held-out inputs do not enter the gradient.",
        ...(key==="classifier"&&config.data.domain!=="parcel-mass-kg"?{procedure:["Use each saved input angle directly in radians, then apply the shared Y and X rotations. Replay shows training example Ex1.",...base.procedure.slice(1)]}:{}),
        ...(key==="kernel"?{parameters:train.map((_,i)=>"alpha "+(i+1)),initial:train.map(()=>0)}:{})};
    }
    return specs[key];
  }
  function spec(key,config={}) {
    config=configuration(key,config);
    const s=definition(key,config);
    const extra={...(["classifier","kernel"].includes(key)?{inputDomain:config.data?config.data.domain||"encoded-radians":"parcel-mass-kg"}:{})};
    if(key==="kernel"){
      const {train,held}=kernelFeatures(config.data);
      extra.gram=train.map(row=>row.values);
      extra.validationGram=held.map(row=>row.values);
    }
    return copy({source:sources[key],...s,...extra,key,config});
  }
  function parameters(s,p) {
    if (!Array.isArray(p) || p.length!==s.parameters.length ||
        !Array.from(p).every(x=>Number.isFinite(x) && Math.abs(x)<=1e6))
      throw new RangeError("Provide one finite value per parameter, each within +/-1,000,000.");
  }
  function model(p,x) {
    return {n:1,ops:[rot("ry",x),rot("ry",p[0]),rot("rx",p[1])]};
  }
  function overlap(x,ref) {
    return {n:1,ops:[rot("ry",x),rot("ry",-ref)]};
  }
  function note(layer,block,expression,detail,parameter,factor=1) {
    return {layer,block,expression,detail,...(parameter===undefined?{}:{parameter,factor})};
  }
  function spinCircuit(p,config) {
    if (config.ansatz==="layered") {
      const plan=layeredPlan(hamiltonianOf(config).n,config.layers);
      return {n:hamiltonianOf(config).n,ops:plan.ops.map(op=>op.parameter===undefined?gate(op.g,...op.q):rot(op.g,p[op.parameter],op.q[0])),
        annotations:plan.annotations.map(a=>({...a}))};
    }
    const ops=[rot("ry",p[0])], annotations=[
      note(1,"Trial rotation","theta","Set the relative amplitudes of q0.",0)
    ];
    if (config.example==="one-spin") return {n:1,ops,annotations};
    ops.push(gate("cx",0,1),rot("ry",p[1],1));
    annotations.push(note(1,"Entangler","","Correlate the |00⟩ and |11⟩ amplitudes."),
      note(1,"Local rotation","phi","Rotate q1 independently, allowing odd-parity amplitudes.",1));
    return {n:2,ops,annotations};
  }
  // This compatibility adapter only supports the original single-layer, one-edge exercise.
  const legacyEdge={
    examples:()=>[{id:"edge",title:"One edge"}],
    spec:config=>{
      if (config.example!=="edge" || config.layers!==1) throw new RangeError("Load QaoaModel for other QAOA instances.");
      return specs.qaoa;
    },
    circuit:([gamma,beta])=>({n:2,ops:[gate("h",0),gate("h",1),gate("cx",0,1),rot("rz",-gamma,1),
      gate("cx",0,1),rot("rx",2*beta,0),rot("rx",2*beta,1)],annotations:[
      note(0,"Preparation","","Prepare |+⟩ on q0."),note(0,"Preparation","","Prepare |+⟩ on q1."),
      note(1,"Cost","","Compute edge parity."),note(1,"Cost","-gamma","Phase the odd-parity branch.",0,-1),
      note(1,"Cost","","Uncompute edge parity."),note(1,"Mixer","2 beta","Mix assignments on q0.",1,2),
      note(1,"Mixer","2 beta","Mix assignments on q1.",1,2)]}),
    evaluate:p=>{
      const bins=probs(legacyEdge.circuit(p));
      return {value:bins[1]+bins[2]};
    }
  };
  function circuit(key,p,config={}) {
    config=configuration(key,config);
    parameters(definition(key,config),p);
    const data=config.data?.train||training,parcel=!config.data||config.data.domain==="parcel-mass-kg";
    switch (key) {
      case "vqe": return spinCircuit(p,config);
      case "qaoa": return qaoaModel().circuit(p,config);
      case "classifier": return {...model(p,data[0].x),annotations:[
        note(0,"Fixed encoder","Encoded input","First training input: "+(parcel?data[0].z+" kg, encoded as":"saved angle")+" "+number(data[0].x)+" rad; it is not learned."),
        note(1,"Shared trainable gates","Y weight","Shared learned Y rotation.",0),
        note(1,"Shared trainable gates","X weight","Shared learned X rotation before reading the probability of 1.",1)]};
      case "kernel": return {...overlap(data[0].x,data[1].x),annotations:[
        note(0,"Fixed encoder","Encoded input","Encode the first training input as "+number(data[0].x)+" rad. No classical weight enters the circuit."),
        note(1,"Fixed inverse encoder","Negative reference angle","Undo the second training input's encoding ("+number(data[1].x)+" rad). The probability of 0 is their fixed similarity, not a class prediction.")]};
    }
  }
  function probs({n,ops}) {
    return sim.probabilities(sim.states(n,ops).at(-1));
  }
  function predictions(examples,scores,angles) {
    return examples.map(({x,label,z},i)=>{
      const score=scores[i];
      let heavy=score>=0.5;
      // At a circuit tie, P(1) can round to either side of 1/2. Resolve only
      // ambiguous scores from the sign of <Z>; kernel scores are classical.
      if(angles&&Math.abs(score-0.5)<=4*Number.EPSILON){
        const a=x+angles[0],b=angles[1];
        heavy=Math.abs(a)%pi===pi/2||Math.abs(b)%pi===pi/2||Math.cos(a)*Math.cos(b)<=0;
      }
      return {x,label,...(z===undefined?{}:{z}),score,predicted:Number(heavy)};
    });
  }
  const accuracy = rows => rows.filter(r=>r.predicted===r.label).length/rows.length;
  function classifierMetrics(trainScores,validScores,data,angles,reflected) {
    const mse=rows=>{
      const errors=rows.map(r=>{
        // For a heavy parcel the residual magnitude is P(0). Evaluate it as
        // P(1; pi-x, -wy, wx) so mirrored samples cancel in central differences.
        if(reflected?.has(r.z))return probs(model([-angles[0],angles[1]],reflected.get(r.z)))[1]**2;
        return (r.score-r.label)**2;
      });
      return kernelSum(errors)/rows.length;
    };
    const rows=predictions(data?.train||training,trainScores,angles), held=predictions(data?.held||validation,validScores,angles);
    return {value:mse(rows),accuracy:accuracy(rows),predictions:rows,validationLoss:mse(held),
      validationAccuracy:accuracy(held),validationPredictions:held};
  }
  function measurement(pauli,coefficient) {
    const read=[], rotate=[];
    // The rightmost Pauli acts on q0, the least significant outcome bit.
    Array.from(pauli).reverse().forEach((axis,q)=>{
      if (axis!=="I") read.push(q);
      if (axis==="X" || axis==="Y") rotate.push([axis,q]);
    });
    const wires=qs=>qs.map(q=>"q"+q).join(", ");
    const on=axis=>rotate.filter(([a])=>a===axis).map(([,q])=>q);
    // H maps X to Z; RX(pi/2) maps Y to Z, because RX(pi/2)^dagger Z RX(pi/2) = Y.
    const changes=[...(on("X").length?["H to "+wires(on("X"))]:[]),...(on("Y").length?["RX(pi/2) to "+wires(on("Y"))]:[])];
    const basis=(changes.length?"Apply "+changes.join("; apply ")+"; ":"No basis change; ")+
      (read.length?"read "+wires(read)+" in Z. "+(read.length===1?"Average +1 for 0, -1 for 1.":"Average +1 for even parity, -1 for odd."):
        "nothing to read: the identity term always averages 1.");
    return {pauli,coefficient,basis,read,rotate,key:rotate.map(([a,q])=>a+q).join(",")};
  }
  // Real amplitudes only (RY, CX, RZ(0)): a Pauli word with an odd number of Y averages exactly 0.
  function averagesZero(pauli,ops) {
    return (pauli.match(/Y/g)||[]).length%2===1&&ops.every(({g,a})=>g==="ry"||g==="cx"||(g==="rz"&&a===0));
  }
  function spinEnergy(p,config) {
    const trial=spinCircuit(p,config), groups=new Map();
    const terms=hamiltonianOf(config).terms.map(([pauli,coefficient])=>{
      const {basis,read,rotate,key}=measurement(pauli,coefficient);
      if (!groups.has(key)) groups.set(key,probs({n:trial.n,ops:trial.ops.concat(rotate.map(([a,q])=>a==="X"?gate("h",q):rot("rx",pi/2,q)))}));
      const expectation=averagesZero(pauli,trial.ops)?0:groups.get(key).reduce((sum,prob,bits)=>{
        const parity=read.reduce((acc,q)=>acc^((bits>>q)&1),0);
        return sum+(parity?-prob:prob);
      },0);
      return {pauli,coefficient,expectation,contribution:coefficient*expectation,basis};
    });
    const value=terms.reduce((sum,t)=>sum+t.contribution,0);
    return {terms,value,...(config.example==="one-spin"?{meanZ:terms[0].expectation,meanX:terms[1].expectation}:{})};
  }
  // Align the decimal inputs before subtracting or multiplying them. Keep
  // these integers local: saved experiments and the simulator use Numbers.
  function decimalUnits(numbers) {
    const parts=numbers.map(value=>{
      const [digits,exponent=0]=String(value).split("e");
      const [whole,fraction=""]=digits.split(".");
      return {integer:BigInt(whole+fraction),places:fraction.length-Number(exponent)};
    });
    const places=Math.max(0,...parts.map(p=>p.places));
    return {places,units:parts.map(p=>p.integer*10n**BigInt(places-p.places))};
  }
  // Keep the RY overlap (1+cos x)/2 at high precision throughout training.
  // Rounding at each update can move a symmetric score across the decision boundary.
  const kernelPlaces=50, kernelScale=10n**BigInt(kernelPlaces);
  const kernelPi=314159265358979323846264338327950288419716939937510n;
  function preciseOverlap(distance,half){
    if(2n*distance===half)return kernelScale/2n;
    const reflected=2n*distance>half;
    const x=kernelPi*(reflected?half-distance:distance)/half;
    // Cosine series on [0, pi/2]; stop when a term is below one fixed-point unit.
    let term=kernelScale,cosine=term;
    for(let k=2n;term!==0n;k+=2n){
      term=-term*x*x/(kernelScale*kernelScale*k*(k-1n));
      cosine+=term;
    }
    return (kernelScale+(reflected?-cosine:cosine))/2n;
  }
  function kernelSum(terms) {
    // Keep loss and gradient norm independent of the order of the examples.
    if(terms.length<2)return terms[0]??0;
    terms.sort((a,b)=>Math.abs(b)-Math.abs(a)||a-b);
    let sum=0,error=0;
    for(const term of terms){
      const next=sum+term;
      error+=Math.abs(sum)>=Math.abs(term)?(sum-next)+term:(term-next)+sum;
      sum=next;
    }
    return sum+error;
  }
  let features;
  function kernelFeatures(data) {
    // Fixed feature maps: changing classical alphas never requires new quantum overlaps.
    if(!data&&features)return features;
    const refs=data?.train||training, rows=refs.concat(data?.held||validation);
    const parcel=!data||data.domain==="parcel-mass-kg";
    const {units,places}=decimalUnits(rows.map(r=>parcel?r.z:r.x/pi));
    const half=(parcel?10n:1n)*10n**BigInt(places);
    function overlaps(query){
      const distances=refs.map((_,i)=>{
        const d=(units[i]>query?units[i]-query:query-units[i])%(2n*half);
        return d>half?2n*half-d:d;
      });
      const values=distances.map(d=>{
        if(2n*d===half)return 0.5;
        // Evaluate the smaller probability to avoid cancellation near K=0.
        const low=2n*d>half, folded=low?half-d:d;
        const angle=Number(folded+"e-"+places)*pi/(parcel?10:1);
        const small=probs(overlap(angle,0))[1];
        return low?small:1-small;
      });
      return {values,precise:distances.map(d=>preciseOverlap(d,half))};
    }
    const kernels=units.map(overlaps);
    const result={train:kernels.slice(0,refs.length),held:kernels.slice(refs.length)};
    if(!data)features=result;
    return result;
  }
  function kernelTraining(data,initial) {
    const {train,held}=kernelFeatures(data),examples=data?.train||training;
    const input=decimalUnits(initial), places=Math.max(kernelPlaces,input.places);
    const start=input.units.map(v=>v*10n**BigInt(places-input.places));
    const unit=10n**BigInt(places),limit=1000000n*unit;
    const number=v=>Number(v+"e-"+places);
    const dot=(row,p)=>row.precise.reduce((s,k,j)=>s+k*p[j],0n);
    function evaluate(p){
      const score=row=>Number(dot(row,p)+"e-"+(places+kernelPlaces));
      return classifierMetrics(train.map(score),held.map(score),data);
    }
    function differentiate(p){
      // dL/dalpha = 2 K^T (K alpha - y) / N. Each matrix product adds
      // one factor of kernelScale. Held-out data never enter this sum.
      const errors=train.map((row,i)=>dot(row,p)-BigInt(examples[i].label)*unit*kernelScale);
      const divisor=BigInt(train.length)*kernelScale*kernelScale;
      const slopes=p.map((_,j)=>2n*train.reduce((s,row,i)=>s+row.precise[j]*errors[i],0n)/divisor);
      function descend(step){
        const {units:[rate],places:digits}=decimalUnits([step]);
        const scale=10n**BigInt(digits);
        return p.map((x,j)=>x-rate*slopes[j]/scale);
      }
      return {gradient:slopes.map(number),descend};
    }
    return {start,evaluate,differentiate,number,limit};
  }
  function evaluator(key,config) {
    if (key==="vqe") return p=>spinEnergy(p,config);
    if (key==="qaoa") {
      const model=qaoaModel();
      return p=>model.evaluate(p,config);
    }
    if (key==="classifier") {
      const score=(rows,p)=>rows.map(({x})=>probs(model(p,x))[1]);
      const train=config.data?.train||training,held=config.data?.held||validation;
      const reflected=new Map();
      if(!config.data||config.data.domain==="parcel-mass-kg"){
        for(const {z,label} of train.concat(held)){
          if(!label)continue;
          // Reflect in decimal kg before encoding, e.g. 10 - 9.9 is exactly 0.1.
          const {units,places}=decimalUnits([10,z]);
          reflected.set(z,parcelMassToAngle(Number((units[0]-units[1])+"e-"+places)));
        }
      }
      return p=>classifierMetrics(score(train,p),score(held,p),config.data,p,reflected);
    }
    throw Error("Unknown circuit objective.");
  }
  function gradient(evaluate,p,value) {
    const h=1e-5;
    return p.map((_,j)=>{
      const plus=p.slice(), minus=p.slice(); plus[j]+=h; minus[j]-=h;
      if (plus[j]>1e6) return (value-evaluate(minus).value)/h;
      if (minus[j]<-1e6) return (evaluate(plus).value-value)/h;
      return (evaluate(plus).value-evaluate(minus).value)/(2*h);
    });
  }
  function run(key,options={}) {
    const s=spec(key,options.config), {initial=s.initial,rate=s.rate,iterations=s.iterations}=options;
    parameters(s,initial);
    if (!Number.isFinite(rate) || rate<=0 || rate>1000) throw new RangeError("Rate must be in (0, 1000].");
    if (!Number.isInteger(iterations) || iterations<0 || iterations>500) throw new RangeError("Use 0 to 500 iterations.");
    // Count incoming trials, any finite-difference probes and the initial evaluation.
    const kernel=key==="kernel"?kernelTraining(s.config.data,initial):null;
    const objective=kernel?.evaluate??evaluator(key,s.config), sign=s.direction==="min"?-1:1;
    let evaluations=0, trials=[];
    const evaluate=p=>{evaluations++; return objective(p);};
    let p=kernel?.start??initial.slice(), result=evaluate(p), stepSize=0;
    const rows=[];
    for (let iteration=0; iteration<=iterations; iteration++) {
      const analytic=kernel?.differentiate(p);
      const g=analytic?.gradient??gradient(evaluate,p,result.value);
      const norm2=key==="kernel"?kernelSum(g.map(x=>x*x)):g.reduce((sum,x)=>sum+x*x,0);
      rows.push({iteration,params:kernel?p.map(kernel.number):p.slice(),...result,gradient:g,stepSize,evaluations,attempts:trials.length,trials});
      if (iteration===iterations) break;
      stepSize=0; trials=[]; evaluations=0;
      if (norm2<=1e-20) continue;
      // Armijo backtracking uses the signed improvement, so the same test serves max and min.
      for (let step=rate,attempt=0; attempt<32; attempt++,step/=2) {
        const next=analytic?analytic.descend(step):p.map((x,j)=>x+sign*step*g[j]);
        // Attempts include rejected candidates and the accepted one, if any. A null
        // value denotes an out-of-bounds proposal rejected without an evaluation.
        if (next.some(x=>kernel?x>kernel.limit||x< -kernel.limit:Math.abs(x)>1e6)) {
          trials.push({stepSize:step,value:null,accepted:false});
          continue;
        }
        const candidate=evaluate(next);
        const accepted=sign*(candidate.value-result.value)>=1e-4*step*norm2;
        trials.push({stepSize:step,value:candidate.value,accepted});
        if (accepted) {
          p=next; result=candidate; stepSize=step; break;
        }
      }
    }
    return rows;
  }
  return {averagesZero,spec,examples,run,circuit,parcelMassToAngle,parcelData,parseHamiltonian,formatHamiltonian,spinHamiltonian,hamiltonianMatrix,symmetricEigenvalues,hermitianEigenvalues,groundEnergy};
})();
if (typeof module!=="undefined" && module.exports) module.exports=Optimization;
