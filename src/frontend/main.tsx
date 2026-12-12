import "@fontsource/oswald/400.css";
import "@fontsource/oswald/500.css";
import "@fontsource/oswald/700.css";
import "@fontsource/caveat-brush/400.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/400-italic.css";
import "@fontsource/newsreader/600.css";
import "@fontsource/newsreader/700.css";
import "./style.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { isForge, surface, type Surface } from "./api";
import { Admin } from "./components/Admin";
import { Book } from "./components/Book";
import { Toasts } from "./components/Celebrate";
import { SlipSheet } from "./components/SlipDock";
import { Floor } from "./components/Floor";
import { Paper } from "./components/Paper";
import { Pretend } from "./components/Pretend";
import { boot } from "./replay";
import { SlipProvider } from "./slip";

function ReplayBar({ s }: { s: Surface }) {
  return (
    <div className="replay-bar" role="note">
      <strong>Public replay.</strong> The same code a Jira site runs, with Jira played by your
      browser. Try it: tap a price, place the bet, then play Jira at the bottom of the page and move
      that work item to Done.
      <span className="replay-links">
        <a href="#/floor" aria-current={s.kind === "floor" ? "page" : undefined}>
          The floor
        </a>
        <a href="#/paper" aria-current={s.kind === "paper" ? "page" : undefined}>
          The Late Edition
        </a>
        <a href="#/panel/BRL-1" aria-current={s.kind === "panel" ? "page" : undefined}>
          BRL-1 issue panel
        </a>
        <a href="#/admin" aria-current={s.kind === "admin" ? "page" : undefined}>
          Back office
        </a>
      </span>
    </div>
  );
}

function App() {
  const [s, setS] = useState<Surface | null>(null);
  useEffect(() => {
    const read = () => void surface().then(setS);
    read();
    if (!isForge) window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  if (!s) return null;
  return (
    <SlipProvider>
      {!isForge && <ReplayBar s={s} />}
      {s.kind === "floor" && <Floor />}
      {s.kind === "panel" && (
        <div className="panel">
          <Book issueKey={s.issueKey} key={s.issueKey} />
          <SlipSheet />
          <Toasts />
        </div>
      )}
      {s.kind === "paper" && (
        <div className={isForge ? "gadget" : "shop"}>
          <Paper />
          <Toasts />
        </div>
      )}
      {s.kind === "admin" && <Admin />}
      {!isForge && <Pretend issueKey={s.issueKey} />}
    </SlipProvider>
  );
}

async function start() {
  if (!isForge) await boot();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
