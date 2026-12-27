import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function useLanguage() {
  const [hindi, setHindi] = useState(() => localStorage.getItem("lab-language") === "hi");
  const toggle = () => {
    localStorage.setItem("lab-language", hindi ? "en" : "hi");
    setHindi(!hindi);
  };
  return {hindi, toggle};
}

export function Preferences({hindi, toggle}: {hindi: boolean; toggle: () => void}) {
  const [dark, setDark] = useState(() => localStorage.getItem("lab-theme") === "dark");
  useEffect(() => {
    document.documentElement.classList.toggle("night", dark);
    localStorage.setItem("lab-theme", dark ? "dark" : "light");
  }, [dark]);
  return <nav className="preferences" aria-label="Viewer preferences">
    <button onClick={toggle}>{hindi ? "English" : "हिन्दी"} · Guide</button>
    <button onClick={() => setDark(!dark)} aria-pressed={dark}>{dark ? <Sun size={15}/> : <Moon size={15}/>}{dark ? "Light" : "Dark"}</button>
  </nav>;
}
