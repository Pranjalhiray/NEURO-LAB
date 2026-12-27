import { useEffect, useRef, useState, type RefObject } from "react";
import { Upload } from "lucide-react";
import { Reveal } from "./Landing";
import { ZoomIn, ZoomOut, Maximize, Minimize, RotateCcw as Reset } from "lucide-react";
import { type Analysis } from "./api";
import { drawSlice, type Volume } from "./nifti";

type Props = {
  file: File | null;
  volume: Volume | null;
  result: Analysis | null;
  busy: boolean;
  fileInput: RefObject<HTMLInputElement>;
  onPick: (file?: File) => void;
  onClear: () => void;
  patientMode?: boolean;
};
type Plane = "Axial" | "Coronal" | "Sagittal";
type ViewMode = "reveal" | "contour" | "original" | "segmentation" | "mask" | "heatmap" | "compare";
const planes: Plane[] = ["Axial", "Coronal", "Sagittal"];

type DynamicMask = { maskUrl: string; overlayUrl: string; positivePixels: number; totalPixels: number; componentCount: number };

async function renderThresholdMask(probabilityBase64: string, threshold: number, minComponentArea: number): Promise<DynamicMask> {
  const image = new Image();
  image.src = `data:image/png;base64,${probabilityBase64}`;
  await image.decode();
  const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const pixels = width * height;
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
  if (!sourceContext) throw new Error("Could not read the probability preview.");
  sourceContext.drawImage(image, 0, 0, width, height);
  const source = sourceContext.getImageData(0, 0, width, height).data;
  const candidate = new Uint8Array(pixels);
  for (let index = 0; index < pixels; index += 1) candidate[index] = source[index * 4] / 255 >= threshold ? 1 : 0;

  const visited = new Uint8Array(pixels);
  const kept = new Uint8Array(pixels);
  const queue = new Int32Array(pixels);
  let componentCount = 0;
  let positivePixels = 0;
  for (let seed = 0; seed < pixels; seed += 1) {
    if (!candidate[seed] || visited[seed]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    visited[seed] = 1;
    while (head < tail) {
      const pixel = queue[head++];
      const x = pixel % width;
      const y = (pixel / width) | 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const nextY = y + dy;
        if (nextY < 0 || nextY >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nextX = x + dx;
          if (nextX < 0 || nextX >= width) continue;
          const next = nextY * width + nextX;
          if (candidate[next] && !visited[next]) {
            visited[next] = 1;
            queue[tail++] = next;
          }
        }
      }
    }
    if (tail >= minComponentArea) {
      componentCount += 1;
      positivePixels += tail;
      for (let index = 0; index < tail; index += 1) kept[queue[index]] = 1;
    }
  }

  const maskCanvas = document.createElement("canvas");
  const overlayCanvas = document.createElement("canvas");
  maskCanvas.width = overlayCanvas.width = width;
  maskCanvas.height = overlayCanvas.height = height;
  const maskContext = maskCanvas.getContext("2d");
  const overlayContext = overlayCanvas.getContext("2d");
  if (!maskContext || !overlayContext) throw new Error("Could not render the thresholded mask.");
  const maskData = maskContext.createImageData(width, height);
  const overlayData = overlayContext.createImageData(width, height);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const offset = pixel * 4;
    const value = kept[pixel] ? 255 : 0;
    maskData.data[offset] = value;
    maskData.data[offset + 1] = value;
    maskData.data[offset + 2] = value;
    maskData.data[offset + 3] = 255;
    if (kept[pixel]) {
      overlayData.data[offset] = 225;
      overlayData.data[offset + 1] = 72;
      overlayData.data[offset + 2] = 83;
      overlayData.data[offset + 3] = 255;
    }
  }
  maskContext.putImageData(maskData, 0, 0);
  overlayContext.putImageData(overlayData, 0, 0);
  return {
    maskUrl: maskCanvas.toDataURL("image/png"),
    overlayUrl: overlayCanvas.toDataURL("image/png"),
    positivePixels,
    totalPixels: pixels,
    componentCount,
  };
}

