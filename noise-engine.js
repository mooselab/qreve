/* Exact logical-register noise model. q0 is the low bit; complex arrays are interleaved. */
"use strict";
const NoiseEngine = (() => {
  const ket = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const limits = Object.freeze({qubits:5, gates:128, shots:8192, maxGamma:32, maxPecWork:8_000_000});
  const names={dephase:"Phase damping",phase:"Random phase flip",depolar:"Depolarization",t1:"Energy relaxation (T1)",t2:"Relaxation + dephasing (T1 / T2)",readout:"Classical readout flips"};
  const strength={dephase:"Strength d (0 to 1)",depolar:"Replacement probability p (0 to 1)",phase:"Flip probability p (0 to < 0.5)",readout:"Flip probability p (0 to < 0.5)"};
  const durations={time:"Time after each gate",t1:"T1",t2:"T2"};
  const fields={p:strength.depolar,...Object.fromEntries(Object.entries(durations).map(([k,label])=>[k,label+" (µs)"]))};
  const kinds=Object.keys(names);
  const prob = x => Math.max(0,Math.min(1,x));
  const signed = x => Math.max(-1,Math.min(1,x));
  const sum=a=>a.reduce((s,x)=>s+x,0);
  const amplitudeRoundoff = gates => 8*(gates+1)*Number.EPSILON;
  // Like displayMarginal, square the amplitude error bound for Born probabilities.
  // Do this before adding physical noise: even much smaller decay tails can be real.
  function referenceProbabilities(v,gates,exactTurns) {
    const floor=exactTurns?amplitudeRoundoff(gates)**2:0;
    const ps=ket.probabilities(v).map(p=>p<=floor?0:p), mass=sum(ps);
    return ps.map(p=>p/mass);
  }
  function densityProbabilities(r,ideal,ch,gates) {
    const eps=amplitudeRoundoff(gates);
    return ideal.map((reference,i)=>{
      const p=prob(r[2*i*(ideal.length+1)]);
      if(ch.up||ch.down)return p; // Population transfer, including arbitrarily small tails.
      if(ch.coherence===1&&Math.abs(p-reference)<=eps)return reference;
      return !reference&&p<=eps**2?0:p;
    });
  }
  function requireThat(ok, message) { if (!ok) throw new RangeError(message); }
  function integer(x, lo, hi) { return Number.isSafeInteger(x) && x >= lo && x <= hi; }
  function validateNoise(input) {
    requireThat(input && kinds.includes(input.kind), "Choose a supported noise channel.");
    const {kind, p=0.1, time=5, t1=80, t2=60} = input;
    requireThat(Number.isFinite(p) && p>=0 && p<=1, (kind==="dephase"?"d":"p")+" must be between 0 and 1.");
    requireThat(!["phase","readout"].includes(kind) || p<0.5, "This channel needs p < 0.5.");
    requireThat(Number.isFinite(time) && time>=0 && Number.isFinite(t1) && t1>0 &&
      Number.isFinite(t2) && t2>0, "Use nonnegative finite time and positive finite T1/T2.");
    requireThat(kind !== "t2" || t2/2<=t1, "T2 must be at most 2 × T1.");
    return {kind,p,time,t1,t2};
  }
  // The teaching controls have tighter time limits than the mathematical channel API.
  function inputRanges(kind) {
    if (kind==="t1") return {time:[0,300],t1:[.001,10000]};
    if (kind==="t2") return {time:[0,300],t1:[.001,10000],t2:[.001,10000]};
    return {p:[0,kind==="phase" || kind==="readout" ? .5 : 1]};
  }
  function experimentNoise(input) {
    const noise=validateNoise(input);
    for (const [key,[lo,hi]] of Object.entries(inputRanges(noise.kind))) {
      requireThat(noise[key]>=lo && noise[key]<=hi,
        durations[key]+" must be between "+lo+" and "+hi+" µs.");
    }
    return noise;
  }
  function describe(input) {
    const {kind,p,time,t1,t2}=validateNoise(input);
    if (kind==="t1" || kind==="t2") return names[kind]+": each affected qubit relaxes toward |0⟩ for "+
      time+" µs after each gate. T1 = "+t1+" µs"+(kind==="t2"?", T2 = "+t2+" µs":" (T2 = 2 × T1)")+".";
    const label=names[kind]+" ("+(kind==="dephase"?"d":"p")+"="+p+"). ";
    if (kind==="readout") return label+"Each detector can flip its recorded bit independently without changing the state before measurement.";
    const effect={dephase:"X and Y shrink by a factor of 1 − d, while Z stays unchanged",phase:"a Z gate is applied with probability p",depolar:"the qubit is replaced by a completely random state with probability p"};
    return label+"After each gate, on each qubit it touches, "+effect[kind]+".";
  }
  function fitDesign(scales, degree) {
    requireThat(Array.isArray(scales) && integer(scales.length,2,6), "Choose two to six noise scales.");
    const s=Array.from(scales);
    requireThat(s.every(v=>Number.isFinite(v)&&v>=1) && new Set(s).size===s.length, "Scales must be distinct, finite, and >= 1.");
    requireThat(integer(degree,1,2) && degree<s.length, "Use degree 1 or 2, strictly below the number of scales.");
    // Fit in [-1,1]. A=QR, so the prediction weights at x are Q R^-T v(x).
    const lo=Math.min(...s), span=Math.max(...s)-lo, normalize=x=>2*((x-lo)/span)-1, t=s.map(normalize);
    const Q=[], R=[];
    for (let j=0;j<=degree;j++) {
      const col=t.map(v=>v**j); R[j]=[];
      for (let k=0;k<j;k++) {
        const dot=col.reduce((sum,v,i)=>sum+v*Q[k][i],0);
        R[k][j]=dot;
        for (let i=0;i<s.length;i++) col[i]-=dot*Q[k][i];
      }
      R[j][j]=Math.hypot(...col);
      requireThat(R[j][j]>1e-8, "Ill-conditioned noise scales: separate the fit points.");
      Q[j]=col.map(v=>v/R[j][j]);
    }
    function weightsAt(x) {
      // At exactly d+1 scales the interpolation formula in the lesson avoids
      // subtracting nearly equal QR terms for a genuinely tiny fit weight.
      if(x===0&&s.length===degree+1)
        return s.map((si,i)=>s.reduce((w,sj,j)=>i===j?w:w*(sj/(sj-si)),1));
      const at=normalize(x), coeff=[];
      for (let j=0;j<=degree;j++) coeff[j]=(at**j-coeff.reduce((z,c,k)=>z+c*R[k][j],0))/R[j][j];
      return s.map((_,i)=>{
        const terms=coeff.map((c,k)=>c*Q[k][i]),weight=sum(terms);
        return Math.abs(weight)<=terms.length*Number.EPSILON*sum(terms.map(Math.abs))?0:weight;
      });
    }
    const weights=weightsAt(0);
    requireThat(weights.reduce((z,w)=>z+Math.abs(w),0)<=1000, "Ill-conditioned zero-noise extrapolation: choose wider or lower scales.");
    return {scales:s,degree,weights,weightsAt};
  }
  function validateScales(scales, degree=1) {
    const fit=fitDesign(scales,degree);
    return {scales:fit.scales,degree,weights:fit.weights};
  }

  function compile(program) {
    requireThat(program && integer(program.n,1,limits.qubits) && Array.isArray(program.ops) &&
      program.ops.length<=limits.gates, "Use a program with 1-5 qubits and at most 128 gates.");
    const {n,ops}=program, d=2**n;
    ket.check(n,ops);
    const gates=ops.map(op=>{
      const q=op.q, target=1<<q.at(-1), control=q.slice(0,-1).reduce((m,w)=>m|(1<<w),0);
      const swap=op.g==="swap", pairs=[];
      for (let i=0;i<d;i++) if (!(i&target) && (i&control)===control)
        pairs.push(i,swap?i^target^control:i|target);
      // Read the active 2x2 block from Ket itself, including controlled phases.
      const local=swap?{g:"x",q:[0]}:{...op,q:q.map((_,i)=>i)}, k=local.q.length, l=1<<(k-1), a=l-1;
      function column(j) {
        const v=new Float64Array(2*(1<<k)); v[2*(a+j*l)]=1;
        return ket.evolve(k,[local],v);
      }
      const left=column(0),right=column(1),m=[];
      for (const i of [a,a+l]) m.push(left[2*i],left[2*i+1],right[2*i],right[2*i+1]);
      // At exact multiples of pi the sine or cosine of the half-angle
      // vanishes. Clean the gate, not small populations after interference.
      if(ket.rotated.includes(op.g)&&op.a%(op.g==="cp"?Math.PI/2:Math.PI)===0){
        for(let i=0;i<m.length;i++)m[i]=Math.round(m[i])||0;
      }
      return {q:q.slice(),pairs,m,conj:m.map((v,i)=>i%2?-v:v)};
    });
    const exactTurns=ops.every(({g,a})=>!ket.rotated.includes(g)||a%(g==="cp"?Math.PI:Math.PI/2)===0);
    const psi=new Float64Array(2*d);psi[0]=1;
    for(const gate of gates)applyVector(psi,gate);
    return {n,d,gates,psi,exactTurns,idealProbabilities:referenceProbabilities(psi,gates.length,exactTurns),
      idealBloch:Array.from({length:n},(_,q)=>ket.bloch(psi,q))};
  }

  function pair(v,i,j,stride,count,m) {
    for (let k=0;k<count;k++,i+=stride,j+=stride) {
      const x=v[i],y=v[i+1],z=v[j],w=v[j+1];
      v[i]   = m[0]*x-m[1]*y+m[2]*z-m[3]*w;
      v[i+1] = m[0]*y+m[1]*x+m[2]*w+m[3]*z;
      v[j]   = m[4]*x-m[5]*y+m[6]*z-m[7]*w;
      v[j+1] = m[4]*y+m[5]*x+m[6]*w+m[7]*z;
    }
  }
  function unitary(r,d,{pairs,m,conj}) {
    for (let k=0;k<pairs.length;k+=2) pair(r,2*d*pairs[k],2*d*pairs[k+1],2,d,m);
    for (let k=0;k<pairs.length;k+=2) pair(r,2*pairs[k],2*pairs[k+1],2*d,d,conj);
  }
  function channel({kind,p,time,t1,t2},scale) {
    requireThat(Number.isFinite(scale) && scale>=1, "Noise scale must be finite and >= 1.");
    let down=0, up=0, survival=1, coherence=1, detector=0;
    if (kind==="t1" || kind==="t2") {
      // Compute both probabilities directly: 1-down loses the tail for long waits.
      const exponent=-(time/t1)*scale;
      down=-Math.expm1(exponent);
      survival=Math.exp(exponent);
      coherence=Math.exp(-(kind==="t1"?(time/t1)/2:time/t2)*scale);
    } else {
      const flip=kind==="phase" || kind==="readout";
      const exponent=scale*Math.log1p(-(flip?2*p:p));
      if (kind==="readout") detector=-Math.expm1(exponent)/2;
      else {
        coherence=Math.exp(exponent);
        if (kind==="depolar") {up=down=-Math.expm1(exponent)/2;survival=1-down;}
      }
    }
    return {up,down,survival,coherence,detector};
  }
  function localChannel(r,d,q,{up,down,survival,coherence}) {
    if (!up && !down && coherence===1) return;
    const bit=1<<q, jump=2*d*bit;
    // Each spectator (row,column) selects one possibly non-Hermitian 2x2 block.
    for (let i=0;i<d;i++) if (!(i&bit)) for (let j=0;j<d;j++) if (!(j&bit)) {
      const a=2*(i*d+j),b=a+2*bit,c=a+jump,e=c+2*bit;
      for (let k=0;k<2;k++) {
        const v=r[a+k],w=r[e+k];
        r[a+k]=(1-up)*v+down*w; r[e+k]=up*v+survival*w;
        r[b+k]*=coherence; r[c+k]*=coherence;
      }
    }
  }
  function propagate(plan,ch) {
    const {d,gates}=plan, r=new Float64Array(2*d*d); r[0]=1;
    for (const gate of gates) {
      unitary(r,d,gate);
      for (const q of gate.q) localChannel(r,d,q,ch);
    }
    return r;
  }
  function localVector(r,d,q) {
    let x=0,y=0,z=0; const b=1<<q;
    for (let i=0;i<d;i++) if (!(i&b)) {
      const j=i|b,index=2*(i*d+j);
      x+=2*r[index]; y-=2*r[index+1]; z+=r[2*i*(d+1)]-r[2*j*(d+1)];
    }
    return [signed(x),signed(y),signed(z)];
  }
  // All wires, even if the lesson displays a marginal. Only probabilities include
  // detector flips. density is the row-major premeasurement matrix, interleaved Re/Im.
  function evaluate(program,noise,scale=1) {
    const ch=channel(validateNoise(noise),scale), plan=compile(program), {d,n,psi}=plan, r=propagate(plan,ch);
    const stateProbabilities=densityProbabilities(r,plan.idealProbabilities,ch,plan.gates.length);
    let purity=0,fidelity=0;
    for (let i=0;i<d;i++) for (let j=0;j<d;j++) {
      const k=2*(i*d+j), a=r[k],b=r[k+1],x=psi[2*j],y=psi[2*j+1];
      purity+=a*a+b*b;
      fidelity+=psi[2*i]*(a*x-b*y)+psi[2*i+1]*(a*y+b*x);
    }
    return {probabilities:ket.readout(stateProbabilities,n,ch.detector,ch.detector),stateProbabilities,
      idealProbabilities:plan.idealProbabilities,idealBloch:plan.idealBloch,
      bloch:Array.from({length:n},(_,q)=>localVector(r,d,q)),purity:prob(purity),fidelity:prob(fidelity),density:r};
  }
  function gateCalculation(beforeProgram,ops,noise) {
    const beforePlan=compile(beforeProgram),selected=compile({n:beforeProgram.n,ops}),ch=channel(validateNoise(noise),1);
    const before=propagate(beforePlan,ch),gateOnly=before.slice(),after=before.slice();
    const idealBefore=beforePlan.psi,idealAfter=idealBefore.slice(),terms=[];
    for(const gate of selected.gates){
      applyVector(idealAfter,gate);
      unitary(gateOnly,selected.d,gate);unitary(after,selected.d,gate);
      for(const q of gate.q)localChannel(after,selected.d,q,ch);
    }
    // Each row contributes conj(psi_i) * (rho psi)_i to the state fidelity.
    for(let i=0;i<selected.d;i++){
      let re=0,im=0;
      for(let j=0;j<selected.d;j++){const at=2*(i*selected.d+j),a=after[at],b=after[at+1],x=idealAfter[2*j],y=idealAfter[2*j+1];re+=a*x-b*y;im+=a*y+b*x;}
      const x=idealAfter[2*i],y=idealAfter[2*i+1];terms.push({i,re:x*re+y*im,im:x*im-y*re,rhoPsi:[re,im]});
    }
    const columns=Array.from({length:selected.d},(_,j)=>{
      const basis=new Float64Array(2*selected.d);basis[2*j]=1;
      for(const gate of selected.gates)applyVector(basis,gate);
      return basis;
    });
    return {n:selected.n,d:selected.d,before,gateOnly,after,idealBefore,idealAfter,columns,terms,channel:ch,
      exactTurns:beforePlan.exactTurns&&selected.exactTurns,fidelity:prob(terms.reduce((s,t)=>s+t.re,0))};
  }

  function term(estimate,mean,se,shots,ideal) { return {estimate,mean,se,shots,ideal,bias:mean===null?null:mean-ideal}; }
  function sample(mean,shots,ideal,draw) {
    const pPlus=prob((1+mean)/2), pMinus=prob((1-mean)/2);
    let plus=0;
    for (let i=0;i<shots;i++) if (draw()<pPlus) plus++;
    return {...term(2*plus/shots-1,mean,2*Math.sqrt(pPlus*pMinus/shots),shots,ideal),pPlus,counts:{plus,minus:shots-plus}};
  }
  function pauli(v,d,q,code) {
    const bit=1<<q, z=(code&2)?-1:1;
    for (let i=0;i<d;i++) if (!(i&bit)) {
      const j=2*(i|bit),k=2*i;
      if (code&1) {
        const re=v[k],im=v[k+1]; v[k]=z*v[j];v[k+1]=z*v[j+1];v[j]=re;v[j+1]=im;
      } else { v[j]*=z;v[j+1]*=z; }
    }
  }
  function vectorMean(v,d,wire,axis) {
    const bit=1<<wire;let sum=0;
    for (let i=0;i<d;i++) if (!(i&bit)) {
      const j=2*(i|bit),k=2*i,a=v[k],b=v[k+1],c=v[j],e=v[j+1];
      sum+=axis===2?a*a+b*b-c*c-e*e:axis===0?2*(a*c+b*e):2*(a*e-b*c);
    }
    return signed(sum);
  }
  function noPec(reason,ideal,gamma=null) {
    return {...term(null,null,null,0,ideal),supported:false,reason,gamma};
  }
  function inversePlan(plan,noise,readoutWires,maxGamma) {
    const {kind,p}=noise, {gates}=plan;
    // Pauli corrections are unital, so no signed mix of them inverts relaxation toward |0>.
    if (kind==="t1" || kind==="t2") {
      if (!noise.time || !gates.length) return {readout:false,depolar:false,events:0,loss:0,gamma:1,physical:0,negative:0};
      return {reason:"Energy relaxation pulls the state toward |0⟩, and no signed mix of X, Y and Z corrections can undo that."};
    }
    const readout=kind==="readout", depolar=kind==="depolar";
    const events=readout?readoutWires:gates.reduce((z,g)=>z+g.q.length,0);
    const loss=(kind==="phase" || readout)?2*p:p;
    if (events && loss>=1) return {reason:"At this strength the channel is singular: it wipes out part of the state completely, so it has no inverse."};
    const computedGamma=events?Math.exp(events*(Math.log1p(depolar?loss/2:0)-Math.log1p(-loss))):1;
    // The log/exp round trip can miss the inclusive limit by a few ulps.
    const gamma=Math.abs(computedGamma-maxGamma)<=4*Number.EPSILON*maxGamma?maxGamma:computedGamma;
    if (!Number.isFinite(gamma) || gamma>maxGamma)
      return {reason:"The sampling overhead Γ is above the browser limit of "+maxGamma+".",gamma:Number.isFinite(gamma)?gamma:null};
    // With depolarizing attenuation L=1-p, inverse weights are (1+3/L)/4
    // for I and (1-1/L)/4 for each other Pauli. Draw by normalized absolute weight.
    const physical=depolar?3*p/4:loss/2, negative=depolar?3*p/(2*(2+p)):physical;
    return {readout,depolar,loss,events,gamma,physical,negative};
  }
  function applyVector(v,{pairs,m}) {
    for (let k=0;k<pairs.length;k+=2) pair(v,2*pairs[k],2*pairs[k+1],0,1,m);
  }
  function pecWeights(program,input) {
    const noise=validateNoise(input),plan=compile(program),inv=inversePlan(plan,noise,plan.n,limits.maxGamma);
    if(inv.loss===undefined) return {...inv,coefficients:[],events:noise.kind==="readout"?plan.n:plan.gates.reduce((s,g)=>s+g.q.length,0)};
    if(!inv.events)return {...inv,localGamma:1,coefficients:[{operation:"I (no noise events)",eta:1,probability:1,sign:1}]};
    const L=1-inv.loss;
    const coefficients=inv.depolar?[
      {operation:"I",eta:(1+3/L)/4},...["X","Y","Z"].map(operation=>({operation,eta:(1-1/L)/4}))
    ]:[{operation:"I",eta:(1+1/L)/2},{operation:inv.readout?"Flip recorded bit":"Z",eta:(1-1/L)/2}];
    const localGamma=coefficients.reduce((s,c)=>s+Math.abs(c.eta),0);
    return {...inv,localGamma,coefficients:coefficients.map(c=>({...c,probability:Math.abs(c.eta)/localGamma,sign:c.eta<0?-1:1}))};
  }
  function gateTrajectory(v,plan,inverse,draw) {
    const {depolar,physical,negative}=inverse, fault=()=>depolar?1+Math.floor(3*draw()):2;
    let sign=1;
    v.fill(0);v[0]=1;
    for (const gate of plan.gates) {
      applyVector(v,gate);
      for (const q of gate.q) {
        // Compose the physical Pauli and independent inverse here, before the next gate.
        let correction=draw()<physical?fault():0;
        if (draw()<negative) {correction^=fault();sign=-sign;}
        if (correction) pauli(v,plan.d,q,correction);
      }
    }
    return sign;
  }
  function pec(plan,noise,wire,axis,ideal,shots,draw,maxGamma,maxWork) {
    const {gates,d}=plan, inv=inversePlan(plan,noise,1,maxGamma);
    if (inv.reason) return noPec(inv.reason,ideal,inv.gamma);
    const {readout,loss,events,gamma,physical,negative}=inv;
    const work=shots*(readout || !events || !loss?1:d*(1+gates.length+events));
    if (work>maxWork) return noPec("PEC would need more simulation work than the browser budget allows. Use fewer shots or a shorter circuit.",ideal,gamma);
    let signedSum=0, negativeSigns=0;
    const v=new Float64Array(2*d);
    for (let shot=0;shot<shots;shot++) {
      let sign=1, outcome;
      if (readout) {
        outcome=draw()<(1+ideal)/2?1:-1;
        if (draw()<physical) outcome=-outcome;
        if (draw()<negative) {outcome=-outcome;sign=-1;}
      } else if (!loss || !events) {
        outcome=draw()<(1+ideal)/2?1:-1;
      } else {
        sign=gateTrajectory(v,plan,inv,draw);
        outcome=draw()<(1+vectorMean(v,d,wire,axis))/2?1:-1;
      }
      if (sign<0) negativeSigns++;
      signedSum+=sign*outcome;
    }
    // A signed shot is +/-gamma. Its second moment is gamma^2, even if only one shot was taken.
    return {...term(gamma*signedSum/shots,ideal,Math.sqrt(Math.max(0,(gamma-ideal)*(gamma+ideal))/shots),shots,ideal),
      supported:true,reason:null,gamma,negativeSigns};
  }

  // Ideal Pauli analysis, with a detector flip only for the readout model. Bias and
  // SE are model-based; ideal/raw/each scale use independent measurement batches.
  // shots is per method, not per scale. Refused PEC consumes no shots or trajectories.
  function run(program,input,options={}) {
    const noise=validateNoise(input);
    requireThat(options && typeof options==="object" && !Array.isArray(options), "Expected run options.");
    const {shots=1000, wire=0, basis="Z", scales=[1,2,4], degree=1, pec:wantPec=true,
      rng=Math.random,maxGamma=limits.maxGamma,maxPecWork=limits.maxPecWork}=options;
    requireThat(integer(shots,1,limits.shots), "Use an integer budget from 1 through 8192 shots per method.");
    requireThat(integer(wire,0,(program?.n??0)-1) && ["X","Y","Z"].includes(basis), "Choose a valid physical wire and Pauli basis.");
    requireThat(typeof wantPec==="boolean" && typeof rng==="function", "Expected boolean pec and a random function.");
    requireThat(Number.isFinite(maxGamma) && maxGamma>=1 && maxGamma<=1e5 &&
      integer(maxPecWork,0,50_000_000), "maxGamma must be in [1,100000], maxPecWork an integer in [0,50000000].");
    const fit=fitDesign(scales,degree), plan=compile(program), axis="XYZ".indexOf(basis);
    const idealMean=signed(plan.idealBloch[wire][axis]), means=new Map();
    function mean(scale) {
      if (!means.has(scale)) {
        const ch=channel(noise,scale);
        const physical=noise.kind==="readout"?idealMean:localVector(propagate(plan,ch),plan.d,wire)[axis];
        means.set(scale,signed(physical*(1-2*ch.detector)));
      }
      return means.get(scale);
    }
    const draw=()=>{const v=rng();requireThat(v>=0 && v<1 && Number.isFinite(v),"rng must return a number in [0,1).");return v;};
    const ideal=sample(idealMean,shots,idealMean,draw), raw=sample(mean(1),shots,idealMean,draw);
    const count=fit.scales.length, weights=fit.weights, enough=shots>=count;
    const points=fit.scales.map((scale,i)=>{
      const m=mean(scale), n=Math.floor(shots/count)+(i<shots%count?1:0);
      return {...(enough?sample(m,n,idealMean,draw):{...term(null,m,null,0,idealMean),pPlus:(1+m)/2,counts:null}),
        scale,weight:weights[i]};
    });
    const weighted=field=>points.reduce((z,p)=>z+p.weight*p[field],0);
    const maxScale=Math.max(...fit.scales);
    const fitPoints=enough?Array.from({length:41},(_,i)=>{
      const scale=maxScale*(i/40), w=i===0?weights:fit.weightsAt(scale);
      return {scale,estimate:points.reduce((z,p,j)=>z+w[j]*p.estimate,0)};
    }):[];
    const zne={...term(enough?fitPoints[0].estimate:null,weighted("mean"),
      enough?Math.hypot(...points.map(p=>p.weight*p.se)):null,enough?shots:0,idealMean),
      supported:enough,reason:enough?null:"ZNE needs at least one shot per scale.",degree,weights,points,fitPoints};
    const corrected=wantPec?pec(plan,noise,wire,axis,idealMean,shots,draw,maxGamma,maxPecWork):noPec("PEC not requested.",idealMean);
    return {wire,basis,shots,idealMean,ideal,raw,zne,points,weights,pec:corrected,totalShots:ideal.shots+raw.shots+zne.shots+corrected.shots};
  }
  function halfL1(a,b,unitMass) {
    // Only discard relative roundoff if the entire distribution agrees.
    // In particular, any nonzero tail against a zero reference survives.
    if(unitMass&&a.every((x,i)=>Math.abs(x-b[i])<=2*Number.EPSILON*Math.max(x,b[i])))return 0;
    // For equal masses, recover the dominant bin's difference from the rest.
    // Subtracting two numbers near 1 loses the other half of a tiny rotation's TVD.
    const pivot=unitMass?a.findIndex((x,i)=>x>.5&&b[i]>.5):-1;
    let total=0,delta=0;
    for(let i=0;i<a.length;i++)if(i!==pivot){
      const d=a[i]-b[i];total+=Math.abs(d);delta+=d;
    }
    return (total+(pivot>=0?Math.abs(delta):0))/2;
  }
  function finiteVector(a) {
    requireThat((Array.isArray(a) || ArrayBuffer.isView(a)) && a.length>0, "Expected a nonempty numeric vector.");
    const v=Array.from(a);
    requireThat(v.every(Number.isFinite), "All vector components must be finite.");
    return v;
  }
  function tvd(p,q) {
    const a=finiteVector(p), b=finiteVector(q);
    requireThat(a.length===b.length, "Probability vectors must have equal lengths.");
    for (const v of [a,b]) requireThat(v.every(x=>x>=0 && x<=1) && Math.abs(sum(v)-1)<=1e-10,
      "TVD requires normalized nonnegative probability vectors.");
    return Math.min(1,halfL1(a,b,true));
  }
  // Classical (Hellinger) fidelity between two distributions: (sum of sqrt(p q))^2.
  // The circuit-level "fidelity" of application benchmarks; 1 only for identical distributions.
  function hellingerFidelity(p,q) {
    const a=finiteVector(p), b=finiteVector(q);
    requireThat(a.length===b.length, "Probability vectors must have equal lengths.");
    for (const v of [a,b]) requireThat(v.every(x=>x>=0 && x<=1) && Math.abs(sum(v)-1)<=1e-10,
      "Hellinger fidelity requires normalized nonnegative probability vectors.");
    return Math.min(1,a.reduce((s,x,i)=>s+Math.sqrt(x*b[i]),0)**2);
  }
  function projectDistribution(q) {
    const v=finiteVector(q), max=v.reduce((a,b)=>Math.max(a,b));
    if(v.every(x=>x>=0)&&sum(v)===1)return v;
    // Projection is invariant to translation. Only entries within one of the
    // maximum can be active; shifting avoids cancellation even at Number.MAX_VALUE.
    const shifted=v.map(x=>x-max), sorted=shifted.filter(x=>x> -1).sort((a,b)=>b-a);
    let total=0,theta=-1;
    for (let i=0;i<sorted.length;i++) {
      total+=sorted[i];
      const next=(total-1)/(i+1);
      if (sorted[i]<=next) break;
      theta=next;
    }
    // At this boundary the largest bin already has the full unit mass.
    if(theta===-1)return shifted.map(x=>Number(x===0));
    return shifted.map(x=>Math.max(0,x-theta));
  }

  function measurementPlan(plan,basis) {
    requireThat(["X","Y","Z"].includes(basis), "Use X, Y, or Z as the register measurement basis.");
    const h=Math.SQRT1_2, rotations=[];
    if (basis!=="Z") {
      // X analysis is H; Y analysis is H S-dagger. These are basis changes,
      // not extra circuit/noise events.
      const m=basis==="X"?[h,0,h,0,h,0,-h,0]:[h,0,0,-h,h,0,0,h];
      for (let q=0;q<plan.n;q++) {
        const bit=1<<q, pairs=[];
        for (let i=0;i<plan.d;i++) if (!(i&bit)) pairs.push(i,i|bit);
        rotations.push({m,conj:m.map((x,i)=>i%2?-x:x),pairs});
      }
    }
    const v=plan.psi.slice();
    for (const r of rotations) applyVector(v,r);
    return {rotations,idealProbabilities:referenceProbabilities(v,plan.gates.length+rotations.length,plan.exactTurns)};
  }
  function noisyDistribution(plan,measurement,noise,scale) {
    const ch=channel(noise,scale);
    if (noise.kind==="readout") return ket.readout(measurement.idealProbabilities,plan.n,ch.detector,ch.detector);
    const r=propagate(plan,ch);
    for (const rotation of measurement.rotations) unitary(r,plan.d,rotation);
    return densityProbabilities(r,measurement.idealProbabilities,ch,plan.gates.length+measurement.rotations.length);
  }
  function distribution(program,input,basis="Z",scale=1) {
    const noise=validateNoise(input), plan=compile(program), measurement=measurementPlan(plan,basis);
    return {idealProbabilities:measurement.idealProbabilities,probabilities:noisyDistribution(plan,measurement,noise,scale)};
  }
  function sampler(p) {
    let mass=0;
    const cdf=p.map(x=>(mass+=x));
    return draw=>{
      const t=draw()*mass;
      let lo=0,hi=cdf.length-1;
      while (lo<hi) {
        const m=(lo+hi)>>>1;
        if (t<cdf[m] || mass===cdf[m]) hi=m; else lo=m+1;
      }
      return lo;
    };
  }
  // se: model-based standard error of each frequency, sqrt(p(1-p)/N) with the exact p.
  function histogram(exact,shots,draw) {
    const counts=Array(exact.length).fill(0), sampleBin=sampler(exact);
    for (let i=0;i<shots;i++) counts[sampleBin(draw)]++;
    return {shots,counts,frequencies:counts.map(c=>c/shots),exact,se:exact.map(p=>Math.sqrt(p*(1-p)/shots))};
  }
  function unavailable(reason) {
    return {supported:false,reason,shots:0,counts:null,frequencies:null,exact:null,quasi:null,
      probabilities:null,tvd:null,hellinger:null,rawHalfL1:null,rawMass:null,negativeMass:null,projectionDistance:null};
  }
  function distributionResult(stats,ideal,quasi=stats.frequencies,method="shots",gain=1,projectionInput=quasi) {
    const rawMass=sum(quasi);
    // Avoid a subtract-and-add round trip on an already valid estimate. Even a
    // tiny negative entry still needs projection; only the sum has roundoff slack.
    const valid=quasi.every(x=>x>=0)&&Math.abs(rawMass-1)<=8*quasi.length*Number.EPSILON*Math.max(1,gain);
    const probabilities=method==="shots"?quasi:valid?quasi.map(prob):projectDistribution(projectionInput);
    return {...stats,supported:true,reason:null,quasi,probabilities,tvd:tvd(probabilities,ideal),hellinger:hellingerFidelity(probabilities,ideal),
      rawHalfL1:halfL1(quasi,ideal,method!=="pec"||rawMass===1),rawMass,negativeMass:sum(quasi.map(x=>Math.max(0,-x))),
      projectionDistance:valid?0:Math.hypot(...quasi.map((x,i)=>x-probabilities[i]))};
  }
  function pecDistribution(plan,measurement,noise,shots,draw,maxGamma,maxWork) {
    const {n,d,gates}=plan, {idealProbabilities:ideal,rotations}=measurement;
    const inv=inversePlan(plan,noise,n,maxGamma), {gamma,events,loss,physical,negative,readout}=inv;
    const work=shots*(!loss || !events?1:readout?1+n:d*(1+gates.length+events+rotations.length));
    if (inv.reason || work>maxWork) return noDistributionPec(inv.reason || "PEC would need more simulation work than the browser budget allows. Use fewer shots or a shorter circuit.",gamma);
    const positiveCounts=Array(d).fill(0),negativeCounts=Array(d).fill(0),v=new Float64Array(2*d);
    const idealBin=sampler(ideal);
    for (let shot=0;shot<shots;shot++) {
      let sign=1,bin;
      if (!loss || !events) bin=idealBin(draw);
      else if (readout) {
        bin=idealBin(draw);
        for (let q=0;q<n;q++) {
          if (draw()<physical) bin^=1<<q;
          if (draw()<negative) {bin^=1<<q;sign=-sign;}
        }
      } else {
        sign=gateTrajectory(v,plan,inv,draw);
        for (const r of rotations) applyVector(v,r);
        bin=sampler(ket.probabilities(v))(draw);
      }
      (sign<0?negativeCounts:positiveCounts)[bin]++;
    }
    const counts=positiveCounts.map((c,i)=>c+negativeCounts[i]);
    const signedCounts=positiveCounts.map((c,i)=>c-negativeCounts[i]),peak=Math.max(...signedCounts);
    const quasi=signedCounts.map(c=>gamma*c/shots);
    // Translate in integer counts before scaling: a unit gap must project
    // to zero without erasing genuinely positive entries near the boundary.
    const shifted=signedCounts.map(c=>(c-peak)/shots*gamma);
    return {...distributionResult({shots,counts,frequencies:counts.map(x=>x/shots),exact:ideal},ideal,quasi,"pec",1,shifted),
      gamma,negativeSigns:sum(negativeCounts),positiveCounts,negativeCounts,plusCounts:positiveCounts,minusCounts:negativeCounts};
  }
  function noDistributionPec(reason,gamma=null) {
    return {...unavailable(reason),gamma,negativeSigns:null,positiveCounts:null,negativeCounts:null,plusCounts:null,minusCounts:null};
  }
  function runDistribution(program,input,options={}) {
    const noise=validateNoise(input);
    requireThat(options && typeof options==="object" && !Array.isArray(options), "Expected distribution options.");
    const {shots=1000,basis="Z",wire=0,scales=[1,2,4],degree=1,zne:wantZne=true,pec:wantPec=false,
      rng=Math.random,maxGamma=limits.maxGamma,maxPecWork=limits.maxPecWork}=options;
    requireThat(integer(shots,1,limits.shots), "Use an integer budget from 1 through 8192 shots per method.");
    requireThat(integer(wire,0,(program?.n??0)-1), "Choose a valid physical wire.");
    requireThat(typeof wantZne==="boolean" && typeof wantPec==="boolean" && typeof rng==="function",
      "Expected boolean zne and pec and a random function.");
    requireThat(Number.isFinite(maxGamma) && maxGamma>=1 && maxGamma<=1e5 && integer(maxPecWork,0,50_000_000),
      "maxGamma must be in [1,100000], maxPecWork an integer in [0,50000000].");
    const fit=wantZne?fitDesign(scales,degree):null, plan=compile(program), measurement=measurementPlan(plan,basis);
    const idealProbabilities=measurement.idealProbabilities, cache=new Map();
    function exact(scale) {
      if (!cache.has(scale)) cache.set(scale,noisyDistribution(plan,measurement,noise,scale));
      return cache.get(scale);
    }
    const draw=()=>{const x=rng();requireThat(Number.isFinite(x)&&x>=0&&x<1,"rng must return a number in [0,1).");return x;};
    const ideal=distributionResult(histogram(idealProbabilities,shots,draw),idealProbabilities);
    const raw=distributionResult(histogram(exact(1),shots,draw),idealProbabilities);
    let zne;
    if (!fit || shots<fit.scales.length) {
      zne={...unavailable(fit?"ZNE needs at least one shot per scale.":"ZNE not requested."),points:null,weights:null,degree,weightNorm:null,se:null};
    } else {
      const k=fit.scales.length, weights=fit.weights;
      const points=fit.scales.map((scale,i)=>({...histogram(exact(scale),Math.floor(shots/k)+Number(i<shots%k),draw),scale,weight:weights[i]}));
      // The fit reproduces constants (sum of weights = 1). Center on the
      // strongest sample so a constant bin is exact even for a high-gain fit.
      const anchor=points.reduce((a,b)=>Math.abs(a.weight)>=Math.abs(b.weight)?a:b);
      const combine=field=>idealProbabilities.map((_,i)=>{
        const base=anchor[field][i];
        const total=base+points.reduce((s,pt)=>s+pt.weight*(pt[field][i]-base),0);
        return Math.abs(total)<=8*points.length*Number.EPSILON*points.reduce((s,pt)=>s+Math.abs(pt.weight*pt[field][i]),0)?0:total;
      });
      // Independent batches: the variance of a raw ZNE value is sum of w^2 p(1-p)/N over the scales.
      // sum|w| bounds how far equal per-scale errors can move it.
      const se=idealProbabilities.map((_,i)=>Math.sqrt(points.reduce((s,pt)=>s+pt.weight**2*pt.se[i]**2,0)));
      // Different noisy scales do not form a single mitigated counting experiment.
      zne={...distributionResult({shots,counts:null,frequencies:null,exact:combine("exact")},idealProbabilities,combine("frequencies"),"zne",sum(weights.map(Math.abs))),
        points,weights,degree,weightNorm:sum(weights.map(Math.abs)),se};
    }
    const pec=wantPec?pecDistribution(plan,measurement,noise,shots,draw,maxGamma,maxPecWork):noDistributionPec("PEC not requested.");
    return {n:plan.n,basis,wire,shots,idealProbabilities,ideal,raw,zne,pec,totalShots:ideal.shots+raw.shots+zne.shots+pec.shots};
  }
  return {evaluate,gateCalculation,run,distribution,runDistribution,tvd,hellingerFidelity,projectDistribution,validateNoise,inputRanges,experimentNoise,validateScales,describe,pecWeights,amplitudeRoundoff,limits,names,strength,fields};
})();
if (typeof module!=="undefined" && module.exports) module.exports=NoiseEngine;
