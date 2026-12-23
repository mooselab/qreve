"use strict";
const DistributionView=(()=>{
  const names={ideal:"Ideal shots",raw:"Noisy shots",zne:"ZNE",pec:"PEC"};
  const colors={ideal:"#739bd2",raw:"#c34a61",zne:"#164d92",pec:"#6d263a"};
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const number=v=>Number.isFinite(v)?Number(v.toPrecision(6)).toString():"—";
  const short=v=>Number.isFinite(v)?Number(v.toPrecision(4)).toString():"—";
  // In sentences a negative number takes a true minus sign, as in "3, −3, 1". Tables keep "-" so values paste as numbers.
  const signed=v=>short(v).replace(/^-/,"−");
  const score=v=>v>0&&v<.00005?short(v):v.toFixed(4);
  const percent=v=>(v>0&&v<5e-6?(100*v).toExponential(5):(100*v).toFixed(3))+"%";
  const plural=(count,word)=>count+" "+word+(count===1?"":"s");
  function table(headers,rows,caption,cls=""){
    const box=el("div",null,"dv-table "+cls),t=el("table"),head=el("thead"),tr=el("tr"),body=el("tbody");box.tabIndex=0;
    headers.forEach(x=>{const th=el("th",x);th.scope="col";tr.append(th);});head.append(tr);
    rows.forEach(row=>{const r=el("tr");row.forEach((x,i)=>{const c=el(i?"td":"th",x);if(!i)c.scope="row";r.append(c);});body.append(r);});
    t.append(el("caption",caption),head,body);box.append(t);return box;
  }
  function callout(title,text,red=false){const n=el("aside",null,"dv-callout"+(red?" dv-caution":""));n.append(el("h3",title),el("p",text));return n;}
  function chart(r,methods){
    const figure=el("figure",null,"dv-figure"),legend=el("div",null,"dv-legend"),scroll=el("div",null,"dv-chart");
    figure.append(el("figcaption","Full-register measurement distribution"));scroll.tabIndex=0;
    const ref=el("span","Exact ideal reference","dv-reference");legend.append(ref);
    for(const key of methods){const item=el("span",names[key]+(key==="zne"||key==="pec"?" (projected estimate)":" (frequency)"));item.style.setProperty("--series",colors[key]);legend.append(item);}
    const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
    const s=(tag,attrs,text)=>{const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs||{}))x.setAttribute(k,v);if(text!=null)x.textContent=text;return x;};
    const count=r.idealProbabilities.length,group=Math.max(68,methods.length*15+20),width=Math.max(800,count*group+80),left=62,right=20,top=25,bottom=270;
    const span=(width-left-right)/count,bar=Math.min(20,(span-18)/methods.length),highest=Math.max(.05,...r.idealProbabilities,...methods.flatMap(k=>Array.from(r[k].probabilities)));
    const ymax=Math.min(1,Math.ceil(highest*10)/10),y=p=>bottom-(bottom-top)*p/ymax;
    svg.setAttribute("viewBox","0 0 "+width+" 340");svg.setAttribute("role","img");svg.setAttribute("aria-label","Full-register "+r.basis+"-basis probabilities and measured frequencies; exact values in the outcome table below.");
    svg.style.minWidth=width+"px";svg.style.maxWidth=Math.max(960,width)+"px";
    for(let j=0;j<=4;j++){const value=ymax*j/4;svg.append(s("line",{x1:left,x2:width-right,y1:y(value),y2:y(value),class:"dv-grid"}),s("text",{x:left-10,y:y(value)+4,"text-anchor":"end"},Number((100*value).toFixed(2))+"%"));}
    for(let i=0;i<count;i++){
      const center=left+(i+.5)*span,bits=Ket.display.bits(i,r.n);
      for(let j=0;j<methods.length;j++){
        const key=methods[j],v=r[key].probabilities[i],x=center-methods.length*bar/2+j*bar;
        const rect=s("rect",{x,y:y(v),width:bar-2,height:bottom-y(v),fill:colors[key],"data-method":key,"data-state":bits,"data-probability":v,rx:1});
        const description=key==="ideal"||key==="raw"
          ? names[key]+" frequency: "+percent(v)+"\nCount: "+r[key].counts[i]+" of "+plural(r[key].shots,"shot")
          : names[key]+" projected probability estimate: "+percent(v)+" (not a count)";
        rect.append(s("title",{},"Outcome: "+bits+"\n"+description));svg.append(rect);
      }
      svg.append(s("line",{x1:center-methods.length*bar/2-4,x2:center+methods.length*bar/2+4,y1:y(r.idealProbabilities[i]),y2:y(r.idealProbabilities[i]),class:"dv-ideal-line"}));
      const label=s("text",{x:center,y:290,"text-anchor":"end",transform:"rotate(-35 "+center+" 290)"},bits);svg.append(label);
    }
    svg.append(s("text",{x:width/2,y:333,"text-anchor":"middle"},"Recorded bitstring · left to right: "+Array.from({length:r.n},(_,q)=>"q"+q).join(", ")));
    scroll.append(svg);figure.append(legend,Foundation.watchMath(scroll));return figure;
  }
  function render(root,r,{includePec=false,renderZneExample=null}={}){
    const page=el("section",null,"distribution-view"),methods=["ideal","raw","zne","pec"].filter(k=>r[k]?.supported!==false&&r[k]?.probabilities);
    const bits=i=>Ket.display.bits(i,r.n),basis=r.basis==="Z"?"0 means |0⟩; 1 means |1⟩.":r.basis==="X"?"0 means |+⟩; 1 means |−⟩.":"0 means |+i⟩; 1 means |−i⟩.";
    const mitigated=methods.filter(k=>k==="zne"||k==="pec");
    page.append(el("p","RESULTS / "+r.n+(r.n===1?" QUBIT / ":" QUBITS / ")+r.basis+" BASIS","eyebrow"),el("h2","Where did the shots land?"),
      el("p","One shot gives one complete bitstring. Repeating the preparation and circuit "+plural(r.shots,"time")+" gives the counts below. "+basis+" The selected basis applies to every wire."));
    if(mitigated.length)page.append(el("p","Ideal and noisy bars are measured frequencies. ZNE and PEC bars are postprocessed probability estimates, not extra counts. Signed raw estimates are projected to nonnegative probabilities that sum to one; see the calculation details below.","dv-caption-caution"));
    page.append(chart(r,methods));
    const index=r.idealProbabilities.indexOf(Math.max(...r.idealProbabilities)),count=r.raw.counts[index];
    page.append(el("h3","1 / Read one outcome, then the whole distribution"),
      callout("Example from your run: "+bits(index),"The ideal circuit predicts "+percent(r.idealProbabilities[index])+" for this outcome. Your noisy run recorded it "+plural(count,"time")+" out of "+r.shots+". Its frequency is "+count+" ÷ "+r.shots+" = "+percent(r.raw.frequencies[index])+". A probability is the model's prediction; a frequency is what this finite set of shots actually produced."),
      table(["Bitstring","Exact ideal probability","Ideal count","Ideal frequency","Noisy count","Noisy frequency"],r.idealProbabilities.map((p,i)=>[bits(i),percent(p),r.ideal.counts[i],percent(r.ideal.frequencies[i]),r.raw.counts[i],percent(r.raw.frequencies[i])]),"Observed counts & frequencies · all outcomes","dv-counts"),
      el("h3","2 / How far is each result from ideal?"),el("p","Total variation distance (TVD) turns the differences between the bars into one number. Lower is closer: 0 means identical distributions; 1 means no overlap. Hellinger fidelity compares the same distributions on a similarity scale: 1 means identical, 0 means no overlap. It is not quantum state fidelity: measurement probabilities do not reveal every relative phase."));
    const scores=el("div",null,"dv-scores");
    for(const key of methods){const item=r[key],card=el("section",null,"dv-score");card.dataset.method=key;card.style.setProperty("--series",colors[key]);
      card.append(el("h3",names[key]),el("strong",score(item.tvd)),el("span","TVD from exact ideal"),el("span","Hellinger fidelity "+score(item.hellinger),"dv-hellinger"),el("small",plural(item.shots,"shot")+(key==="zne"||key==="pec"?" · projected estimate":" · empirical frequency")));scores.append(card);}
    page.append(scores,el("p","Every card compares with the exact ideal reference, not with the sampled ideal bars. Even ideal shots can have nonzero TVD, and a Hellinger fidelity below 1, because of sampling variation. Matching one measurement distribution does not prove the quantum states are equal."));
    const tvdDetails=el("details",null,"dv-detail");tvdDetails.append(el("summary","How TVD and Hellinger fidelity are calculated"),el("p","For each bitstring, subtract the ideal probability, take the absolute value, add the differences, then divide by two: TVD(p, ideal) = ½ Σₓ |p(x) − ideal(x)|. Example: [60%, 40%] compared with [50%, 50%] gives (0.1 + 0.1) / 2 = 0.1."),
      el("p","Hellinger fidelity multiplies instead of subtracting: for each bitstring take the square root of p(x) × ideal(x), add them, and square the sum: F(p, ideal) = (Σₓ √(p(x) ideal(x)))². The same example gives (√0.30 + √0.20)² ≈ 0.990."),
      table(["Method","Distribution used for TVD","TVD vs exact ideal","Actual shots","Hellinger fidelity"],methods.map(k=>[names[k],k==="ideal"||k==="raw"?"Counts / shots":"L2-projected estimate",number(r[k].tvd),r[k].shots,number(r[k].hellinger)]),"Equal-budget comparison","dv-tvd"));page.append(tvdDetails);
    page.append(el("p",plural(r.shots,"shot")+" per available method; "+r.totalShots+" physical sampling shots in total."+(r.zne?.supported?" ZNE divides its budget between the requested scales.":"")+" Exact reference calculations do not consume shots.","dv-budget"));
    const deeper=el("details",null,"dv-detail dv-calculation");deeper.append(el("summary",mitigated.length?"3 / How the mitigation numbers were made":"3 / Inspect the exact model and sampling details"));
    if(r.zne?.supported){
      const z=r.zne;
      (includePec?deeper:page).append(callout("How much does the fit amplify shot noise?","Shot noise is the random scatter from using a finite number of shots. ZNE adds the frequencies measured at each scale with the fit weights "+z.weights.map(signed).join(", ")+". Their sizes add up to Σ|w| = "+short(z.weightNorm)+": if every frequency were off by 0.01, a raw ZNE value could be off by up to "+short(0.01*z.weightNorm)+". Each scale also gets only part of the shots. Standard error, the typical scatter between repeated runs (from the exact model): up to "+short(Math.max(...z.se))+" for a raw ZNE value, and up to "+short(Math.max(...r.raw.se))+" for a noisy-shot frequency."));
    }
    if(mitigated.length){
      const verdicts=mitigated.map(k=>{
        const delta=r[k].tvd-r.raw.tvd;
        if(Math.abs(delta)<=1e-12)return names[k]+" and Noisy shots: the two TVDs agree within numerical precision.";
        return names[k]+" has a "+(delta<0?"smaller":"larger")+" TVD than Noisy shots.";
      });
      const comparison=callout("Did mitigation help this run?",verdicts.join(" "));
      comparison.append(el("p","This is one finite-shot run. Sampling variation can change the result on another run with the same settings. More shots reduce this variation, not a method's systematic error (bias). Larger noise can make the correction less stable."));
      page.append(comparison);
    }
    page.append(deeper);
    if(mitigated.length){
      deeper.append(callout("A mitigated estimate is not a new batch of counts","ZNE combines measured frequencies with signed fit weights. PEC combines signed correction-path counts. Either can produce negative entries; finite-shot PEC may not even sum to one. The chart and TVD use the nearest normalized, nonnegative distribution in L2 distance. This projection changes the estimator and can introduce bias. Raw estimates and their diagnostics remain visible below. No counts are invented for mitigation.",true));
      deeper.append(table(["Method","Raw sum","Negative mass","Raw ½L1 residual (not TVD)","L2 projection distance"],mitigated.map(k=>[names[k],number(r[k].rawMass),number(r[k].negativeMass),number(r[k].rawHalfL1),number(r[k].projectionDistance)]),"Before and after probability projection","dv-diagnostics"));
    }
    const inspector=el("section",null,"dv-inspector"),label=el("label","Inspect one method "),select=el("select"),detail=el("div");select.dataset.distributionMethod="";
    methods.forEach(k=>select.add(new Option(names[k],k)));select.value=methods.at(-1);label.append(select);
    inspector.append(el("h3","Counts, frequencies & estimates"),label,detail);deeper.append(inspector);
    function selected(){
      const key=select.value,m=r[key];detail.replaceChildren();detail.dataset.method=key;
      if(key==="ideal"||key==="raw"){
        detail.append(el("p","Count is an integer number of recorded outcomes. Frequency = count / "+m.shots+". Exact model probability is a calculation, not a measurement."),
          table(["Bitstring","Exact ideal probability","Exact model probability","Count","Frequency (count / N)"],r.idealProbabilities.map((p,i)=>[bits(i),percent(p),percent(m.exact[i]),m.counts[i],percent(m.frequencies[i])]),names[key]+" · all outcomes","dv-outcomes"));
      }else if(key==="zne"){
        detail.append(el("p","For each bitstring x: raw ZNE(x) = Σₛ weight(s) × frequencyₛ(x). There is no physical ZNE count. For the integer counts at each measured scale, open “Where the ZNE estimate came from” below. Standard error = √(Σₛ weight(s)² × pₛ(x)(1 − pₛ(x)) / Nₛ), with pₛ(x) the exact model probability and Nₛ the shots at scale s."),
          table(["Bitstring","Exact ideal probability","Raw ZNE value","Standard error","Projected probability"],r.idealProbabilities.map((p,i)=>[bits(i),percent(p),number(m.quasi[i]),number(m.se[i]),percent(m.probabilities[i])]),"ZNE · all outcomes","dv-outcomes"));
      }else{
        detail.append(el("p","For each bitstring x: raw PEC(x) = Γ × (positive-path count − negative-path count) / N. Physical path frequency counts both signs. It is not the mitigated probability."),
          table(["Bitstring","Exact ideal probability","Positive paths","Negative paths","Physical path frequency","Raw PEC value","Projected probability"],r.idealProbabilities.map((p,i)=>[bits(i),percent(p),m.positiveCounts[i],m.negativeCounts[i],percent((m.positiveCounts[i]+m.negativeCounts[i])/m.shots),number(m.quasi[i]),percent(m.probabilities[i])]),"PEC · all outcomes","dv-outcomes"));
      }
    }
    select.onchange=selected;selected();
    if(r.zne?.supported){
      const detail=el("details",null,"dv-detail"),chosen=el("select"),host=el("div"),label=el("label","Inspect measured scale ");chosen.dataset.distributionScale="";
      detail.append(el("summary","Where the ZNE estimate came from"),el("p","A separate multinomial experiment is run at each noise scale. The fit is applied to each bitstring frequency, then evaluated at scale zero. No shots are taken at scale zero."),
        table(["Scale","Actual shots","Fit weight"],r.zne.points.map(p=>[p.scale,p.shots,number(p.weight)]),"Noise scaling measurements"));
      r.zne.points.forEach((p,i)=>chosen.add(new Option("Scale "+p.scale,i)));label.append(chosen);detail.append(label,host);
      renderZneExample?.(detail,r);deeper.append(detail);
      const update=()=>{const p=r.zne.points[Number(chosen.value)];host.replaceChildren(table(["Bitstring","Exact model probability","Count","Frequency (count / N)"],p.exact.map((v,i)=>[bits(i),percent(v),p.counts[i],percent(p.frequencies[i])]),"Measured scale "+p.scale+" · "+plural(p.shots,"shot"),"dv-scale-outcomes"));};chosen.onchange=update;update();
    }
    if(includePec&&r.pec){
      const host=r.pec.supported?deeper:page;host.append(callout(r.pec.supported?"Signed-sampling overhead":"PEC unavailable for this configuration",r.pec.supported?
        "Γ = "+number(r.pec.gamma)+". This run contains "+plural(r.pec.negativeSigns,"negatively signed path")+" out of "+r.pec.shots+". Larger Γ can require many more shots; variance overhead can scale as Γ². The unprojected estimator is unbiased only for the correctly known, supported noise model. Corrections are ideal in this teaching simulation; on hardware they add noise of their own.":
        r.pec.reason+(Number.isFinite(r.pec.gamma)?" For this circuit and noise, Γ = "+number(r.pec.gamma)+".":""),true));
    }
    const observable=el("details",null,"dv-detail");
    observable.append(el("summary","Optional: recover a single-qubit average from the same data"),el("p","Read bit q"+r.wire+" as +1 for 0 and −1 for 1, then sum over the full bitstring distribution. Mitigation averages below use raw signed estimates, not the projected chart. No additional shots are taken."));
    const mean=ps=>{const total=ps.reduce((sum,p,i)=>sum+(((i>>r.wire)&1)?-p:p),0);return Math.abs(total)<=8*ps.length*Number.EPSILON*ps.reduce((s,p)=>s+Math.abs(p),0)?0:total;};
    observable.append(table(["Method","Average "+r.basis+" on q"+r.wire,"Exact ideal average"],methods.map(k=>[names[k],number(mean(r[k].quasi)),number(mean(r.idealProbabilities))]),"An average is a summary, not the distribution"));deeper.append(observable);
    page.append(callout("Try one change, then explain it","First rerun without changing anything: which counts move, and does the exact ideal reference move? Then increase the shots or change only the noise strength. Predict what should change before running. A single histogram cannot reveal every phase error; compare another readout basis when needed."));root.append(page);
  }
  return {render};
})();
