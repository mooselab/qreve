"use strict";

const QaoaModel = (() => {
  const sim = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const source = "Modeling conventions: Glover, Kochenberger & Du, Quantum Bridge Analytics I";
  const lecture = "Circuit conventions: LOG 8490 Lecture 11, VQE-QAOA (cost and mixer), and its supplement.";

  // QUBO = constant + sum(linear[i] x_i) + sum(weight x_i x_j), each pair counted once.
  function graph(family,n,edges) {
    return {family,vertices:Array.from({length:n}, (_,i) => i),edges:edges.map(([u,v,weight]) => ({u,v,weight}))};
  }

  function cut(n, edges) {
    const linear = Array(n).fill(0);
    const pairs = edges.map(([i,j,w]) => {
      linear[i] += w;
      linear[j] += w;
      return [i,j,-2*w];
    });
    return {instance:graph("maxcut",n,edges),qubo:{constant:0, linear, pairs}};
  }

  function partition(weights) {
    const total = weights.reduce((s,w) => s+w, 0);
    const linear = weights.map(w => 4*w*(w-total)); // x_i squared = x_i
    const pairs = weights.flatMap((w,i) => weights.slice(i+1).map((v,k) => [i,i+1+k,8*w*v]));
    return {instance:{family:"partition",weights},qubo:{constant:total**2, linear, pairs}};
  }

  const instances = {
    edge: {
      title:"Optimize a one-edge cut", direction:"max", objective:"Expected cut: P(01) + P(10)",
      problem:"Put two stations, q0 and q1, on either side of a river (0 or 1). Their only link earns one point if it crosses.",
      equation:"C = [x0 != x1], where a true bracket counts as 1.",
      ...cut(2, [[0,1,1]]), section:"3.2", gamma:0.42, rate:0.45
    },
    triangle: {
      title:"Cut a triangle", direction:"max", objective:"Expected number of crossing links",
      problem:"Split three stations into two groups. There is a unit link between every pair. Can all three links cross at once?",
      equation:"C = [x0 != x1] + [x1 != x2] + [x0 != x2]. Each crossing counts once.",
      ...cut(3, [[0,1,1],[1,2,1],[0,2,1]]), section:"3.2", gamma:0.32, rate:0.2
    },
    square: {
      title:"Cut a square", direction:"max", objective:"Expected number of crossing links",
      problem:"Four stations sit on a ring with links 0-1, 1-2, 2-3 and 3-0. Split them into two groups so that as many links as possible cross. The best cut alternates the groups around the ring. One layer cannot exceed a mean cut of 3; a second layer can reach 4.",
      equation:"C = [x0 != x1] + [x1 != x2] + [x2 != x3] + [x0 != x3]. Each crossing counts once.",
      ...cut(4, [[0,1,1],[1,2,1],[2,3,1],[0,3,1]]), section:"3.2", gamma:0.3, rate:0.15
    },
    weighted: {
      title:"Cut a weighted network", direction:"max", objective:"Expected weight of crossing links",
      problem:"Assign four exchanges to two groups. The links 0-1, 1-2, 0-2 and 2-3 carry 3, 2, 1 and 2 units of traffic. Count traffic between groups, not just links.",
      equation:"C = 3[x0 != x1] + 2[x1 != x2] + [x0 != x2] + 2[x2 != x3].",
      ...cut(4, [[0,1,3],[1,2,2],[0,2,1],[2,3,2]]), section:"3.2", gamma:0.16, rate:0.08
    },
    cover: {
      title:"Cover a three-spoke star", direction:"min", objective:"Expected monitor cost plus uncovered-edge penalties",
      problem:"Place monitors (bit 1) at stations. Each link from hub q0 to q1, q2 or q3 needs a monitored endpoint. A monitor costs 1; each uncovered link costs 2, more than adding a monitor to cover it.",
      equation:"C = number of monitors + 2 * number of uncovered links. Feasible means no uncovered links.",
      instance:{...graph("vertex-cover",4,[[0,1,1],[0,2,1],[0,3,1]]),penalty:2},
      qubo:{constant:6, linear:[-5,-1,-1,-1], pairs:[[0,1,2],[0,2,2],[0,3,2]]},
      section:"4.1", gamma:-0.18, rate:0.12
    },
    partition: {
      title:"Balance three loads", direction:"min", objective:"Expected squared load difference",
      problem:"Split loads of 1, 2 and 4 units (q0, q1 and q2) between two trays. Bit 1 sends a load to the right tray; bit 0 sends it left. An odd total rules out a perfect tie.",
      equation:"C = (left load - right load)^2 = (7 - 2(x0 + 2x1 + 4x2))^2.",
      ...partition([1,2,4]), section:"3.1", gamma:-0.025, rate:0.005
    },
    packing: {
      title:"Pack compatible bookings", direction:"max", objective:"Expected booking reward minus conflict penalties",
      problem:"Accept room bookings with bit 1. Booking q0 needs both rooms for 3 points; q1 needs only room A for 2 and q2 only room B for 2. Charge 4 per conflicting pair, more than either booking earns.",
      equation:"C = 3x0 + 2x1 + 2x2 - 4 * number of accepted pairs sharing a room. Feasible means no shared room.",
      instance:{family:"set-packing",sets:[["A","B"],["A"],["B"]],weights:[3,2,2],penalty:4},
      qubo:{constant:0, linear:[3,2,2], pairs:[[0,1,-4],[0,2,-4]]},
      section:"4.2", gamma:0.15, rate:0.08
    }
  };

  function ising({constant,linear,pairs}) {
    // x_i = (1 - Z_i)/2. Keep the identity term in the model, but not in the gates.
    const fields = linear.map(a => -a/2);
    let offset = constant + linear.reduce((s,a) => s+a/2, 0);
    const couplings = pairs.map(([i,j,b]) => {
      const J = b/4;
      offset += J;
      fields[i] -= J;
      fields[j] -= J;
      return [i,j,J];
    });
    return {offset,fields,couplings};
  }

  function polynomial(constant, symbol, fields, pairs) {
    const terms = [[constant,symbol === "Z" ? "I" : ""],
      ...fields.map((a,i) => [a,symbol+i]),
      ...pairs.map(([i,j,b]) => [b,symbol+i+" "+symbol+j])];
    let text = "";
    for (const [c,label] of terms) {
      if (!c) continue;
      const magnitude = Math.abs(c);
      text += (text ? (c < 0 ? " - " : " + ") : (c < 0 ? "-" : "")) +
        (label && magnitude === 1 ? label : magnitude + (label ? " "+label : ""));
    }
    return text || "0";
  }

  function assignmentScorer({instance,qubo}) {
    const {family,penalty,weights,edges} = instance;
    if (family === "maxcut" || family === "partition") {
      return x => {
        const score = family === "maxcut"
          ? edges.reduce((s,{u,v,weight}) => s + (x[u] !== x[v] ? weight : 0), 0)
          : weights.reduce((s,w,i) => s + w*(1-2*x[i]), 0)**2;
        return {score,rank:score,feasible:true};
      };
    }

    // Costs and rewards are integers. Compare in units of the penalty's last
    // decimal place, before rounding to Number for the simulator and UI.
    const [mantissa,exponent = "0"] = String(penalty).split("e");
    const places = (mantissa.split(".")[1] || "").length - Number(exponent);
    const unit = 10n ** BigInt(places), charge = BigInt(mantissa.replace(".",""));
    const cover = family === "vertex-cover";
    const values = cover ? instance.costs ?? instance.vertices.map(() => 1) : weights;
    return x => {
      const selected = values.reduce((s,v,i) => s + v*x[i], 0);
      const violations = cover
        ? edges.filter(({u,v}) => !x[u] && !x[v]).length
        : qubo.pairs.filter(([i,j]) => x[i] && x[j]).length;
      const rank = BigInt(selected)*unit + BigInt(cover ? violations : -violations)*charge;
      return {score:Number(rank+"e-"+places),rank,feasible:violations === 0};
    };
  }

  function compileInstance(instance) {
    const {linear} = instance.qubo, n = linear.length, scoreAssignment = assignmentScorer(instance);
    const optima = [];
    let best, reference;
    const table = Array.from({length:2**n}, (_,k) => {
      const x = linear.map((_,i) => (k >> i) & 1);
      const bits = k.toString(2).padStart(n,"0");
      const {score,rank,feasible} = scoreAssignment(x);
      if (best === undefined || (instance.direction === "max" ? rank > best : rank < best)) {
        best = rank;
        reference = score;
        optima.length = 0;
      }
      if (rank === best) optima.push(bits);
      return {bits,score,feasible};
    });
    return {...instance, n, table, reference, optima,
      spin:ising(instance.qubo), plans:new Map()};
  }
  const models = new Map(Object.entries(instances).map(([id,data]) => [id,compileInstance(data)]));

  function examples() {
    return Array.from(models, ([id,{title}]) => ({id,title}));
  }

  function makePlan(model,layers) {
    const {n,spin:{fields,couplings}} = model;
    const ops = [], annotations = [], parameters = [];
    function add(g,q,layer,block,detail,parameter,factor) {
      const annotation = {layer,block,expression:"",detail};
      if (parameter !== undefined) {
        const scale = factor === 1 ? "" : factor === -1 ? "-" : factor+" * ";
        Object.assign(annotation, {parameter,factor,expression:scale+parameters[parameter]});
      }
      ops.push({g,q});
      annotations.push(annotation);
    }
    for (let i=0; i<n; i++) add("h",[i],0,"Preparation","Give both bit choices equal amplitude on q"+i+".");
    for (let layer=1; layer<=layers; layer++) {
      const suffix = layers === 1 ? "" : String(layer);
      const gamma = parameters.length, beta = gamma+1;
      parameters.push("gamma"+suffix,"beta"+suffix);
      fields.forEach((h,i) => {
        if (h) add("rz",[i],layer,"Cost","Phase the local Z"+i+" term with coefficient "+h+".",gamma,2*h);
      });
      for (const [i,j,J] of couplings) {
        add("cx",[i,j],layer,"Cost","Compute the parity of q"+i+" and q"+j+" on q"+j+".");
        add("rz",[j],layer,"Cost","Phase the Z"+i+" Z"+j+" parity with coefficient "+J+".",gamma,2*J);
        add("cx",[i,j],layer,"Cost","Undo the parity computation; keep its relative phase.");
      }
      for (let i=0; i<n; i++) add("rx",[i],layer,"Mixer","Mix assignments differing only in bit "+i+".",beta,2);
    }
    return {ops,annotations,parameters};
  }

  // Six layers on the largest allowed graph (6 vertices, 15 edges) is 348 gates on 64 amplitudes.
  const maxLayers = 6;
  let lastGraph;
  function customCut({n,edges}) {
    if(!Number.isInteger(n)||n<2||n>6||!Array.isArray(edges)||!edges.length||edges.length>15)
      throw Error("Use 2 to 6 vertices and 1 to 15 weighted edges.");
    const seen=new Set();
    for(const edge of edges){
      if(!Array.isArray(edge)||edge.length!==3)throw Error("An edge needs two vertices and a weight.");
      const [i,j,w]=edge,id=[Math.min(i,j),Math.max(i,j)].join("-");
      if(![i,j].every(v=>Number.isInteger(v)&&v>=0&&v<n)||i===j||seen.has(id)||
         !Number.isInteger(w)||w<1||w>20)throw Error("Use distinct endpoints in the register, no repeated edge, and integer weights 1 to 20.");
      seen.add(id);
    }
    const key=JSON.stringify([n,edges]);
    if(lastGraph?.key!==key)lastGraph={key,model:compileInstance({...instances.weighted,...cut(n,edges),title:"Your weighted MaxCut graph",
      problem:"Split your "+n+" vertices into two groups to maximize the total weight of the crossing links.",
      equation:"C = "+edges.map(([i,j,w])=>w+"[x"+i+" != x"+j+"]").join(" + ")})};
    return lastGraph.model;
  }
  let lastProblem;
  function customProblem(problem) {
    if(!problem||typeof problem!=="object")throw Error("Define a problem instance first.");
    const key=JSON.stringify(problem);
    if(lastProblem?.key===key)return lastProblem.model;
    const {family}=problem;
    if(family==="maxcut")return customCut(problem);
    const numbers=(values,label,min=1,max=20)=>{
      if(!Array.isArray(values)||values.length<2||values.length>6||values.some(v=>!Number.isInteger(v)||v<min||v>max))
        throw Error(label+": use 2 to 6 integer values from "+min+" to "+max+".");
      return [...values];
    };
    const penalty=()=>{
      if(!Number.isFinite(problem.penalty)||problem.penalty<=0||problem.penalty>1000)throw Error("Penalty must be positive and at most 1000.");
      return problem.penalty;
    };
    let data;
    if(family==="vertex-cover"){
      customCut(problem);
      const {n,edges}=problem,costs=numbers(problem.costs||Array(n).fill(1),"Monitor costs"),p=penalty();
      if(costs.length!==n)throw Error("Provide one monitor cost per node.");
      const linear=[...costs];edges.forEach(([u,v])=>{linear[u]-=p;linear[v]-=p;});
      data={...instances.cover,title:"Your vertex-cover problem",instance:{...graph(family,n,edges),costs,penalty:p},
        qubo:{constant:p*edges.length,linear,pairs:edges.map(([u,v])=>[u,v,p])},
        problem:"Choose monitors on "+n+" nodes. Each edge must have a selected endpoint. Node costs and the penalty are your inputs; the optimizer chooses the bits.",
        equation:"C = "+costs.map((c,i)=>c+"x"+i).join(" + ")+" + "+p+" * uncovered edges.",
        warning:p>Math.max(...costs)?"The penalty exceeds every node cost: a penalized optimum covers every edge.":"The penalty does not exceed every node cost. An optimum of the penalized objective may leave edges uncovered; check feasibility."};
    }else if(family==="partition"){
      const weights=numbers(problem.weights,"Load weights"),total=weights.reduce((a,b)=>a+b,0);
      data={...instances.partition,...partition(weights),title:"Your number-partition problem",
        problem:"Place "+weights.length+" loads in two groups. Bit 0 means left; bit 1 means right. Minimize their squared total-weight difference.",
        equation:"C = ("+total+" - 2("+weights.map((w,i)=>w+"x"+i).join(" + ")+"))^2."};
    }else if(family==="set-packing"){
      const weights=numbers(problem.weights,"Booking rewards"),sets=problem.sets,p=penalty();
      if(!Array.isArray(sets)||sets.length!==weights.length||sets.some(s=>!Array.isArray(s)||!s.length||s.length>8||new Set(s).size!==s.length||s.some(r=>typeof r!=="string"||!/^[A-Za-z0-9_-]{1,12}$/.test(r))))
        throw Error("Provide one nonempty resource set per booking. Use short resource names, no duplicates, and at most 8 resources per booking.");
      const conflicts=sets.flatMap((s,i)=>sets.slice(i+1).flatMap((t,k)=>s.some(r=>t.includes(r))?[[i,i+1+k]]:[]));
      data={...instances.packing,title:"Your set-packing problem",instance:{family,sets:sets.map(s=>[...s]),weights,penalty:p},
        qubo:{constant:0,linear:weights,pairs:conflicts.map(([i,j])=>[i,j,-p])},
        problem:"Accept bookings for rewards without sharing resources. Bit 1 accepts a booking. A penalty is charged once per accepted conflicting pair, not per shared resource.",
        equation:"C = "+weights.map((w,i)=>w+"x"+i).join(" + ")+" - "+p+" * accepted conflicting pairs.",
        warning:p>Math.max(...weights)?"The penalty exceeds every booking reward: a penalized optimum has no resource conflicts.":"The penalty does not exceed every booking reward. The penalized optimum may include conflicts; check feasibility."};
    }else throw Error("Unknown optimization problem family.");
    const model=compileInstance(data);
    // Keep a single custom model; changing a draft must not accumulate cached circuits.
    lastProblem={key,model};return model;
  }
  function resolve({example="edge",layers=1,graph,problem}={}) {
    const model = problem?customProblem(problem):graph?customCut(graph):models.get(example);
    if (!model) throw new RangeError("Unknown QAOA example.");
    if (!Number.isInteger(layers) || layers < 1 || layers > maxLayers) throw new RangeError("Use 1 to "+maxLayers+" QAOA layers.");
    if (!model.plans.has(layers)) model.plans.set(layers,makePlan(model,layers));
    return {model,plan:model.plans.get(layers),layers};
  }

  function spec(config) {
    const {model,plan,layers} = resolve(config);
    const {title,direction,objective,problem,equation,reference,optima,n,rate,spin,qubo} = model;
    const bitOrder = Array.from({length:n}, (_,i) => n-1-i);
    const order = Array.from({length:n},(_,i) => "q"+i).join(" ");
    const count = (layers === 1 ? "1 layer" : layers+" layers")+" = "+2*layers+" angles";
    const best = direction === "max" ? "maximum" : "minimum";
    return {key:"qaoa",title,objective,direction,problem,equation,reference,optima:[...optima],
      instance:{...JSON.parse(JSON.stringify(model.instance)),n,bitOrder},
      referenceLabel:"Exact "+(direction === "max" ? "maximum" : "minimum")+" over all "+2**n+" assignments",
      parameters:[...plan.parameters],initial:Array.from({length:layers}, () => [model.gamma,0.18]).flat(),
      rate,iterations:32,parameterSummary:"2 angles per layer × "+count,
      chain:{problem,
        objective:"The mean of C over all "+2**n+" bit strings, weighted by their exact probabilities; the exact "+best+" is "+reference+".",
        circuit:"H on each of the "+n+" wires, then "+(layers === 1 ? "one cost–mixer layer built from C, with its own gamma and beta" : layers+" cost–mixer layers built from C, each with its own gamma and beta")+": 2 angles per layer × "+count+" to train."},
      limit:(model.warning?model.warning+" ":"")+"More layers can reach a better mean score, but they do not guarantee one after a fixed number of updates, and the optimizer can stop at a poor local optimum. One layer cannot reach the exact "+best+" on every problem instance.",
      ising:"H_C = "+polynomial(spin.offset,"Z",spin.fields,spin.couplings),
      description:"Displayed bit strings read "+order+" from left to right; x0 is the leftmost bit. "+
        (model.instance.penalty ? "Infeasible outcomes keep their penalized score." : "Every assignment is feasible."),
      procedure:["Start in an equal superposition with H on each qubit.",
        "Write the score as C(x) = "+polynomial(qubo.constant,"x",qubo.linear,qubo.pairs)+
          ". Each pair appears once (an upper-triangular Q); a symmetric Q matrix would put half of a pair's coefficient on each off-diagonal entry. Substitute x_i = (I - Z_i)/2, so spin +1 is bit 0. The identity offset affects the score but gives only a global phase.",
        "For each layer, apply exp(-i gamma H_C), the problem Hamiltonian (also written H_P): use RZ(2 h gamma) for a field and CX, RZ(2 J gamma), CX for a pair. Then apply the mixer exp(-i beta H_B) with H_B = sum of X: RX(2 beta) on every qubit.",
        (direction === "max" ? "Maximize" : "Minimize")+" the probability-weighted mean score; compare with exhaustive search, not the most likely outcome alone."],
      source:source+", section "+model.section+". "+lecture};
  }

  function bind(params,plan,copyWires) {
    if (!Array.isArray(params) || params.length !== plan.parameters.length ||
        !Array.from(params).every(v => Number.isFinite(v) && Math.abs(v) <= 1e6))
      throw new RangeError("Provide one finite angle per parameter, each within +/-1,000,000.");
    return plan.ops.map((op,k) => {
      const {parameter,factor} = plan.annotations[k];
      if (!copyWires && parameter === undefined) return op;
      const result = {g:op.g,q:copyWires ? [...op.q] : op.q};
      if (parameter !== undefined) result.a = factor*params[parameter];
      return result;
    });
  }

  function circuit(params,config) {
    const {model,plan} = resolve(config);
    return {n:model.n,ops:bind(params,plan,true),annotations:plan.annotations.map(a => ({...a}))};
  }

  function evaluate(params,config) {
    const {model,plan} = resolve(config);
    const bins = sim.probabilities(sim.evolve(model.n,bind(params,plan,false)));
    const distribution = model.table.map((row,k) => ({...row,probability:bins[k]}));
    return {value:distribution.reduce((s,r) => s+r.probability*r.score, 0),distribution};
  }

  return {examples,spec,circuit,evaluate,maxLayers};
})();
if (typeof module !== "undefined" && module.exports) module.exports = QaoaModel;
