/* Qiskit bit order: q0 is the least significant bit. Complex arrays are interleaved. */
"use strict";
const Ket = (() => {
  const arity = {h:1,x:1,y:1,z:1,s:1,t:1,rx:1,ry:1,rz:1,cx:2,cz:2,cp:2,swap:2,ccx:3};
  const rotated = ["rx","ry","rz","cp"];
  const MAX_QUBITS=10, MAX_OPS=2048;
  function check(n, ops) {
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUBITS) throw Error("Choose 1 to 10 qubits.");
    if (!Array.isArray(ops) || ops.length > MAX_OPS) throw Error("Use a list of at most 2048 gates.");
    for (const {g,q,a} of ops) {
      if (typeof g!=="string" || !Object.hasOwn(arity,g) || !Array.isArray(q) || q.length !== arity[g] || new Set(q).size !== q.length || !Array.from(q).every(v=>Number.isInteger(v)&&v>=0&&v<n))
        throw Error("Gate operands must be distinct qubits within this circuit.");
      if (rotated.includes(g) && !Number.isFinite(a)) throw Error("Enter a finite angle in radians.");
    }
  }
  function matrix(g,a) {
    const c=Math.cos((a||0)/2), s=Math.sin((a||0)/2), h=Math.SQRT1_2;
    switch(g){
      case "h": return [h,0,h,0,h,0,-h,0];
      case "x": case "cx": case "ccx": return [0,0,1,0,1,0,0,0];
      case "y": return [0,0,0,-1,0,1,0,0];
      case "z": case "cz": return [1,0,0,0,0,0,-1,0];
      case "s": return [1,0,0,0,0,0,0,1];
      case "t": return [1,0,0,0,0,0,h,h];
      case "rx": return [c,0,0,-s,0,-s,c,0];
      case "ry": return [c,0,-s,0,s,0,c,0];
      case "rz": return [c,-s,0,0,0,0,c,s];
      case "cp": return [1,0,0,0,0,0,Math.cos(a),Math.sin(a)];
    }
    throw Error("Unsupported gate.");
  }
  function apply(v,op) {
    const {g,q,a}=op, t=1<<q[q.length-1], controls=q.slice(0,-1).reduce((m,k)=>m|(1<<k),0);
    if (g==="swap") {
      for(let i=0;i<v.length/2;i++) if((i&controls)&&!(i&t)){
        const j=i^controls^t;
        for(let k=0;k<2;k++) [v[2*i+k],v[2*j+k]]=[v[2*j+k],v[2*i+k]];
      }
      return;
    }
    const m=matrix(g,a);
    for(let i=0;i<v.length/2;i++) if(!(i&t) && (i&controls)===controls){
      const j=i|t,r=v[2*i],s=v[2*i+1],u=v[2*j],w=v[2*j+1];
      for(let k=0;k<2;k++){
        const o=4*k,index=2*(k?j:i);
        v[index]=m[o]*r-m[o+1]*s+m[o+2]*u-m[o+3]*w;
        v[index+1]=m[o]*s+m[o+1]*r+m[o+2]*w+m[o+3]*u;
      }
    }
  }
  function states(n,ops){
    check(n,ops);let v=new Float64Array(2*(1<<n));v[0]=1;
    const result=[v];for(const op of ops){v=v.slice();apply(v,op);result.push(v)}return result;
  }
  function evolve(n,ops,initial){
    check(n,ops);
    const v=new Float64Array(2*(1<<n));
    if(initial){if(initial.length!==v.length)throw Error("Incorrect input-state dimension.");v.set(initial)}
    else v[0]=1;
    for(const op of ops)apply(v,op);
    return v;
  }
  function probabilities(v){return Array.from({length:v.length/2},(_,i)=>v[2*i]**2+v[2*i+1]**2)}
  function bloch(v,q){
    let x=0,y=0,z=0;const mask=1<<q;
    for(let i=0;i<v.length/2;i++)if(!(i&mask)){
      const j=i|mask,[r,s]=v.subarray(2*i,2*i+2),[u,w]=v.subarray(2*j,2*j+2);
      x+=2*(r*u+s*w);y+=2*(r*w-s*u);z+=r*r+s*s-u*u-w*w;
    }
    return [x,y,z];
  }
  function readout(p,n,e01,e10){
    const out=p.slice();
    for(let q=0;q<n;q++)for(let i=0;i<out.length;i++)if(!(i&(1<<q))){
      const j=i|(1<<q),a=out[i],b=out[j];
      out[i]=a*(1-e01)+b*e10;out[j]=a*e01+b*(1-e10);
    }
    return out;
  }
  function sample(p,shots){
    let sum=0;const cdf=p.map(v=>(sum+=v)),counts=p.map(()=>0);
    for(let k=0;k<shots;k++){
      const r=Math.random()*sum;let lo=0,hi=cdf.length-1;
      while(lo<hi){const mid=(lo+hi)>>>1;if(cdf[mid]>r)hi=mid;else lo=mid+1}
      counts[lo]++;
    }
    return counts;
  }
  function qasm(n,ops){
    check(n,ops);
    const lines=ops.map(({g,q,a})=>(g==="cp"?"cu1":g)+(rotated.includes(g)?"("+a+")":"")+" "+q.map(i=>"q["+i+"]").join(",")+";");
    return ['OPENQASM 2.0;','include "qelib1.inc";',"qreg q["+n+"];","creg c["+n+"];"].concat(lines,"measure q -> c;","").join("\n");
  }
  // An angle in radians, as Qiskit writes it: a number, pi, or a product or quotient of them,
  // where a factor may be a product in parentheses (0.5, -pi/2, 3*pi/4, 1/(2*pi), -0.785…).
  // Spaces may stand at the ends, after a leading sign and around * / ( ), not inside a number.
  function angleValue(raw){
    const text=String(raw).trim().replace(/^([+-])\s+/,"$1").replace(/\s*([*/()])\s*/g,"$1");
    const factor="(?:pi|(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?)",term="(?:"+factor+"|\\("+factor+"(?:[*/]"+factor+")*\\))";
    const m=new RegExp("^([+-]?)("+term+"(?:[*/]"+term+")*)$","i").exec(text);
    if(!m)throw Error("Use a numeric angle or a product or quotient of numbers and pi, such as pi/2 or 3*pi/4.");
    // Left to right, a group in parentheses first, as Qiskit reads 1/(2*pi).
    const product=t=>{
      let value=1,op="*";
      for(const token of t.match(/\([^()]*\)|[*/]|[^*/()]+/g)){
        if(token==="*"||token==="/"){op=token;continue;}
        const v=token[0]==="("?product(token.slice(1,-1)):/^pi$/i.test(token)?Math.PI:Number(token);
        value=op==="*"?value*v:value/v;
      }
      return value;
    };
    const value=(m[1]==="-"?-1:1)*product(m[2]);
    if(!Number.isFinite(value))throw Error("The angle must be a finite number.");
    return value;
  }
  // Gates Qiskit writes that this simulator expresses with its own gates, up to a global
  // phase that no measurement can see; and instructions that do not change the state.
  const aliases={
    sdg:{g:"rz",a:-Math.PI/2,note:"sdg became RZ(−π/2)"},
    tdg:{g:"rz",a:-Math.PI/4,note:"tdg became RZ(−π/4)"},
    sx:{g:"rx",a:Math.PI/2,note:"sx became RX(π/2)"},
    p:{g:"rz",angle:true,note:"p(θ) became RZ(θ)"},
    u1:{g:"rz",angle:true,note:"u1(θ) became RZ(θ)"}
  };
  const skipped=new Set(["barrier","id"]);
  const SUPPORTED=" Supported: h x y z s sdg t tdg sx rx ry rz p u1 cx cz cp cu1 swap ccx; barrier and id are skipped.";
  // Level 1 keeps every qubit in its place. Qiskit's default level 2 may delete a swap and renumber
  // the qubits after it instead, and a QASM file does not record that renumbering.
  const TRANSPILE=" In Qiskit, run qc = transpile(qc, basis_gates=['h','x','rz','sx','cx'], optimization_level=1) to rewrite the circuit with supported gates, then export it again.";
  // One register of each kind: the same circuit, copied onto fresh registers in qubit and bit order.
  const MERGE=" In Qiskit, qc = QuantumCircuit(qc.num_qubits, qc.num_clbits).compose(qc) copies the circuit onto one quantum and one classical register: export that copy.";
  function parse(text){
    const ops=[],measured=new Map(),bits=new Map(),converted=new Set(),notes=new Set();let n=0,qr,cr,cn=0,shared=false;
    // One statement per semicolon; each run of white space becomes one space, and q [ 0 ] reads as q[0].
    const raw=text.replace(/\/\/[^\n]*/g,"").split(";"),stmts=raw.map(s=>s.replace(/\s+/g," ").replace(/ ?\[ ?/g,"[").replace(/ ?\]/g,"]").trim());
    // A line without its semicolon runs into the next one. When a statement of several lines is
    // refused, the message ends by naming its first line, unless that line plainly goes on (",", "(", "->", "*").
    const semi=k=>{const l=raw[k].split("\n").map(x=>x.trim()).filter(Boolean);
      return l.length>1&&!/[,(>*/+-]$/.test(l[0])?" If “"+l[0].slice(0,60)+(l[0].length>60?"…":"")+"” is a complete line, end it with a semicolon (;): without one, the next line joins it.":""};
    if(stmts[0]!=="OPENQASM 2.0")throw Error("Expected a file that starts with OPENQASM 2.0 (in Qiskit, qasm2.dumps(qc) writes one)."+semi(0));
    // Qiskit writes a definition, before the registers, for each gate that qelib1.inc lacks.
    const def=stmts.find(s=>/^(gate|opaque) /.test(s));
    if(def)throw Error("This file defines its own gate, "+def.split(/[ (]/)[1]+", and this site does not read gate definitions. Qiskit writes one for a gate that is not in qelib1.inc, such as ccz, mcx with 3 or more controls, or a gate made with to_gate()."+TRANSPILE+SUPPORTED);
    if(stmts.pop()!=="")throw Error("Missing final semicolon.");
    const has=(kind,r,k,unit)=>kind+" "+r+" has "+k+" "+unit+(k===1?", "+r+"[0]":"s"+(k?", "+r+"[0] to "+r+"["+(k-1)+"]":""));
    const acts=(name,k,got)=>name+" acts on "+k+" qubit"+(k>1?"s":"")+"; this line gives "+got+".";
    // An operand: the qubit q[i] of this file's register, or -1 for the whole register q.
    const qubit=t=>{
      const a=/^(\w+)(?:\[(\d+)\])?$/.exec(t);
      if(!a||a[1]!==qr)throw Error((t?t+" is not a qubit of this file":"A qubit is missing")+": "+has("qreg",qr,n,"qubit")+".");
      if(a[2]!==undefined&&+a[2]>=n)throw Error(t+" does not exist: "+has("qreg",qr,n,"qubit")+".");
      return a[2]===undefined?-1:+a[2];
    };
    // Qubit i is read into classical bit j; a bit written by two qubits keeps the last one.
    const write=(i,j)=>{if(bits.has(j)&&bits.get(j)!==i)shared=true;bits.set(j,i);measured.set(i,j)};
    for(const [at,s] of stmts.entries())try{
      if(!at||!s)continue;
      let m;
      if((m=/^include (.*)$/.exec(s))){if(m[1]==='"qelib1.inc"')continue;throw Error('Only include "qelib1.inc" is supported: it is the standard gate library.');}
      if((m=/^(qreg|creg) (\w+)\[(\d+)\]$/.exec(s))){
        if(m[1]==="qreg"&&!qr){qr=m[2];n=+m[3];if(!(n>=1&&n<=MAX_QUBITS))throw Error("This site simulates 1 to 10 qubits; qreg "+qr+" has "+n+".")}
        else if(m[1]==="creg"&&!cr){cr=m[2];cn=+m[3]}
        else throw Error("Use one quantum register and one classical register: this file declares a second "+(m[1]==="qreg"?"quantum":"classical")+" register, "+m[2]+"."+
          (m[2]==="meas"?" Qiskit adds meas when measure_all() runs on a circuit that already has classical bits: use QuantumCircuit("+m[3]+") with measure_all(), or measure() into the existing bits.":"")+MERGE);
        continue;
      }
      if(/^(qreg|creg)\b/.test(s))throw Error("Declare a register with its size, such as qreg q[2] or creg c[2].");
      m=/^([A-Za-z_]\w*) ?(?:\((.*)\))? ?(.*)$/.exec(s);
      const name=m?m[1]:s.slice(0,60),alias=Object.hasOwn(aliases,name)?aliases[name]:null,g=alias?alias.g:name==="cu1"?"cp":name;
      if(!m||!(name==="measure"||skipped.has(name)||Object.hasOwn(arity,g)))
        throw Error("Unsupported instruction: "+name+"."+(name==="reset"||name==="if"?" This site applies gates and then measures at the end: it cannot reset a qubit or make a gate depend on a measured bit.":TRANSPILE)+SUPPORTED);
      if(!qr)throw Error("Declare the quantum register, such as qreg q[2], before the lines that use it.");
      const params=m[2],args=m[3];
      if(name==="measure"){
        const a=params===undefined&&/^(\w+(?:\[\d+\])?) ?-> ?(\w+)(?:\[(\d+)\])?$/.exec(args);
        if(!a)throw Error("Write a measurement as measure "+qr+"[0] -> "+(cr||"c")+"[0], or measure "+qr+" -> "+(cr||"c")+" for every qubit.");
        const i=qubit(a[1]);
        if(!cr)throw Error("Declare a classical register, such as creg c["+n+"], before measuring.");
        if(a[2]!==cr)throw Error(a[2]+" is not a classical register of this file: measure into "+cr+".");
        if((i<0)!==(a[3]===undefined))throw Error("Measure one qubit into one bit, such as measure "+qr+"[0] -> "+cr+"[0], or every qubit with measure "+qr+" -> "+cr+".");
        if(i>=0){if(+a[3]>=cn)throw Error(cr+"["+a[3]+"] does not exist: "+has("creg",cr,cn,"bit")+".");write(i,+a[3]);continue;}
        if(cn!==n)throw Error("measure "+qr+" -> "+cr+" writes one bit per qubit, so creg "+cr+" needs "+n+" bits like qreg "+qr+"; it has "+cn+".");
        for(let k=0;k<n;k++)write(k,k);continue;
      }
      if(skipped.has(name)){
        if(params!==undefined)throw Error(name+" takes no angle.");
        const q=args.split(",").map(t=>qubit(t.trim()));
        if(name==="id"&&q.length!==1)throw Error(acts("id",1,q.length));
        notes.add(name+" was skipped: it does not change the state");continue;
      }
      if(measured.size)throw Error("Only measurements at the end are supported: no gate may follow a measurement.");
      const takesAngle=alias?!!alias.angle:rotated.includes(g);
      if(takesAngle&&params===undefined)throw Error(name+" needs one angle in parentheses, such as "+name+"(pi/2).");
      if(!takesAngle&&params!==undefined)throw Error(name+" takes no angle.");
      if(takesAngle&&params.includes(","))throw Error(name+" takes one angle; this line gives "+params.split(",").length+".");
      const q=args.split(",").map(t=>qubit(t.trim()));
      if(q.includes(-1))throw Error("Write each qubit with its index, such as "+qr+"[0]: this site does not apply "+name+" to a whole register at once.");
      if(q.length!==arity[g])throw Error(acts(name,arity[g],q.length));
      if(new Set(q).size<q.length)throw Error(name+" needs different qubits; this line repeats one.");
      if(ops.length>=MAX_OPS)throw Error("Use at most 2048 gates.");
      const op={g,q};
      if(alias&&!alias.angle)op.a=alias.a;
      else if(takesAngle)try{op.a=angleValue(params)}catch(e){throw Error(name+"("+params+"): "+e.message)}
      if(alias)converted.add(alias.note);
      ops.push(op);
    }catch(e){e.message+=semi(at);throw e}
    if(!qr)throw Error("Declare a quantum register, such as qreg q[2].");
    // Only the last write to each classical bit counts toward duplicate outputs.
    const destination=new Map();
    for(const [j,i] of bits){
      if(destination.has(i))throw Error("This site reads only one bit per qubit, but "+cr+"["+destination.get(i)+"] and "+cr+"["+j+"] both hold the final result of "+qr+"["+i+"]. Keep one destination for this qubit and copy the result after readout if needed.");
      destination.set(i,j);
    }
    check(n,ops);const out={n,ops};
    // Shots always sample every wire. A file that measures only some wires opens with those
    // Keep engine indices unchanged; the UI presents wires from q0 upward.
    const wires=[...measured.keys()].sort((a,b)=>a-b);
    if(wires.some((q,k)=>k>0&&measured.get(q)<measured.get(wires[k-1])))
      notes.add("the file writes its qubits to the classical bits in another order; this site shows results in ascending qubit order, q0 first from the left");
    if(shared)notes.add("the file measures more than one qubit into the same classical bit, which keeps only the last result; this site shows every measured qubit");
    if(wires.length&&wires.length<n){
      out.readout=wires;
      notes.add("the file measures "+wires.length+" of "+n+" qubits ("+wires.map(q=>"q"+q).join(" ")+"), so the Readout selector starts on those wires (Experiment register); choose All qubits to see every wire");
    }
    // Every conversion is named once, in order of first use, with the one reason they are safe.
    const all=[...notes];
    if(converted.size)all.unshift([...converted].join(", ")+": the same gate"+(converted.size>1?"s":"")+" up to a global phase, which no measurement can see");
    if(all.length)out.notes=all;return out;
  }
  // Display only: recognize small fractions/radicals to within RESIDUE (1e-12). Inside one
  // complex number or one state, a part within RESIDUE of zero is floating-point residue of an
  // exact circuit (cos(π/2) = 6.1e-17), so it prints as 0 and keeps "=". A standalone small
  // number keeps its value. Never feed these strings back into simulation.
  const format = (() => {
    const RESIDUE=1e-12;
    const denominators=[...Array.from({length:64},(_,i)=>i+1),128,256,512,1024];
    const close=(a,b)=>Math.abs(a-b)<=RESIDUE*Math.max(1,Math.abs(a),Math.abs(b));
    const decimal=x=>(Math.abs(x)<1e-4 ? x.toExponential(4) : String(+x.toPrecision(6))).replace(/^-/,"−");
    function scalar(x) {
      if (!Number.isFinite(x)) return {text:String(x),simple:false};
      if (x===0) return {text:"0",simple:true};
      const a=Math.abs(x),sign=x<0?"−":"";
      for (const d of denominators) {
        const p=Math.round(a*d);
        if (p>0 && p<=1024 && close(a,p/d))
          return {text:sign+p+(d===1?"":"/"+d),simple:true};
      }
      for (const rad of [2,3,5,6,7,10,15]) for (const d of denominators) {
        const p=Math.round(a*d/Math.sqrt(rad));
        if (p>0 && p<=16 && close(a,p*Math.sqrt(rad)/d))
          return {text:sign+(p===1?"":p)+"√"+rad+(d===1?"":"/"+d),simple:true};
      }
      return {text:decimal(x),simple:false};
    }
    function pair(r,i) {
      const scale=Math.max(Math.abs(r),Math.abs(i));
      // Remove trig roundoff in a complex coefficient, but retain standalone tiny amplitudes.
      if (Math.abs(r)<RESIDUE*scale) r=0;
      if (Math.abs(i)<RESIDUE*scale) i=0;
      const a=scalar(r),b=scalar(Math.abs(i));
      if (!i) return a;
      const imag=b.text==="1"?"i":"i"+b.text.replace(/^1\//,"/");
      return {text:!r?(i<0?"−":"")+imag:a.text+(i<0?" − ":" + ")+imag,simple:(!r||a.simple)&&b.simple};
    }
    const show=value=>(value.simple?"":"≈ ")+value.text;
    // `omitted`: the caller left some terms out. That makes the result approximate only when
    // a left-out amplitude is larger than residue.
    function state(v,n,indices=null,omitted=false) {
      const all=Array.from({length:v.length/2},(_,j)=>j), large=j=>Math.hypot(v[2*j],v[2*j+1])>RESIDUE;
      const support=indices??all.filter(large), listed=new Set(support);
      let simple=!omitted || !all.some(j=>!listed.has(j) && large(j));
      const terms=support.map((j,k)=>{
        const r=v[2*j],i=v[2*j+1],value=pair(r,i);
        simple&&=value.simple;
        const negative=value.text.startsWith("−");
        let coefficient=negative?pair(-r,-i).text:value.text;
        if (coefficient.includes(" + ")||coefficient.includes(" − ")) coefficient="("+coefficient+")";
        if (coefficient==="1") coefficient="";
        return (negative?(k?" − ":"−"):(k?" + ":""))+coefficient+"|"+j.toString(2).padStart(n,"0")+"⟩";
      });
      return "|ψ⟩ "+(simple?"= ":"≈ ")+(terms.join("")||"0");
    }
    return {real:x=>show(scalar(x)),complex:(r,i)=>show(pair(r,i)),state};
  })();
  // Compare whole amplitudes before squaring or forming products. Never clip a simulation frame.
  const amplitudeRoundoff=(gates=0)=>8*(gates+1)*Number.EPSILON;
  function displayVector(v,gates){
    const out=v.slice(),floor=amplitudeRoundoff(gates)**2;
    for(let i=0;i<out.length;i+=2){
      if(out[i]**2+out[i+1]**2<=floor)out[i]=out[i+1]=0;
    }
    return out;
  }
  // Presentation only: calculations and QASM retain little-endian integer indices.
  const display={
    amplitudeRoundoff,vector:displayVector,
    bits:(i,n)=>i.toString(2).padStart(n,"0").split("").reverse().join(""),
    index:word=>parseInt(word.split("").reverse().join(""),2),
    state:(v,n,...rest)=>format.state(v,n,...rest).replace(/\|([01]+)⟩/g,(_,word)=>"|"+word.split("").reverse().join("")+"⟩")
  };
  return {MAX_QUBITS,MAX_OPS,arity,rotated,check,states,evolve,probabilities,bloch,readout,sample,qasm,parse,angleValue,format,display};
})();
if(typeof module!=="undefined") module.exports=Ket;
