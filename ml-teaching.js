"use strict";
const MLTeaching = (() => {
  const routes = [
    ["angle-feature", "Encode a parcel"],
    ["variational-classifier", "Predict one route"],
    ["train-classifier", "Train circuit weights"],
    ["overlap-kernel", "Compare two parcels"],
    ["train-kernel", "Fit kernel coefficients"]
  ];
  const pages = {
    "angle-feature": {
      title:"How does a measured mass enter a qubit?",
      why:"Start with familiar classical feature scaling, then use the scaled value as a qubit rotation. The measured mass is not an angle. The scale and encoding are design choices: this is data preparation, not learning.",
      steps:[
        ["Choose the scale", "The raw input is 2.5 kg, not an angle. Dividing by the chosen 10 kg upper bound gives a dimensionless fraction; multiplying by pi gives a rotation in radians.",
          String.raw`\theta(2.5)=\pi\frac{2.5}{10}=\frac{\pi}{4}\approx0.785398\,\mathrm{rad}`,
          "2.5 divided by 10, times pi, is pi over 4, approximately 0.785398 radians."],
        ["Prepare and encode", "Start every shot in state zero. RY makes the amplitudes depend on the parcel's encoded mass. No weight is fitted.",
          String.raw`\begin{aligned}|\phi(z)\rangle&=R_Y(\theta(z))|0\rangle\\&=\cos\!\frac{\theta(z)}{2}|0\rangle+\sin\!\frac{\theta(z)}{2}|1\rangle\end{aligned}`,
          "The encoded state is cosine of half theta times state zero plus sine of half theta times state one."],
        ["Read a feature", "With Z readout, the 2.5 kg parcel gives the probability below. Optional H before detection reads X instead: it selects different information from the same encoded state.",
          String.raw`P_Z(1\mid2.5)=\sin^2\!\frac{\pi}{8}\approx0.146447`,
          "For 2.5 kg, the Z-readout probability of one is approximately 0.146447."]
      ],
      outcome:"Detector bits are not routing labels here. Z separates 2.5 kg from 7.5 kg, but X gives the same signed feature for both. The encoding and readout together determine what is distinguishable.",
      estimate:String.raw`\widehat f=\frac{n_0-n_1}{N}\approx P(0)-P(1)`,
      estimateLabel:"The signed feature estimate is the count of zeros minus the count of ones, divided by the total shots.",
      next:"Try 2.5 kg and 7.5 kg in the designer below, then switch the readout axis. Next, add a model weight and use the readout to predict a route."
    },
    "overlap-kernel": {
      title:"How similar are two encoded parcels?",
      why:"A kernel model needs similarities between examples. We first measure one such similarity; fitting a prediction rule comes later, on Fit kernel coefficients.",
      steps:[
        ["Encode both masses by the same rule", "Compare a 7.5 kg query with a 2.5 kg reference. Both use the same chosen range, so their states are comparable.",
          String.raw`\theta_q=\pi\frac{7.5}{10}=\frac{3\pi}{4},\qquad\theta_r=\pi\frac{2.5}{10}=\frac{\pi}{4}`,
          "The query encodes to three pi over four radians, the reference to pi over four radians."],
        ["Encode the query, undo the reference", "The first RY prepares the query. The second turns by the negative reference angle. If the states match, this returns to state zero; undoing the query itself would always return zero and compare nothing.",
          String.raw`R_Y(-\theta_r)R_Y(\theta_q)|0\rangle=R_Y(\pi/2)|0\rangle`,
          "The inverse reference rotation after the query rotation leaves a net pi over two rotation."],
        ["Count returns to zero", "Return probability is the squared state overlap, called the kernel. Identical masses give one; opposite endpoints of this chosen range give zero.",
          String.raw`\begin{aligned}k(7.5,2.5)&=|\langle\phi(2.5)|\phi(7.5)\rangle|^2\\&=\cos^2\!\frac{\pi}{4}=0.5\end{aligned}`,
          "The squared overlap for 7.5 kg and 2.5 kg is cosine squared of pi over four, equal to 0.5."]
      ],
      outcome:"Bit 0 means return to the starting state; bit 1 means the other outcome. Neither means light or heavy. This kernel is similarity, not a probability that the parcel belongs to a class.",
      estimate:String.raw`\widehat k=\frac{n_0}{N}\approx k(z_q,z_r)`,
      estimateLabel:"Estimate the kernel by dividing the count of zeros by the total shots.",
      next:"Add 1 kg to both masses in the designer below, staying in range, and compare their similarity. Next, fit classical coefficients on these similarities to predict a route."
    },
    "variational-classifier": {
      title:"How does one parcel get a prediction?",
      why:"Inference applies an already chosen model to one input. A second rotation is a shared model weight: unlike the mass, it is adjustable. Training will choose weights from labelled examples on the next page.",
      steps:[
        ["Keep data separate from the model", "The parcel weighs 2.5 kg. Its encoded angle follows from the fixed scale. The model weight is independently set to zero radians, not supplied by the scale.",
          String.raw`\theta(2.5)=\pi\frac{2.5}{10}=\frac{\pi}{4},\qquad w=0\,\mathrm{rad}`,
          "2.5 kg encodes to pi over four radians; the shared weight is zero radians."],
        ["Encode, then apply the shared weight", "The first RY loads this parcel; the second RY changes how the model scores every parcel. Here the rotations share an axis, so their angles add.",
          String.raw`\begin{aligned}p_w(1\mid z)&=\sin^2\!\frac{\theta(z)+w}{2}\\p_0(1\mid2.5)&=\sin^2\!\frac{\pi/4+0}{2}\approx0.146447\end{aligned}`,
          "The heavy-route score is sine squared of half the encoded angle plus weight; for 2.5 kg and zero weight it is approximately 0.146447."],
        ["Turn a score into a route", "The probability of bit one is used as a heavy-route score, not a calibrated guarantee. Compare the score with the threshold, then check against the known label. Changing the weight by hand is not training.",
          String.raw`\begin{aligned}\widehat y&=\begin{cases}1\ (\mathrm{heavy})&p_w\geq1/2\\0\ (\mathrm{light})&p_w<1/2\end{cases}\\0.146447&<1/2\Rightarrow\widehat y=0\end{aligned}`,
          "Predict heavy when the score is at least one half, otherwise light. This example predicts light, class zero."]
      ],
      outcome:"A single shot yields only one random bit. Many fresh shots estimate the heavy-route score; the threshold produces the prediction. The known label is light for this 2.5 kg parcel. No loss is minimized here.",
      estimate:String.raw`\widehat p_w=\frac{n_1}{N}\approx p_w(1\mid z)`,
      estimateLabel:"Estimate the heavy-route score by dividing the count of ones by the total shots.",
      next:"Keep the weight fixed for a new mass, then keep the mass fixed and change only the weight. Continue to Train circuit weights to fit it from labels."
    }
  };
  const supports = key => Object.hasOwn(pages,key);
  function render(host,key) {
    if(!supports(key))return false;
    const page=pages[key],doc=host.ownerDocument;
    const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    const equation=(source,label)=>{const n=el("div","ml-equation");n.append(QuantumMath.tex(source,label,true));return n;};
    const root=el("article","ml-teaching");root.dataset.mlTeaching=key;
    const header=el("header","ml-heading");
    header.append(el("p","ml-kicker","Parcel routing / machine learning"),el("h2","",page.title),el("p","",page.why));
    const nav=el("nav","ml-roadmap");nav.setAttribute("aria-label","Machine learning progression");
    const list=el("ol");
    for(const [route,title] of routes){const item=el("li"),link=el("a","",title);link.href="#lab="+route;if(route===key)link.setAttribute("aria-current","step");item.append(link);list.append(item);}
    nav.append(list);
    const context=el("p","ml-context","Shared toy task: route parcels by measured mass in kg. Known labels are light (0) below 5 kg and heavy (1) at or above 5 kg. The designer chose the 0-10 kg encoding range; it is not a physical law. Out-of-range inputs are rejected, never clipped.");
    const worked=el("section","ml-worked");worked.setAttribute("aria-label","Worked example, independent of the live designer");
    worked.append(el("h3","","Worked example"),el("p","ml-example-note","These fixed numbers explain the method. Build your own values in the circuit designer below; its steps and answer use your current inputs."));
    const steps=el("div","ml-steps");
    page.steps.forEach(([title,text,source,label],i)=>{const step=el("section","ml-step");step.dataset.mlStep=String(i+1);step.append(el("h4","",(i+1)+". "+title),el("p","",text),equation(source,label));steps.append(step);});
    worked.append(steps);
    const readout=el("section","ml-readout");
    readout.append(el("h3","","What the outcomes mean"),el("p","",page.outcome),equation(page.estimate,page.estimateLabel),el("p","ml-shot-note","Here the counts of zeros and ones come from the selected number of fresh shots of the whole circuit. Exact probabilities are the simulator's reference; sampled frequencies fluctuate. More shots do not train or improve the model."));
    const next=el("p","ml-next",page.next),limit=el("p","ml-limit","Scope: a one-qubit teaching model, easy to calculate classically. No quantum advantage is claimed. Keep using the circuit workspace below to edit gates, step through states and run shots.");
    root.append(header,nav,context);
    const words=host.querySelector?.(".lf-terms");
    if(words)root.append(words);
    if(key==="angle-feature"){
      const scaling=el("section","ml-worked ml-scaling");scaling.setAttribute("aria-label","Classical feature scaling and quantum angle encoding");
      scaling.append(el("h3","","First normalize, then encode"),el("p","","Classical data preparation can bring variables such as mass and length onto a common scale. Min-max normalization scales each feature separately using its own training-data bounds or fixed domain bounds."));
      const comparison=el("div","ml-steps"),normalize=el("section"),encode=el("section");
      normalize.append(el("h4","","Classical preparation: a common scale"),el("p","","Subtract the feature's lower bound from its raw value, then divide by the range width. The upper bound must exceed the lower; values within the bounds become dimensionless fractions from zero to one."),
        equation(String.raw`u=\frac{z-z_{\min}}{z_{\max}-z_{\min}}`,"The normalized fraction u equals raw feature value z minus its lower bound, divided by its upper bound minus its lower bound."));
      encode.append(el("h4","","Quantum encoding: a rotation"),el("p","","Here we multiply the fraction by pi to choose a rotation from zero to pi radians. RY uses that angle to prepare a quantum state; the scaling itself is not uniquely quantum."),
        equation(String.raw`\theta=\pi u\,\mathrm{rad}`,"The encoding angle theta is pi times the normalized fraction u, in radians."));
      comparison.append(normalize,encode);
      scaling.append(comparison,el("p","","With this demo's fixed 0-10 kg bounds:"),
        equation(String.raw`\begin{aligned}2.5\,\mathrm{kg}&\longrightarrow u=0.25\\&\longrightarrow\theta=\frac{\pi}{4}\,\mathrm{rad}\end{aligned}`,"A measured mass of 2.5 kg becomes the dimensionless fraction 0.25, then the rotation pi over four radians."),
        el("p","","Fix the range before training. If bounds come from data, compute them from training data only. Reuse the same transform for held-out and new data; never recompute min/max per sample or split."),
        el("p","","This is min-max normalization, not z-score standardization. Z-scores subtract the training mean and divide by the training standard deviation; they do not guarantee a zero-to-one range."));
      const sphere=el("section");sphere.dataset.mlEncodingSphere="";
      root.append(scaling,sphere);
    }
    root.append(worked,readout,next,limit);
    host.replaceChildren(root);host.dataset.frame=key;host.hidden=false;
    return true;
  }
  return {supports,render,routes:routes.map(([key,title])=>({key,title}))};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=MLTeaching;
