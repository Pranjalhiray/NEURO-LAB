import {Printer, LoaderCircle, ScanLine} from "lucide-react";
import type {Analysis} from "./api";

type Props = {
  hindi:boolean; result:Analysis|null; error:string; busy:boolean; hasFile:boolean; accepted:boolean;
  onAccept:(next:boolean)=>void; onRun:()=>void;
};
export function AnalysisPanel({hindi,result,error,busy,hasFile,accepted,onAccept,onRun}:Props) {
 const c=result?.classification, s=result?.segmentation;
 return <section aria-label="Analysis findings">
  <h2>Analysis</h2>
  <p role="status">{busy?"Processing image…":error?"Review required":result?(c && s?"Analysis complete":"Incomplete analysis"):hasFile?"Image selected":"Awaiting image"}</p>
  <div className="run-controls">
    <label><input type="checkbox" disabled={busy} checked={accepted} onChange={e=>onAccept(e.target.checked)}/>
    {hindi?"मैं बिना पहचान वाला चित्र विश्लेषण के लिए भेजने को सहमत हूँ।":"I agree to send this de-identified image for research analysis."}</label>
    <button className="go" disabled={!hasFile||busy||!accepted} onClick={onRun}>{busy?<LoaderCircle className="spin"/>:<ScanLine/>}{busy?"Analyzing…":hindi?"विश्लेषण करें":result?"Analyze again":"Analyze MRI"}</button>
    <p>The server processes the file, including embedded metadata, for this request. The app keeps no scan archive.</p>
  </div>
  {error && <p role="alert">{error}</p>}
  {result && <>
    <div className="print-scan"><img alt="Original" src={"data:image/png;base64,"+result.source_png_base64}/>{s && <img alt="Predicted mask" src={"data:image/png;base64,"+s.mask_overlay_png_base64}/>}</div>
    <h3>Predicted image class</h3><strong>{c?.label.replace(/_/g," ")??"Unavailable"}</strong>
    {c && Object.entries(c.scores).sort((a,b)=>b[1]-a[1]).map(([label,score])=><div className="score" key={label}><span>{label.replace(/_/g," ")}</span><progress aria-label={label} value={score} max={1}/>{(100*score).toFixed(1)}%</div>)}
    <p>Scores are uncalibrated. They cannot establish or rule out a tumor.</p>
    <h3>Binary segmentation</h3>
    <dl>{[["Selected pixels",s?.positive_pixels.toLocaleString()],["Image coverage",s && s.coverage_percent.toFixed(2)+"%"],["Model threshold",s?.threshold.toFixed(2)],["Source",result.scan.width+" × "+result.scan.height+" px"],["Request time",result.durationMs && (result.durationMs/1000).toFixed(2)+" s"]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v??"Unavailable"}</dd></div>)}</dl>
    <p>Original model output. Pixel coverage cannot measure physical tumor size.</p>
    <p>{c?.model_name}<br/>{s?.model_name}</p>
    {result.warnings.map((w,i)=><p role="alert" key={i}>{w}</p>)}
    {(c||s) && <button onClick={()=>window.print()}><Printer size={16}/>Print / save PDF</button>}
  </>}
  <p className="research-note">NEURO/LAB · Research prototype. This output is not a clinically validated diagnostic report.</p>
 </section>
}