export function ScanViewer({ file, volume, result, busy, fileInput, onPick, onClear, patientMode = false }: Props) {
  const [plane, setPlane] = useState<Plane>("Axial");
  const [slice, setSlice] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>("original");
  const [opacity, setOpacity] = useState(.46);
  const [maskThreshold, setMaskThreshold] = useState(.5);
  const [minComponentArea, setMinComponentArea] = useState(0);
  const [dynamicMask, setDynamicMask] = useState<DynamicMask | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const isVolume = Boolean(file?.name.toLowerCase().endsWith(".nii") || file?.name.toLowerCase().endsWith(".nii.gz"));
  const imageLike = Boolean(file && !isVolume);
  const maxSlice = volume ? Math.max(0, (plane === "Axial" ? volume.dims[2] : plane === "Coronal" ? volume.dims[1] : volume.dims[0]) - 1) : 0;
  const source = result?.source_png_base64 ? `data:image/png;base64,${result.source_png_base64}` : preview;
  const segmentation = result?.segmentation;
  const explanation = result?.explanation;

  useEffect(() => {
    if (file && imageLike) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(null);
  }, [file, imageLike]);
  useEffect(() => {
    if (volume && canvas.current) drawSlice(canvas.current, volume, plane, slice);
  }, [volume, plane, slice]);
  useEffect(() => {
    if (segmentation) {
      setMode("segmentation");
      setMaskThreshold(segmentation.threshold ?? .5);
      setMinComponentArea(0);
      setDynamicMask(null);
    }
    else if (explanation) setMode("heatmap");
    else setMode("original");
  }, [result, segmentation, explanation]);

  useEffect(() => {
    if (!segmentation?.probability_png_base64 || (maskThreshold === segmentation.threshold && !minComponentArea)) { setDynamicMask(null); return; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderThresholdMask(segmentation.probability_png_base64!, maskThreshold, minComponentArea)
        .then((next) => { if (!cancelled) setDynamicMask(next); })
        .catch(() => { if (!cancelled) setDynamicMask(null); });
    }, 70);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [segmentation?.probability_png_base64, segmentation?.threshold, maskThreshold, minComponentArea]);

  const changePlane = (next: Plane) => {
    setPlane(next);
    if (volume) setSlice(Math.floor(((next === "Axial" ? volume.dims[2] : next === "Coronal" ? volume.dims[1] : volume.dims[0]) - 1) / 2));
  };
  const maskUrl = dynamicMask?.maskUrl ?? (segmentation ? `data:image/png;base64,${segmentation.mask_png_base64}` : null);
  const maskOverlayUrl = dynamicMask?.overlayUrl ?? (segmentation ? `data:image/png;base64,${segmentation.mask_overlay_png_base64 ?? segmentation.mask_png_base64}` : null);
  const heatmapUrl = explanation ? `data:image/png;base64,${explanation.heatmap_png_base64}` : null;
  const [zoom,setZoom]=useState(1);
  const [pan,setPan]=useState([0,0]);
  const [brightness,setBrightness]=useState(100);
  const [contrast,setContrast]=useState(100);
  const [expanded,setExpanded]=useState(false);
  const [contour,setContour]=useState("");
  const [decodeError,setDecodeError]=useState(false);
  const drag=useRef<number[]|null>(null);
  const reset=()=>{setZoom(1);setPan([0,0]);setBrightness(100);setContrast(100)};
  useEffect(()=>{
    const close=(event:KeyboardEvent)=>{if(event.key==="Escape") setExpanded(false)};
    window.addEventListener("keydown",close);
    return ()=>window.removeEventListener("keydown",close);
  },[]);
  useEffect(()=>{
    setContour("");
    if (!maskUrl || mode!=="contour") return;
    const img=new Image();
    img.onload=()=>{
      const el=document.createElement("canvas");
      el.width=img.width; el.height=img.height;
      const ctx=el.getContext("2d")!;
      ctx.drawImage(img,0,0);
      const input=ctx.getImageData(0,0,img.width,img.height).data;
      const output=ctx.createImageData(img.width,img.height);
      const stride=img.width*4;
      for(let i=0;i<input.length;i+=4){
        if(input[i] && (!input[i-4]||!input[i+4]||!input[i-stride]||!input[i+stride]||i%stride===0||i%stride===stride-4))
          output.data.set([255,102,113,255],i);
      }
      ctx.putImageData(output,0,0);setContour(el.toDataURL());
    };
    img.src=maskUrl;
    return ()=>{img.onload=null};
  },[mode,maskUrl]);
  const exportOverlay=async()=>{
    if(!source||!maskOverlayUrl)return;
    const base=new Image(), layer=new Image();
    base.src=source;layer.src=maskOverlayUrl;
    await Promise.all([base.decode(),layer.decode()]);
    const el=document.createElement("canvas");el.width=base.width;el.height=base.height;
    const ctx=el.getContext("2d")!;
    ctx.drawImage(base,0,0);ctx.globalAlpha=opacity;ctx.drawImage(layer,0,0,el.width,el.height);
    const link=document.createElement("a");link.download="research-overlay.png";link.href=el.toDataURL();link.click();
  };
  const overlay=mode==="contour"?contour:mode==="heatmap"?heatmapUrl:mode==="segmentation"?maskOverlayUrl:null;
  const filter="brightness("+brightness+"%) contrast("+contrast+"%)";
  const choices: [ViewMode,string][]=[["original","Original"],["segmentation","Overlay"],["contour","Contour"],["mask","Mask"],["heatmap","Grad-CAM"],["compare","Compare"],["reveal","Reveal"]];
  return <section className={"viewport"+(expanded?" expanded":"")} aria-label="MRI viewer">
    <input ref={fileInput} hidden type="file" accept={patientMode?".png,.jpg,.jpeg,.bmp,.tif,.tiff":".png,.jpg,.jpeg,.bmp,.tif,.tiff,.nii,.nii.gz"} onChange={e=>onPick(e.target.files?.[0])}/>
    <div className="tools">
      <b>{volume?"Volume preview":"MRI viewer"}</b>
      <button title="Zoom out" aria-label="Zoom out" disabled={!file||zoom<=1||mode==="reveal"} onClick={()=>{setZoom(zoom-.25);setPan([0,0])}}><ZoomOut/></button>
      <span>{mode==="reveal"?100:zoom*100}%</span>
      <button title="Zoom in" aria-label="Zoom in" disabled={!file||zoom>=4||mode==="reveal"} onClick={()=>setZoom(zoom+.25)}><ZoomIn/></button>
      <button title="Reset view" aria-label="Reset view" onClick={reset}><Reset/></button>
      <button title="Toggle full screen" aria-label="Toggle full screen" aria-pressed={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?<Minimize/>:<Maximize/>}</button>
      {file && <button onClick={onClear}>{busy?"Cancel":"Clear"}</button>}
    </div>
    {!file?<button className="drop" onClick={()=>fileInput.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();onPick(e.dataTransfer.files[0])}}>
      <Upload size={34}/><strong>Drop a brain MRI here</strong><span>Browse files on this device</span><small>Use a de-identified image</small>
    </button>:<>
      <div className="film" tabIndex={0} aria-label="Scan view. Zoom in and use arrow keys or drag to pan."
        onKeyDown={e=>{if(zoom>1 && e.target===e.currentTarget && e.key.startsWith("Arrow")){e.preventDefault();setPan([pan[0]+(e.key==="ArrowLeft"?20:e.key==="ArrowRight"?-20:0),pan[1]+(e.key==="ArrowUp"?20:e.key==="ArrowDown"?-20:0)])}}}
        style={{touchAction:zoom>1?"none":"auto",cursor:zoom>1?"grab":"auto"}}
        onPointerDown={e=>{if(zoom<=1||mode==="reveal")return;drag.current=[e.clientX-pan[0],e.clientY-pan[1]];e.currentTarget.setPointerCapture(e.pointerId)}}
        onLostPointerCapture={()=>drag.current=null}
        onPointerMove={e=>{if(drag.current)setPan([e.clientX-drag.current[0],e.clientY-drag.current[1]])}}>
        {mode==="reveal" && source && maskOverlayUrl ? <Reveal source={source} overlay={maskOverlayUrl} opacity={opacity}/> :
        (mode==="compare"?[0,1]:[0]).map(i=><div className="pane" key={i}>
          <div style={{transform:"translate("+pan[0]+"px,"+pan[1]+"px) scale("+zoom+")"}}>
          {volume?<canvas ref={canvas} style={{filter}}/>:imageLike && source ? <>
            <img draggable={false} alt={mode==="mask"?"Binary mask":"MRI image"} style={{filter:mode==="mask"?"none":filter}} src={mode==="mask"&&maskUrl?maskUrl:source} onError={()=>setDecodeError(true)} onLoad={()=>setDecodeError(false)}/>
            {(i?maskOverlayUrl:overlay) && <img draggable={false} alt={mode==="heatmap"?"Class attribution":"Model region"} src={(i?maskOverlayUrl:overlay)!} style={{opacity:mode==="contour"?1:opacity}}/>}
          </>:null}</div>
          {mode==="compare" && <small>{i?"Overlay":"Original"}</small>}
        </div>)}
        {decodeError && !result && <span>Preview unavailable in this browser. Use PNG or JPG for local viewing.</span>}
        {busy && <span role="status">Processing image…</span>}
      </div>
      {imageLike && <div className="modes">{choices.map(([id,name])=><button key={id} aria-pressed={mode===id} disabled={id==="heatmap"?!explanation:id!=="original"&&!segmentation} onClick={()=>{setMode(id);if(id==="reveal")reset()}}>{name}</button>)}</div>}
      {volume && <div className="modes">{planes.map(item=><button key={item} aria-pressed={plane===item} onClick={()=>changePlane(item)}>{item}</button>)}<label>Slice {slice+1} / {maxSlice+1}<input type="range" min="0" max={maxSlice} value={slice} onChange={e=>setSlice(+e.target.value)}/></label></div>}
      <div className="adjust">
        {mode!=="reveal"&&mode!=="mask"&&<><label>Brightness {brightness}%<input type="range" min="20" max="220" value={brightness} onChange={e=>setBrightness(+e.target.value)}/></label>
        <label>Contrast {contrast}%<input type="range" min="20" max="220" value={contrast} onChange={e=>setContrast(+e.target.value)}/></label></>}
        {["segmentation","compare","reveal","heatmap"].includes(mode)&&<label>Opacity {Math.round(opacity*100)}%<input type="range" min="0" max="1" step=".01" value={opacity} onChange={e=>setOpacity(+e.target.value)}/></label>}
      </div>
      {mode==="heatmap"?<p>Grad-CAM · regions influencing classification, separate from the mask</p>:segmentation && mode!=="original" && <p><i className="mask-key"/>{mode==="mask"?"White pixels":"Coral region"} · binary segmentation {dynamicMask?"· adjusted preview":"· model threshold"}</p>}
      {segmentation && <details><summary>Mask adjustments and export</summary>
        <div className="adjust">
          <label>Threshold {maskThreshold.toFixed(2)}<input type="range" min=".1" max=".9" step=".01" value={maskThreshold} onChange={e=>setMaskThreshold(+e.target.value)}/></label>
          <label>Minimum region {minComponentArea} px<input type="range" min="0" max="1000" step="25" value={minComponentArea} onChange={e=>setMinComponentArea(+e.target.value)}/></label>
        </div>
        <p>Preview adjustments leave the reported measurements unchanged. Overlay export uses the preview and current opacity.</p>
        <a className="download" download="model-mask.png" href={"data:image/png;base64,"+segmentation.mask_png_base64}>Save original mask</a>
        <button onClick={exportOverlay}>Save overlay</button>
        <button onClick={()=>{setMaskThreshold(segmentation.threshold);setMinComponentArea(0)}}>Restore mask</button>
      </details>}
    </>}
  </section>;
}
