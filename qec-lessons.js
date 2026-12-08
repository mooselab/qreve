"use strict";

const QecLessons = (() => {
  const gate = (g,...q) => ({g,q});
  const rotation = (g,a) => ({g,q:[0],a});
  const h = q => gate("h",q), cx = (c,t) => gate("cx",c,t);
  const rad = d => Number(d)*Math.PI/180;
  const select = (key,label,value,options) => ({key,label,value,type:"select",options});
  // The designer takes degrees; the circuit labels the same gate in radians.
  const angle = (key,label,value) => ({key,label,value,type:"number",min:-360,max:360,step:"any",
    hint:"Degrees here; the circuit shows radians: 180° = π rad ≈ 3.14 rad."});
  // Displayed kets use the angle bracket and a true minus sign: |+⟩, |−i⟩.
  const ket = s => "|"+String(s).replace(/-/g,"−")+"⟩";
  // Name only the faults that were chosen: "Apply X to q0 and Z to q1." or "Apply Z to q1."
  const faultText = (xFault,zFault) => "Apply "+[xFault==="None" ? "" : "X to "+xFault,
    zFault==="None" ? "" : "Z to "+zFault].filter(Boolean).join(" and ")+".";
  const wireName = q => "q"+q;
  const supports = n => Array.from({length:2**n},(_,mask) => {
    const wires = Array.from({length:n},(_,i)=>i).filter(q=>mask & (1<<q));
    return wires;
  }).sort((a,b)=>a.length-b.length).map(q=>q.map(wireName).join("+") || "None");
  const support = s => s==="None" ? [] : s.split("+").map(w=>Number(w.slice(1)));
  const checkX = (anc,wires) => [h(anc),...wires.map(q=>cx(anc,q)),h(anc)];
  const inject = (xs,zs) => [...xs.map(q=>gate("x",q)),...zs.map(q=>gate("z",q))];
  const l6 = "LOG 8490 Lecture 6, Quantum Hardware and Error Correction: repetition and auxiliary parity checks. ";

  function designed(base,brief,schema,construct) {
    function build(values) {
      const fields = schema.map(f=>{
        const v=values[f.key];
        if (typeof v!=="string" || (f.type==="select" ? !f.options.includes(v) :
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v) || !Number.isFinite(+v) || +v<f.min || +v>f.max))
          throw new RangeError("Invalid "+f.label+".");
        return {...f,value:v,...(f.options ? {options:[...f.options]} : {})};
      });
      const ops=[], stages=[];
      function block(title,text,gates) {
        ops.push(...gates);
        stages.push({step:ops.length,title,text});
      }
      const result=construct(values,block);
      return {...base,module:"Quantum error correction",...result,ops,stages,at:ops.length,
        design:{...brief,fields,build:edits=>build({...values,...edits})}};
    }
    return build(Object.fromEntries(schema.map(f=>[f.key,f.value])));
  }

  function probability(label,accept) {
    return full => ({label,value:full.reduce((sum,p,i)=>sum+(accept(i)?p:0),0)});
  }

  const phaseRead = ["Both neighboring X-basis pairs agree.","Only q0 and q1 disagree.",
    "Only q1 and q2 disagree.","Both neighboring X-basis pairs disagree."];
  const locations = ["no Z fault","a Z on q0","a Z on q2","a Z on q1"];
  const phase = designed({
    key:"phase-repetition",short:"Phase-flip repetition code",title:"Can you recover a qubit after a phase flip?",n:5,
    source:l6+"de Wolf, Quantum Computing: Lecture Notes, secs. 21.3-21.4, printed pp. 184-186 (no-cloning, Pauli faults, syndrome). This lab uses three-wire phase repetition, not Shor's nine-wire code."
  },{
    intro:"A Z fault swaps |+⟩ and |−⟩. Encode one state as α|+++⟩ + β|−−−⟩ so two parity checks can locate a single phase flip without reading the amplitudes.",
    task:"Prepare a logical state, then vary the Z fault from one wire to two. Compare their syndromes and the decoded-state test. Try an X fault too.",
    read:"There are TWO outputs. Error record: measure q3 and q4; for a Z on q1, expect 11. Recovery test: after correcting the data, undo the gates that prepared the original input, then measure q0; successful recovery gives 0. The error record is retained even when recovery succeeds. The results below report both separately from the same fresh executions.",
    fixed:"Three data wires, two ideal check ancillas. The encoder preserves a superposition of codewords; it does not make three copies of an unknown state."
  },[angle("theta","Logical polar angle (degrees)","70"),angle("phi","Logical relative phase (degrees)","35"),
    select("xFault","Apply X to","None",supports(3)),select("zFault","Apply Z to","q1",supports(3))],
  ({theta,phi,xFault,zFault},block)=>{
    const t=rad(theta), f=rad(phi), data=[0,1,2], xs=support(xFault), zs=support(zFault);
    block("Prepare the input","RY sets the branch weights; RZ sets their relative phase.",[rotation("ry",t),rotation("rz",f)]);
    block("Encode in the X basis","First correlate the Z-basis branches, then apply H on all three wires.",
      [cx(0,1),cx(0,2),...data.map(h)]);
    const errors=inject(xs,zs);
    const overlap=xs.some(q=>zs.includes(q));
    if (errors.length) block("Inject the selected faults",faultText(xFault,zFault)+
      (overlap ? " Where X and Z hit the same wire, together they act as Y up to a global phase." : ""),errors);
    block("Check X0 X1","q3 records the sign of X0 X1. Minus means the first two X-basis labels disagree.",checkX(3,[0,1]));
    block("Check X1 X2","q4 records the second sign. The check bits depend on the Z fault pattern, not the logical amplitudes.",checkX(4,[1,2]));
    block("Decode the data","Return to the Z basis and undo the encoding CNOTs. q0 now holds the logical carrier, possibly flipped.",
      [...data.map(h),cx(0,2),cx(0,1)]);
    // In the single-Z model only syndrome 01 (q4 q3) means q0 was flipped.
    block("Recover using the syndrome","Flip decoded q0 only for q3 q4 = 10: q3 = 1 and q4 = 0. The same recovery rule runs for every fault selection.",
      [gate("x",4),gate("ccx",3,4,0),gate("x",4)]);
    block("Test the decoded state","Undo the input phase, then its polar rotation. An intact logical state now gives q0 = 0.",
      [rotation("rz",-f),rotation("ry",-t)]);
    const [a,b,c]=data.map(q=>Number(zs.includes(q))), index=((b^c)<<1)|(a^b);
    const logicalX=zs.length>=2, logicalZ=xs.length%2===1;
    const residual=logicalX ? (logicalZ?"Y":"X") : (logicalZ?"Z":"I");
    const interpret=i=>phaseRead[i]+" With at most one Z fault, this indicates "+locations[i]+".";
    return {readout:[3,4],interpret,metric:probability("P(q0=0); final value tests logical recovery",i=>(i&1)===0),
      question:"Does this syndrome uniquely identify the selected fault? Did this particular input survive decoding?",
      answer:"q3 q4 = "+index.toString(2).padStart(2,"0").split("").reverse().join("")+". "+interpret(index)+" "+
        (residual==="I"?"The decoded logical state is restored.":"The residual logical operation is "+residual+" up to global phase. An eigenstate of "+residual+" can still pass the test.")+
        " Two Z faults mimic the complementary single fault; physical X faults do not trigger these checks."};
  });

  const states=["0","1","+","-","+i","-i"];
  function prepare(symbol,q) {
    if (symbol==="0") return [];
    if (symbol==="1") return [gate("x",q)];
    return [h(q),...(symbol.startsWith("-")?[gate("z",q)]:[]),...(symbol.endsWith("i")?[gate("s",q)]:[])];
  }
  const flags=[
    "Both checks passed. This is not proof of no fault: X on q0 and q1 together passes both checks.",
    "ZZZZ changed sign: the number of X components is odd and the number of Z components is even.",
    "XXXX changed sign: the number of Z components is odd and the number of X components is even.",
    "Both checks changed sign: one Y gives this result, but so do an X and a Z on different wires."
  ];
  const detector = designed({
    key:"four-qubit-detection",short:"Four-qubit error detector",title:"Detect a fault with the [[4,2,2]] code",n:6,
    source:l6+"de Wolf, ch. 21 exercise 4, printed pp. 189-190, is a related four-wire detector encoding ONE logical qubit. Here the two-logical-qubit code uses XXXX and ZZZZ (Harper & Flammia, arXiv:1806.02359, The 4 Qubit Code); this is an ideal classroom circuit, not a fault-tolerant hardware protocol."
  },{
    intro:"Four data wires can store two logical qubits in a subspace where XXXX and ZZZZ both have sign +1. A single physical X, Z or Y changes at least one sign.",
    task:"Move an X to another wire and compare the alarms. Add a Z on the same wire (Y up to phase), then on a different wire. Finally try X on q0+q1 with no Z.",
    read:"Read only auxiliary q4 and q5, in that left-to-right order. q4 records the ZZZZ check (detects an odd number of X components); q5 records the XXXX check (detects an odd number of Z components). A 1 is a failed check, not the address of a faulty wire.",
    fixed:"Four data wires, two ideal syndrome ancillas. This distance-two code detects single-wire Pauli faults; it does not locate or correct them."
  },[select("logical0","First logical input (q0)","+",states),select("logical1","Second logical input (q1)","0",states),
    select("couple","CNOT q0 to q1 before encoding","On",["On","Off"]),
    select("xFault","Apply X to","q0",supports(4)),select("zFault","Apply Z to","q0",supports(4))],
  ({logical0,logical1,couple,xFault,zFault},block)=>{
    const data=[0,1,2,3], xs=support(xFault), zs=support(zFault);
    block("Prepare two logical inputs","Prepare q0 in "+ket(logical0)+" and q1 in "+ket(logical1)+"."+
      (couple==="On"?" Then apply CNOT q0 to q1.":" No input coupling."),
      [...prepare(logical0,0),...prepare(logical1,1),...(couple==="On"?[cx(0,1)]:[])]);
    // For a=q0, b=q1, the branches are 0 (a^b) b a and its bitwise complement.
    block("Encode two logical qubits","q2 stores parity. q3 controls a coherent flip of the other three wires: each even-parity string is paired with its complement.",
      [cx(0,2),cx(1,2),h(3),cx(3,0),cx(3,1),cx(3,2)]);
    const errors=inject(xs,zs);
    if (errors.length) block("Inject the selected faults",faultText(xFault,zFault)+" No syndrome bit is set by the fault selector.",errors);
    block("Extract ZZZZ","Each data wire toggles q4 when it is 1. Odd parity signals an odd number of X components.",data.map(q=>cx(q,4)));
    block("Extract XXXX","q5 controls a flip of all four wires. Its final H turns the sign into a bit. The two checks commute because X and Z anticommute on four sites.",checkX(5,data));
    const index=2*(zs.length%2)+xs.length%2;
    return {readout:[4,5],interpret:i=>flags[i],metric:probability("P(nonzero syndrome); read after both checks",i=>(i>>4)!==0),
      question:"From q4 q5 alone, can you tell which wire was hit, or whether 00 means the logical state is intact?",
      answer:"q4 q5 = "+index.toString(2).padStart(2,"0").split("").reverse().join("")+". "+flags[index]+" The syndrome reports two parities, not a fault location. No recovery is applied."};
  });

  return [phase,detector];
})();

if (typeof module!=="undefined" && module.exports) module.exports=QecLessons;
