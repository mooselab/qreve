"use strict";

// One catalogue for the three complementary protection strategies. Legacy
// detector lessons stay available to source tests, not in the site's navigation.
const QecCodes = (() => {
  const phaseTemplate=(typeof module!=="undefined"&&module.exports?require("./qec-lessons.js"):QecLessons)[0];
  function phaseOnly(base){
    return {...base,protectedFault:"z",design:{...base.design,
      task:"Choose an input and toggle Z faults on the three data wires. Follow the majority vote in the X basis, then test recovery.",
      fields:base.design.fields.filter(f=>f.key!=="xFault"),
      build:edits=>{
        if(edits.xFault!==undefined&&edits.xFault!=="None")throw Error("Use Z faults on this page. Use the Shor code for combined X/Z faults.");
        return phaseOnly(base.design.build({...edits,xFault:"None"}));
      }}};
  }
  const g=(name,...q)=>({g:name,q}),rot=(name,a)=>({g:name,q:[0],a});
  const h=q=>g("h",q),cx=(a,b)=>g("cx",a,b),ccx=(a,b,t)=>g("ccx",a,b,t);
  const degrees=d=>Number(d)*Math.PI/180;
  const masks=n=>Array.from({length:2**n},(_,i)=>Array.from({length:n},(_,q)=>q).filter(q=>i&(1<<q)))
    .sort((a,b)=>a.length-b.length).map(qs=>qs.map(q=>"q"+q).join("+")||"None");
  function parseFault(text,n){
    if(text==="None")return [];
    if(typeof text!=="string"||!/^q\d+(?:\+q\d+)*$/.test(text))throw Error("Use None or wire names such as q0+q1.");
    const qs=text.split("+").map(q=>Number(q.slice(1)));
    if(qs.some(q=>q>=n)||new Set(qs).size!==qs.length)throw Error("Use distinct data wires q0 through q"+(n-1)+".");
    return qs.sort((a,b)=>a-b);
  }
  function build(kind,previous={},edits={}){
    const combined=kind==="shor",data=combined?9:3,n=combined?9:5;
    const v={theta:"70",phi:"35",xFault:combined?"q4":"q1",zFault:combined?"q4":"None",...previous,...edits};
    if(!combined&&v.zFault!=="None")throw Error("Use X faults on this page. Use the Shor code for combined X/Z faults.");
    for(const key of ["theta","phi"]){
      if(typeof v[key]!=="string"||!v[key].trim()||!Number.isFinite(+v[key])||Math.abs(+v[key])>360)throw Error("Use an angle from -360 to 360 degrees.");
    }
    const xs=parseFault(v.xFault,data),zs=parseFault(v.zFault,data),t=degrees(v.theta),f=degrees(v.phi);
    const ops=[],steps=[];
    const block=(kind,title,text,gates)=>{const from=ops.length;ops.push(...gates);steps.push({from,to:ops.length,kind,title,text});};
    block("prepare","Prepare the input to protect","RY sets the amplitudes and RZ sets the relative phase of the input on q0. This preparation is not part of error correction. Every other wire starts at zero.",[rot("ry",t),rot("rz",f)]);
    if(combined){
      block("encode","Outer code: protect against phase flips","CNOTs from q0 to q3 and q6 followed by H on those three wires encode the input as alpha|+++> + beta|---> on the three block leaders.",[cx(0,3),cx(0,6),h(0),h(3),h(6)]);
      block("encode","Inner codes: protect each leader against bit flips","Copy each leader's computational-basis label to two fresh wires with CNOTs. The blocks are q0 q1 q2, q3 q4 q5, q6 q7 q8. This is one encoded quantum state, not nine copies of the input.",[cx(0,1),cx(0,2),cx(3,4),cx(3,5),cx(6,7),cx(6,8)]);
    }else block("encode","Encode one qubit across three data wires","The two CNOTs map alpha|0> + beta|1> to alpha|000> + beta|111>. Only q0, q1 and q2 store the encoded data. q3 and q4 are check qubits.",[cx(0,1),cx(0,2)]);
    const encoded=ops.length,selected=[...xs.map(q=>"X on q"+q),...zs.map(q=>"Z on q"+q)].join("; ")||"No injected errors";
    block("fault","Inject the selected errors",selected+". "+(combined?"X and Z on the same wire are equivalent to Y up to a global phase. ":"Only X faults are injected in this experiment. ")+"The recovery gates below are fixed: they are not chosen from this selector.",[...xs.map(q=>g("x",q)),...zs.map(q=>g("z",q))]);
    const faultEnd=ops.length;
    if(combined){
      for(const [index,lead] of [0,3,6].entries())block("recover","Repair bit flips in block "+(index+1),"CNOTs store disagreements with q"+lead+" in q"+(lead+1)+" and q"+(lead+2)+". The Toffoli flips the leader only if both neighbours disagree. This decodes one block and corrects at most one X in it; its two working wires retain error information.",[cx(lead,lead+1),cx(lead,lead+2),ccx(lead+1,lead+2,lead)]);
      block("decode","Convert the remaining phase error into a bit flip","The three repaired leaders still carry the outer phase-repetition code. H on q0, q3 and q6 turns their +/− labels back into 0/1 labels. A Z in any one physical block has become an X on that block's leader.",[h(0),h(3),h(6)]);
      block("recover","Repair the phase error across the three blocks","Apply the same coherent majority rule to the leaders. q3 and q6 hold disagreements with q0; CCX corrects q0 when both disagree. q0 now holds the recovered input, while q1 through q8 may retain error information.",[cx(0,3),cx(0,6),ccx(3,6,0)]);
    }else{
      block("check","Check whether q0 and q1 agree","Two CNOTs write q0 XOR q1 into q3. Both encoded branches give the same answer. Thus this check does not reveal alpha or beta.",[cx(0,3),cx(1,3)]);
      block("check","Check whether q1 and q2 agree","Two more CNOTs write q1 XOR q2 into q4. Read q3 q4 from left to right. Under the single-X assumption, 10 identifies q0, 11 identifies q1, and 01 identifies q2.",[cx(1,4),cx(2,4)]);
      block("decode","Decode to the logical carrier q0","Undo the encoding CNOTs. An X originally on q1 or q2 moves into the discarded work wires; an X originally on q0 still flips the logical carrier.",[cx(0,2),cx(0,1)]);
      block("recover","Apply the majority decision to q0","After decoding, q0 still holds the first data label. Syndrome 10 means both other labels disagree with it, so flip q0; otherwise keep it. X on q4, CCX(q3,q4;q0), X on q4 implements that rule without measuring the data. q3 and q4 retain the error record.",[g("x",4),ccx(3,4,0),g("x",4)]);
    }
    block("test","Verify the original input was recovered","Undo the original RZ and RY preparation on q0, then measure q0. Success gives 0, even when the input was a superposition. Work and check wires need not return to zero. Passing this test for one input alone is not a guarantee for every input.",[rot("rz",-f),rot("ry",-t)]);
    const [a,b,c]=[0,1,2].map(q=>Number(xs.includes(q))),syndrome=String(a^b)+String(b^c);
    const key=combined?"shor-code":"bit-repetition",title=combined?"Bit and phase flips: the Shor code":"Bit-flip repetition code";
    const items=[...Array.from({length:data},(_,q)=>({g:"x",q,at:xs.includes(q)?encoded+xs.indexOf(q):null})),...(combined?Array.from({length:data},(_,q)=>({g:"z",q,at:zs.includes(q)?encoded+xs.length+zs.indexOf(q):null})):[])];
    const field=(key,label)=>({key,label,value:v[key],type:"number",min:-360,max:360,step:"any",hint:"Degrees; 180 degrees = pi radians."});
    const faultField=(key,label)=>({key,label,value:v[key],type:combined?"text":"select",...(combined?{placeholder:"None or q0+q4",hint:"Click the circuit's X/Z slots, or enter distinct wires separated by +. Use None for no error."}:{options:masks(data)})});
    const teaching={key,bitCode:!combined,combined,phase:false,bit:false,majority:false,detector:false,v,xs,zs,prep:2,encoded,selected,syndrome:combined?null:syndrome,checked:combined?null:[3,4],testWire:0,title,steps,
      faultRegion:{start:encoded,end:faultEnd,items,grouped:true},bands:steps.map(s=>({...s,label:({prepare:"INPUT",encode:"ENCODE",fault:"FAULT",check:"CHECK",decode:"DECODE",recover:"RECOVER",test:"TEST"})[s.kind]})),referenceOps:[...ops.slice(0,encoded),...ops.slice(faultEnd)]};
    return {key,title,short:combined?"Bit + phase flips (Shor code)":"Bit-flip repetition code",module:"Quantum error correction",n,ops,at:ops.length,readout:combined?[0]:[3,4],teaching,
      source:combined?"The 9-qubit Shor code: https://quantum.cloud.ibm.com/learning/en/courses/foundations-of-quantum-error-correction/correcting-quantum-errors/shor-code":"Repetition codes: https://quantum.cloud.ibm.com/learning/en/courses/foundations-of-quantum-error-correction/correcting-quantum-errors/repetition-codes",
      stages:steps.map(s=>({step:s.to,title:s.title,text:s.text})),
      question:combined?"Will correcting bit flips within blocks and phase flips across blocks restore this input?":"Which syndrome records the selected X errors, and does q0 pass the recovery test?",
      answer:combined?"One X and one Z can be corrected together, even on different data wires. Their combination on one wire is Y up to phase. Arbitrary multiple errors are not guaranteed to be corrected. Inspect P(q0=0) after inverse preparation; a special input can hide a residual logical error.":"The error record q3 q4 is "+syndrome+". With no Z and at most one X, every input is recovered, giving q0=0 after inverse preparation. Two X errors can imitate another single error. Z errors are not detected by these checks.",
      metric:full=>({label:"P(q0=0); final value tests recovery",value:full.reduce((sum,p,i)=>sum+((i&1)?0:p),0)}),
      design:{intro:combined?"Combine the two repetition codes: one protects block contents, the other protects block phases.":"Encode, check adjacent parities, recover, and test the input without reading its amplitudes.",task:"Choose an input and toggle errors on the marked circuit slots. Then run fresh ideal shots.",read:combined?"Read q0 after inverse preparation; 0 is the recovery-test success outcome.":"Read q3 q4 as the error record. The result also reports q0 separately as the recovery test.",fixed:combined?"Nine data qubits. Fixed coherent decoder; no mid-circuit measurement or hardware noise. Multiple-error patterns are stress tests, not guaranteed correctable.":"Three data qubits and two check qubits. Ideal encoding, checks and recovery; a single X is correctable but a Z is not.",fields:[field("theta","Input polar angle"),field("phi","Input relative phase"),faultField("xFault","Apply X to"),...(combined?[faultField("zFault","Apply Z to")]:[])],build:edits=>build(kind,v,edits)}};
  }
  return [build("bit"),phaseOnly(phaseTemplate),build("shor")];
})();
if(typeof module!=="undefined"&&module.exports)module.exports=QecCodes;
