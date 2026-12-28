import "@fontsource-variable/reddit-sans/wght.css";
import "@fontsource-variable/sofia-sans-extra-condensed/wght.css";
import { Component, StrictMode, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ApiError, example, remote, type Client } from "./client.ts";
import { Add } from "./pages/add.tsx";
import { Developers, Method } from "./pages/docs.tsx";
import { Fixes } from "./pages/fixes.tsx";
import { Home } from "./pages/home.tsx";
import { Messages } from "./pages/messages.tsx";
import { Settings } from "./pages/settings.tsx";
import { SignalPage } from "./pages/signal.tsx";
import { Signals } from "./pages/signals.tsx";
import { Start } from "./pages/start.tsx";
import { Link, useLocation, useTitle } from "./router.tsx";
import { Failed, useLoad } from "./ui.tsx";
import "./style.css";

function Page() {
  const path = useLocation().pathname.replace(/\/$/, "") || "/";
  if (path === "/") return <Home />;
  if (path === "/method") return <Method />;
  if (path === "/developers") return <Developers />;
  if (path === "/example" || path.startsWith("/example/")) return <Tool client={example} rest={path.slice(8)} />;
  if (path === "/app" || path.startsWith("/app/")) return <Mine rest={path.slice(4)} />;
  return <Missing />;
}

function Missing() {
  useTitle("Not found");
  return <div className="narrow"><h1>There's no page here</h1><p>The link may be old or mistyped.</p><Link className="button" to="/">Go to the start</Link></div>;
}

/** A person's own workspace, or the way in when this browser has none. */
function Mine({ rest }: { rest: string }) {
  const [turn, setTurn] = useState(0);
  const { data, error, reload, stale } = useLoad(remote.sources, `door ${turn} ${rest === ""}`);
  if (error instanceof ApiError && ["no_key", "wrong_key"].includes(error.code) && !stale) return <Start entered={() => setTurn((n) => n + 1)} />;
  if (error && !stale) return <Failed error={error} retry={reload} />;
  if (!data) return <p className="loading">Opening your workspace…</p>;
  return <Tool client={remote} rest={rest} />;
}

function Tool({ client, rest }: { client: Client; rest: string }) {
  const { base } = client;
  const signal = /^\/signals\/(.+)$/.exec(rest)?.[1];
  const tabs: [string, string][] = [["", "Signals"], ["/messages", "Messages"], ["/fixes", "Fixes"], ...(base === "/app" ? ([["/add", "Add messages"], ["/settings", "Settings"]] as [string, string][]) : [])];
  const page = rest === "" ? <Signals client={client} /> : signal ? <SignalPage client={client} id={decodeURIComponent(signal)} />
    : rest === "/messages" ? <Messages client={client} /> : rest === "/fixes" ? <Fixes client={client} />
    : base === "/app" && rest === "/add" ? <Add /> : base === "/app" && rest === "/settings" ? <Settings /> : <Missing />;
  return (
    <>
      {base === "/example" && <p className="notice">1,560 real Google Play reviews of K-9 Mail, from 2015 to 2017. What you change here is gone when you reload. <Link to="/app">Use your own messages</Link></p>}
      <nav className="tabs" aria-label="Workspace">
        {tabs.map(([to, name]) => <Link key={to} to={base + to} aria-current={rest === to || (to === "" && signal) ? "page" : undefined}>{name}</Link>)}
      </nav>
      {page}
    </>
  );
}

class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    return this.state.broken ? <div className="narrow"><h1>This page stopped working</h1><p>Your messages are safe.</p><button onClick={() => location.reload()}>Reload</button></div> : this.props.children;
  }
}

function App() {
  const { pathname } = useLocation();
  const link = (to: string, name: string) => <Link to={to} aria-current={pathname.startsWith(to) ? "page" : undefined}>{name}</Link>;
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top"><div>
        <Link to="/" className="brand"><img src="/icon.svg" alt="" width="26" height="26" />SignalNote</Link>
        <nav aria-label="Site">{link("/example", "Example")}{link("/method", "How it works")}{link("/developers", "Developers")}{link("/app", "Workspace")}</nav></div>
      </header>
      <main id="main" tabIndex={-1}><Boundary key={pathname}><Page /></Boundary></main>
      <footer>
        <p>Made by Manisha Chakraborty</p>
        <p><a href="https://github.com/MChakrabartyy/SignalNote">Source on GitHub</a></p>
        <p>Example reviews from <a href="https://github.com/sealuzh/user_quality">a University of Zurich dataset</a>. Not connected to K-9 Mail.</p>
      </footer>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
