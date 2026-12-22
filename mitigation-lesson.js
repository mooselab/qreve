"use strict";
const MitigationLesson=(()=>{
  const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const fmt=n=>Number((Math.abs(n)<1e-12?0:n).toPrecision(6)).toString();
  const equation=tex=>{const e=el("div",null,"qm-equation");e.append(QuantumMath.tex(tex,tex,true));return e;};
  function table(headers,rows){
    const box=el("div",null,"ml-table"),t=el("table"),head=el("thead"),h=el("tr"),body=el("tbody");
    headers.forEach(x=>h.append(el("th",x)));head.append(h);rows.forEach(row=>{const tr=el("tr");row.forEach(x=>tr.append(el("td",x)));body.append(tr);});t.append(head,body);box.append(t);return box;
  }
  function zne(root,{scales,degree},report){
    const {weights}=NoiseEngine.validateScales(scales,degree);
    root.append(el("h3","ZNE: weights come from the scale factors"),
      el("p","At each scale s, run fresh shots and estimate the probability of each output x. Approximate its dependence on noise by a polynomial of the chosen degree. We want its value at s = 0, not an average of the scales."),
      equation(String.raw`p_s(x)\approx a_0(x)+a_1(x)s+\cdots+a_d(x)s^d,\qquad\widehat p_0(x)=\sum_i w_i\widehat p_{s_i}(x)`),
      el("p","The weights must keep the constant term and cancel the fitted noise terms. They can be negative; they are not probabilities."),
      equation(String.raw`\sum_i w_i=1,\qquad\sum_i w_i s_i^k=0\quad(k=1,\ldots,d)`));
    if(scales.length===degree+1)root.append(el("p","Here there are exactly d + 1 scales. Polynomial interpolation gives each weight directly:"),
      equation(String.raw`w_i=\prod_{j\ne i}\frac{-s_j}{s_i-s_j}`));
    else root.append(el("p","Here there are more scales than coefficients. This page uses an unweighted least-squares polynomial fit. A row of A is [1, s, …, sᵈ]; e₀ selects its intercept. The implementation solves this using QR, avoiding an explicit matrix inverse."),
      equation(String.raw`\mathbf w=A(A^{\mathsf T}A)^{-1}\mathbf e_0`));
    const largest=Math.max(...scales);
    const checks=scales.map((s,i)=>[weights[i],...Array.from({length:degree},(_,k)=>weights[i]*(s/largest)**(k+1))]);
    const sums=checks[0].map((_,j)=>checks.reduce((total,row)=>total+row[j],0));
    root.append(el("p","To check cancellation without squaring huge scales, use uᵢ = sᵢ / max(s). Dividing each moment by the same positive scale factor preserves its zero target."),
      table(["Scale sᵢ","Weight wᵢ",...Array.from({length:degree},(_,k)=>"wᵢ uᵢ^"+(k+1))],
        [...checks.map((row,i)=>[String(scales[i]),...row.map(fmt)]),["Sum",...sums.map(fmt)]]),
      el("p","Worked checks: linear interpolation at scales 1 and 3 gives (3/2, −1/2). Linear least squares at 1, 2, 3 gives (4/3, 1/3, −2/3); quadratic interpolation at those same scales gives (3, −3, 1). Changing the fit changes the weights."));
    if(report?.zne?.supported){
      const i=report.idealProbabilities.indexOf(Math.max(...report.idealProbabilities)),z=report.zne;
      const word=i.toString(2).padStart(report.n,"0").split("").reverse().join("");
      root.append(el("h4","Substitute your run: outcome "+word),
        table(["Scale","Count / shots","Frequency","Weight × frequency"],z.points.map((p,k)=>[p.scale,p.counts[i]+" / "+p.shots,fmt(p.frequencies[i]),fmt(z.weights[k]*p.frequencies[i])])),
        el("p","Add the last column: raw ZNE = "+fmt(z.quasi[i])+". The displayed probability after whole-distribution projection is "+fmt(z.probabilities[i])+". Projection is a separate step; it can add bias."));
    }
    root.append(el("p","These weights cancel the fitted terms only. Higher-order noise remains, and signed weights amplify sampling fluctuations. More scales or a higher degree do not guarantee a better result.","ml-caution"));
  }
  function pec(root,{program,noise},report){
    const w=NoiseEngine.pecWeights(program,noise);
    root.append(el("h3","PEC: weights come from the noise channel, not the scales"),
      el("p","Write the inverse of one known noise event as a signed sum of allowed corrections. For this browser model the corrections themselves are ideal. An inverse need not be a physical channel, so a negative coefficient is allowed in classical postprocessing, never as a negative sampling probability."),
      equation(String.raw`\mathcal E^{-1}=\sum_j\eta_j\mathcal C_j,\qquad\gamma=\sum_j|\eta_j|,\qquad P(j)=\frac{|\eta_j|}{\gamma}`));
    if(!w.coefficients.length){root.append(el("p","PEC is unavailable: "+w.reason,"ml-caution"));return;}
    if(!w.events){
      const zeroWait=(noise.kind==="t1"||noise.kind==="t2")&&noise.time===0;
      root.append(el("p",(zeroWait?"Zero waiting time makes this channel the identity.":"This circuit has no noisy gate operands.")+
        " Nothing needs to be inverted: the only path is identity with coefficient 1, probability 1 and Γ = 1."));return;
    }
    if(noise.kind==="depolar")root.append(el("p","Depolarization contracts each Bloch coordinate by L = 1 − p. Its inverse must expand it by 1/L. Requiring the coefficients to preserve trace and give that expansion yields:"),
      equation(String.raw`\eta_I+3\eta_P=1,\quad\eta_I-\eta_P=1/L\quad\Longrightarrow\quad\eta_I=\frac{1+3/L}{4},\quad\eta_X=\eta_Y=\eta_Z=\frac{1-1/L}{4}`));
    else root.append(el("p",noise.kind==="readout"?"The detector flips a classical bit with probability f = p, so L = 1 − 2f. Invert the 2 × 2 confusion matrix; here C is a classical label flip, not a quantum gate.":"For phase damping use f = p/2; for random phase flips use f = p. One noise event is (1 − f)I + fZ as a channel, with L = 1 − 2f. Requiring the composed identity coefficient to be 1 and the composed Z coefficient to be 0 gives:"),
      equation(String.raw`\eta_I=\frac{1-f}{1-2f}=\frac{1+1/L}{2},\qquad\eta_C=\frac{-f}{1-2f}=\frac{1-1/L}{2}`));
    root.append(table(["Correction","Signed coefficient η","Draw probability |η| / γ","Recorded sign"],w.coefficients.map(c=>[c.operation,fmt(c.eta),fmt(c.probability),c.sign>0?"+1":"−1"])),
      el("p","For this circuit there are m = "+w.events+" noise events ("+(noise.kind==="readout"?"one per measured wire":"one per operand after each gate, so CX contributes two")+"). The per-event coefficient norm γ = "+fmt(w.localGamma)+". This is not the sum over the circuit's gates."),
      equation(String.raw`\Gamma=\gamma^m=`+fmt(w.gamma)+String.raw`,\qquad\widehat p_{\rm PEC}(x)=\frac{\Gamma}{N}\sum_{r=1}^N \sigma_r\,\mathbf1[x_r=x]`),
      el("ol",null,"ml-procedure"));
    const list=root.lastChild;
    ["Prepare the circuit afresh. After each noisy operation, independently draw its correction using the probabilities in the table.","Multiply the signs along that correction path to get σ = +1 or −1. Measure once and record the full bitstring.","For each outcome x, count positive and negative paths. Multiply their difference by Γ / N. Do not renormalize away Γ."].forEach(t=>list.append(el("li",t)));
    if(report?.pec?.supported){const r=report.pec,i=report.idealProbabilities.indexOf(Math.max(...report.idealProbabilities));
      root.append(el("h4","Substitute your run: outcome "+i.toString(2).padStart(report.n,"0").split("").reverse().join("")),equation(fmt(r.gamma)+String.raw`\,\frac{`+r.positiveCounts[i]+"-"+r.negativeCounts[i]+"}{"+r.shots+"}="+fmt(r.quasi[i])),
        el("p","This signed estimate is not a frequency. The chart separately projects the full vector onto valid probabilities; the raw estimate and actual signed counts remain available."));}
    if(w.reason)root.append(el("p",w.reason,"ml-caution"));
    root.append(el("p","The variance cost typically scales like Γ²: here Γ² = "+fmt(w.gamma**2)+". PEC is unbiased under this exact known model before projection, but it may be much noisier at a fixed shot budget. A wrong noise calibration also introduces bias.","ml-caution"));
  }
  function render(root,key,settings,report){
    root.replaceChildren();root.className="ml-lesson";
    try{
      if(key==="pec"){
        pec(root,settings,report);
        const d=el("details");d.append(el("summary","ZNE baseline only: why scale and fit controls also appear here"));
        const content=el("div");d.append(content);root.append(d);
        content.append(el("p","The PEC run is compared with a separate ZNE run. These scale and fit settings affect only that baseline, not any PEC coefficient. No PEC run is extrapolated."));zne(content,settings,report);
      }else zne(root,settings,report);
    }catch(e){root.append(el("p",e.message,"ml-caution"));}
  }
  return {render};
})();
