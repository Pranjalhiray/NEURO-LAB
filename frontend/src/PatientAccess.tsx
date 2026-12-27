import { useState, type FormEvent } from "react";
import { ArrowRight, Brain, Eye, EyeOff, LockKeyhole, ArrowLeft } from "lucide-react";
import { IS_HOSTED_DEMO, userRequest, type Member } from "./api";

type Props = {
  signupMode:boolean;
  initialAdmin:boolean;
  back:()=>void;
  access: {restricted:boolean; accounts:boolean};
  hindi: boolean;
  onPatientLogin: (member: Member) => void;
  onAdminLogin: (username: string, password: string, code: string) => Promise<void>;
};

export function PatientAccess({signupMode,initialAdmin,back,access, hindi, onPatientLogin, onAdminLogin}: Props) {
  const [mode, setMode] = useState(!initialAdmin && access.accounts ? (signupMode ? "Sign up" : "Log in") : "Admin login");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const admin = mode === "Admin login";
  const signup = mode === "Sign up";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const username = String(fields.get("username")).trim();
    const password = String(fields.get("password"));
    setError(""); setNotice(""); setBusy(true);
    try {
      if (admin) await onAdminLogin(username, password, String(fields.get("code")));
      else if (signup) {
        if (password !== fields.get("confirm")) throw Error("Passwords must match.");
        await userRequest("signup", {username, password});
        setMode("Log in"); setShow(false); setNotice("Account created. Log in to open your workspace.");
      } else onPatientLogin(await userRequest<Member>("login", {username, password}));
    } catch (e) { setError(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <main className="entry">
    <header><strong><Brain size={28}/> NEURO/LAB</strong><span>Brain MRI research workstation</span></header>
    <section className="entry-card">
      <div className="entry-copy">{access.restricted && <p>Hospital research workspace · Only authorized staff can analyze scans.</p>}
        <nav className="access-modes" aria-label="Account access">{(access.accounts ? ["Log in","Sign up","Admin login"] : ["Admin login"]).map(item =>
          <button key={item} aria-pressed={mode===item} disabled={busy} onClick={() => {setMode(item);setShow(false);setError("");setNotice("");}}>
            {item==="Admin login" && <LockKeyhole size={14}/>}{item}
          </button>)}</nav>
        <form key={mode} onSubmit={submit}>
          <h1>{admin ? "Admin login" : signup ? "Create account" : "Welcome back"}</h1>
          <p>{admin ? "Access model evaluation and authorized activity reports." : signup ? "Choose a private username. Your account does not store uploaded images." : "Log in to your MRI workspace."}</p>
          <label>Username<input name="username" autoComplete="username" required maxLength={admin ? 128 : 32} pattern={admin ? undefined : "[A-Za-z0-9_]{3,32}"} title="3–32 letters, numbers or underscores" placeholder={admin ? "Staff username" : "Letters, numbers or underscores"}/></label>
          <label>Password<span className="secret"><input name="password" type={show ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} required minLength={admin ? 1 : 12} maxLength={admin ? 256 : 128} placeholder={signup ? "At least 12 characters" : "Enter password"}/>
          <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff size={18}/> : <Eye size={18}/>}</button></span></label>
          {signup && <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required/></label>}
          {admin && <label>Authenticator code (if enabled)<input name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} pattern="[0-9]{6}" placeholder="6 digits"/></label>}
          {notice && <p role="status">{notice}</p>}
          {error && <p className="access-error" role="alert">{error}</p>}
          <button className="enter" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : admin ? "Sign in as administrator" : "Log in"}<ArrowRight size={19}/></button>
        </form>
        <button onClick={back}><ArrowLeft size={16}/>Back to home</button>
      </div>
      <div className="entry-art"><span>MRI WORKSPACE · 2D</span><img src="/brain.webp" alt="Axial MRI from BRISC v3" style={{width:"100%",maxWidth:430}}/><div className="feature-list"><b>{hindi ? "ब्रेन एमआरआई देखें" : "Explore brain MRI"}</b><p>Compare scans and masks · Grad-CAM heatmaps · PDF summaries</p></div></div>
    </section>
    <footer><span>For education only. Experimental results cannot establish a diagnosis or guide treatment.</span><span>{IS_HOSTED_DEMO ? "Hosted analysis" : "Local analysis"} · Use only public, de-identified images.</span></footer>
  </main>;
}
