/* One-qubit-versus-rest Schmidt amplitudes, without subtracting 1 - purity. */
"use strict";
const Schmidt = (() => {
  const K = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const EPSILON = 1e-12;
  const norm = v => Math.sqrt(v.reduce((s,x)=>s+x*x,0));
  function split(state, wire, epsilon=EPSILON) {
    const n=Math.log2(state.length/2);
    if(!Number.isInteger(n)||n<1||n>10||!Number.isInteger(wire)||wire<0||wire>=n)
      throw Error("Choose a qubit in a normalized 1-10 qubit statevector.");
    if(!Number.isFinite(epsilon)||epsilon<0)throw Error("The Schmidt tolerance must be finite and nonnegative.");
    if(!Array.from(state).every(Number.isFinite)||Math.abs(norm(state)-1)>1e-8)
      throw Error("Schmidt analysis needs a normalized pure statevector, not a density matrix or shot counts.");
    const rest=Array.from({length:n},(_,q)=>q).filter(q=>q!==wire),columns=1<<(n-1);
    const rows=[new Float64Array(2*columns),new Float64Array(2*columns)];
    for(let j=0;j<columns;j++){
      const index=rest.reduce((a,q,k)=>a|(((j>>k)&1)<<q),0);
      for(let bit=0;bit<2;bit++){rows[bit][2*j]=state[2*(index|(bit<<wire))];rows[bit][2*j+1]=state[2*(index|(bit<<wire))+1];}
    }
    // QR on M^T, with reorthogonalization, retains tiny second singular values.
    // The singular values of the resulting 2x2 triangular R equal those of M.
    let [u,v]=rows.map(row=>row.slice());if(norm(v)>norm(u))[u,v]=[v,u];
    const a=norm(u);u=u.map(x=>x/a);let br=0,bi=0;
    for(let pass=0;pass<2;pass++){
      let re=0,im=0;
      for(let j=0;j<u.length;j+=2){re+=u[j]*v[j]+u[j+1]*v[j+1];im+=u[j]*v[j+1]-u[j+1]*v[j];}
      br+=re;bi+=im;
      for(let j=0;j<u.length;j+=2){v[j]-=u[j]*re-u[j+1]*im;v[j+1]-=u[j]*im+u[j+1]*re;}
    }
    const d=norm(v),b2=br*br+bi*bi,trace=a*a+b2+d*d;
    const largest=Math.sqrt((trace+Math.hypot(a*a+b2-d*d,2*Math.sqrt(b2)*d))/2);
    const smallest=columns===1?0:a*d/largest,amplitudes=[largest,smallest];
    let rr=0,ri=0;for(let j=0;j<rows[0].length;j+=2){rr+=rows[0][j]*rows[1][j]+rows[0][j+1]*rows[1][j+1];ri+=rows[0][j+1]*rows[1][j]-rows[0][j]*rows[1][j+1];}
    const rho=[[norm(rows[0])**2,0],[rr,ri],[rr,-ri],[norm(rows[1])**2,0]];
    return {n,wire,rest,rows,columns,amplitudes,weights:amplitudes.map(x=>x*x),rho,
      purity:amplitudes.reduce((s,x)=>s+x**4,0),epsilon,eligible:smallest<=epsilon,rank:smallest<=epsilon?1:2};
  }
  function createScan(program) {
    K.check(program.n,program.ops);
    const owned={n:program.n,ops:program.ops.map(op=>({...op,q:[...op.q]}))};
    let at=0;const records=[],states=[K.evolve(owned.n,[])];
    const result=()=>({at,records:[...records],states:[...states],eligible:records.filter(r=>r.eligible),
      perQubit:Array.from({length:owned.n},(_,q)=>records.filter(r=>r.wire===q&&r.eligible).map(r=>r.stop))});
    function next(){
      if(at>=owned.ops.length)return result();
      const index=at,op=owned.ops[index],state=K.evolve(owned.n,[op],states[at]);
      // No later gate or decomposition is evaluated until the learner advances.
      const rows=op.q.map(wire=>({index,stop:index+1,wire,gate:op.g,...split(state,wire)}));
      states.push(state);records.push(...rows);at++;return result();
    }
    function seek(stop){
      if(!Number.isInteger(stop)||stop<0||stop>owned.ops.length)throw Error("Choose an existing scan gate, or 0 to restart.");
      if(stop<at){
        records.splice(records.findIndex(r=>r.stop>stop));states.splice(stop+1);at=stop;
      }
      while(at<stop)next();return result();
    }
    return {next,seek,result};
  }
  function scan(program){return createScan(program).seek(program.ops.length);}
  return {EPSILON,split,scan,createScan};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=Schmidt;
