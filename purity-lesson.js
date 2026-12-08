"use strict";
const PurityLesson=(()=>{
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const equation=tex=>{const n=el("div",null,"qm-equation");n.append(QuantumMath.tex(tex,tex,true));return n;};
  const num=x=>Number((Math.abs(x)<1e-12?0:x).toPrecision(6)).toString();
  function introduction(root,{heading=true}={}){
    if(heading)root.append(el("p","01 / Understand the state","eyebrow"),el("h2","Pure is not the same as certain"));
    const grid=el("div",null,"pl-definitions");root.append(grid);
    const card=(title,text,tex)=>{const n=el("section");n.append(el("h3",title),el("p",text),equation(tex));grid.append(n);return n;};
    card("1. Pure state","One normalized statevector describes the system. A superposition is pure too: |+⟩ gives random Z outcomes, but still has a definite relative phase.",String.raw`|\psi\rangle=\alpha|0\rangle+\beta|1\rangle,\quad|\alpha|^2+|\beta|^2=1`);
    card("2. Density matrix","A density matrix describes both pure and mixed states. For a pure state, multiply the amplitude column by its conjugate row. Diagonal entries are probabilities in this basis; off-diagonal entries carry coherence.",String.raw`\rho=|\psi\rangle\langle\psi|=\begin{pmatrix}|\alpha|^2&\alpha\beta^*\\\alpha^*\beta&|\beta|^2\end{pmatrix}`);
    card("3. Mixed state","A mixed state cannot be described by one statevector. It can result from a random preparation with no label, an ignored measurement outcome, or ignoring an entangled partner. Mix outer products with classical probabilities, not amplitudes. The same density matrix can have different ensemble decompositions.",String.raw`\rho=\sum_jp_j|\psi_j\rangle\langle\psi_j|,\quad p_j\ge0,\quad\sum_jp_j=1`);
    card("4. Purity","Square the density matrix and add its diagonal. For a valid d-dimensional state, purity lies between 1/d and 1. Exactly 1 is pure; below 1 is mixed. This is not fidelity: purity does not compare your state with a desired answer.",String.raw`\mathcal P=\operatorname{Tr}(\rho^2)=\sum_{i,j}|\rho_{ij}|^2,\quad\frac1d\le\mathcal P\le1`);
    const compare=el("section",null,"pl-counterexample");compare.append(el("h3","Same Z histogram, different density matrices"),
      el("p","Both cases below give 50% 0 and 50% 1 in Z. Apply H and measure Z (equivalent to reading X): |+⟩ gives 0 with certainty, while the mixture stays 50/50. A random histogram alone does not tell you whether the state is mixed."),
      equation(String.raw`\rho_+=\tfrac12\begin{pmatrix}1&1\\1&1\end{pmatrix},\quad\mathcal P=1\qquad\rho_{\rm mix}=\tfrac12\begin{pmatrix}1&0\\0&1\end{pmatrix},\quad\mathcal P=\tfrac12`),
      el("p","On a qubit Bloch sphere: purity = (1 + |r|²)/2. Surface: pure. Interior: mixed. Centre: I/2, maximally mixed. For a two-qubit register d = 4, so its minimum purity is 1/4, not 1/2."));root.append(compare);
  }
  function matrix(r,d,label){
    const order=Array.from({length:d},(_,i)=>parseInt(i.toString(2).padStart(Math.log2(d),"0").split("").reverse().join(""),2));
    const rows=order.map(i=>order.map(j=>Ket.format.complex(...r[i*d+j])));
    const e=el("div",null,"qm-equation");e.append(QuantumMath.math(QuantumMath.row(QuantumMath.id(label),QuantumMath.op("="),QuantumMath.matrix(rows)),label+" density matrix",true));return e;
  }
  function inspect(root,{before,after,locals,discarded,observed,basis}){
    root.replaceChildren(el("p","03 / Calculate, do not guess","eyebrow"),el("h2","The density matrices behind the spheres"),
      el("p","Joint rows and columns, left to right: |00⟩, |01⟩, |10⟩, |11⟩ with q0 first and q1 second. Local matrices use |0⟩, |1⟩. Trace out a partner to obtain a local matrix; do not read a single row of the joint matrix."));
    const cards=el("div",null,"pl-matrices");root.append(cards);
    const data=[["Prepared pair",before.matrix,4,before.purity],["Pair now",after.matrix,4,after.purity],...locals.map((r,q)=>["q"+q+" now",r,2,r.reduce((s,[re,im])=>s+re*re+im*im,0)])];
    data.forEach(([title,r,d,p])=>{const c=el("section");c.dataset.purity=p;c.append(el("h3",title),matrix(r,d,"ρ"),el("p","Purity = "+num(p)+" · "+(p>1-1e-9?"pure":Math.abs(p-1/d)<1e-9?"maximally mixed":"mixed")));cards.append(c);});
    const values=after.matrix.map(([a,b])=>a*a+b*b).filter(x=>x>1e-12);
    root.append(equation(String.raw`\operatorname{Tr}(\rho_{\rm pair}^2)=`+values.map(num).join("+")+"="+num(after.purity)),
      el("p","For a Hermitian density matrix, adding the squared magnitudes of all entries equals Tr(ρ²). Values above are rounded only for display. This is not squaring just the diagonal probabilities."));
    const answer=el("aside",null,"pl-answer");answer.dataset.discarded=discarded;answer.append(el("h3","What if q0 is measured but nobody reads the result?"),
      el("p",discarded&&!observed?"That is the experiment currently shown: both possible outcomes are averaged. No result is known or displayed. For the Bell pair, q1 remains I/2 with purity 1/2; the pair has lost its coherence, so its purity is now 1/2 too.":"For a Bell pair, keeping a Z result conditions the pair on |00⟩ or |11⟩; each qubit is then pure. Discarding the result means averaging those branches: q1 stays I/2, not an observer-known |0⟩ or |1⟩. Try the discard-result button above."),
      equation(String.raw`\rho_{\rm ignored}=\sum_bP_b\rho P_b,\qquad\rho_{\mid b}=\frac{P_b\rho P_b}{\operatorname{Tr}(P_b\rho)}`),
      el("p","For the Bell example in Z: ignored outcome → ½|00⟩⟨00| + ½|11⟩⟨11|. The two local states are unchanged, but the joint off-diagonal entries disappear. This state is classically correlated, not entangled. Ignoring a local outcome cannot send information to the other observer. In X or Y the conditional pure states belong to that measurement basis, not necessarily to Z."));root.append(answer);
    const code=el("details");code.append(el("summary","Compute purity in code"),el("pre","# NumPy; rho is any normalized Hermitian density matrix.\npurity = np.trace(rho @ rho).real\n# Equivalent for Hermitian rho:\npurity = np.sum(np.abs(rho)**2)\n# Current pair: "+num(after.purity)));root.append(code);
  }
  return {introduction,inspect};
})();
