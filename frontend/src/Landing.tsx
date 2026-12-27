import {useState} from "react";
import {ArrowRight, ArrowDownRight, Brain, ChevronsLeftRight, ScanLine} from "lucide-react";

export function Reveal({source, overlay, opacity}:{source:string; overlay:string; opacity:number}) {
  const [cut,setCut]=useState(47);
  return <div className="reveal">
    <img alt="Original brain MRI" src={source}/>
    <div className="curtain" style={{clipPath:"inset(0 0 0 "+cut+"%)"}}><img alt="Predicted binary mask" src={overlay} style={{opacity}}/></div>
    <span className="divider" style={{left:cut+"%"}}><ChevronsLeftRight size={34}/></span>
    <input type="range" aria-label="Reveal original MRI" value={cut} onChange={e=>setCut(+e.target.value)}/>
  </div>
}

export function Landing({open,accounts}:{open:(admin:boolean,signup?:boolean)=>void; accounts:boolean}) {
  const [opacity,setOpacity]=useState(68);
  const [visible,setVisible]=useState(true);
  return <div className="public" id="home">
    <header><a className="word" href="#home" aria-label="NEURO/LAB home"><Brain size={31}/>NEURO/LAB</a>
      <nav aria-label="Project"><a href="#workflow">How it works</a><a href="#architecture">Architecture</a><a href="#research">Research</a><a href="#about">About</a></nav>
      <div><button onClick={()=>open(true)}>Admin login</button>{accounts && <button onClick={()=>open(false,true)}>Sign up</button>}<button className="cta" onClick={()=>open(false)}>Log in</button></div>
    </header>
    <main>
      <section className="hero"><div className="hero-copy"><div className="micro">Neuroimaging research</div>
        <h1>Brain MRI analysis<span>and tumor segmentation.</span></h1>
        <p>Explore a 2D scan alongside its predicted tumor mask. Compare image classifications and see which regions influenced the model.</p>
        <div className="hero-actions"><button className="cta" onClick={()=>open(false)}><ScanLine size={19}/> Analyze MRI <ArrowRight size={18}/></button><a className="cta-link" href="#architecture">Explore the technology <ArrowDownRight size={16}/></a></div>
        <small>Research use only. Predictions cannot establish a diagnosis or guide treatment.</small>
      </div>
      <figure><div className="figure-head"><span>Axial · T1 MRI</span><span><i/>Predicted mask</span></div>
        <Reveal source="/brain.webp" overlay="/region.png" opacity={visible ? opacity/100 : 0}/>
        <div className="ruler"><button aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?"Hide mask":"Show mask"}</button><label>Opacity<input type="range" value={opacity} disabled={!visible} onChange={e=>setOpacity(+e.target.value)}/>{opacity}%</label></div>
        <figcaption>Drag to compare · <a href="https://doi.org/10.17632/c7dj4pwhcv.3">BRISC Dataset v3</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · NEURO/LAB overlay</figcaption>
      </figure></section>
      <section className="spread" id="workflow"><div><div className="micro">01 / Workflow</div><h2>From image to mask</h2></div>
      <div><h3>One image, two independent questions</h3><p>Which category best matches the image? Which pixels does the segmenter select? A label alone cannot locate a region. The viewer lets you compare both predictions with the original.</p>
      <div className="flow"><b>01</b>Open a 2D image<ArrowRight/><b>02</b>Run analysis<ArrowRight/><b>03</b>Inspect overlays</div>
      <p>Use de-identified JPG, PNG, BMP or single-page TIFF images up to 10 MiB and 4,096,000 pixels. Staff can preview NIfTI volumes locally. The models cannot analyze 3D volumes or DICOM series.</p></div></section>
      <section className="spread" id="architecture"><div><div className="micro">02 / Architecture</div><h2>Inside the models</h2></div>
      <div><p>Both networks receive RGB images resized with bilinear interpolation and normalized with ImageNet channel statistics.</p>
      <details open><summary>Classification · MobileNetV3-Small</summary><div className="flow"><b>224 × 224</b><ArrowRight/>Feature extraction<ArrowRight/>4 class scores</div><p>Glioma, meningioma, pituitary and no tumor. The classifier trained for 10 epochs with cross-entropy, batch size 16 and a learning rate of 0.0005. Grad-CAM highlights areas affecting the top score.</p></details>
      <details><summary>Segmentation · Residual Attention U-Net</summary><div className="flow"><b>256 × 256</b><ArrowRight/>Attention gates<ArrowRight/>Binary mask</div><p>Training combined weighted binary cross-entropy, soft Dice and focal Tversky losses. Validation selected epoch 19 and a 0.45 threshold. Inference averages predictions with a horizontally flipped view.</p></details></div></section>
      <section className="spread" id="research"><div><div className="micro">03 / Evaluation</div><h2>Held-out results</h2></div><div>
      <dl>{[["Classifier accuracy","92.34%"],["Macro F1","91.88%"],["Mean Dice","84.08%"],["Mean IoU","77.19%"]].map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <p>Internal BRISC 2025 v3 evaluation across 992 test images. Exact pixel duplicates were grouped before splitting 4,134 training and 730 validation images from the test set. Two empty masks count as perfect overlap.</p>
      <p>Patient identifiers were unavailable, so patient independence cannot be verified. Performance across hospitals and scanner types remains unvalidated.</p></div></section>
      <section className="spread" id="about"><div><div className="micro">04 / About</div><h2>NEURO/LAB</h2></div><div><h3>Medical imaging research workstation</h3><p>Built with React, TypeScript, FastAPI and PyTorch. The workstation keeps a scan, its mask and its classification together for visual review. Only use public, de-identified data.</p><a href="https://github.com/Pranjalhiray/NEURO-LAB">Project repository and contributors ↗</a></div></section>
    </main><footer><a href="#home">Back to top ↑</a><button className="cta" onClick={()=>open(false)}>Open workspace <ArrowRight size={16}/></button></footer>
  </div>
}
