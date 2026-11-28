import ReactDOM from "react-dom/client";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "@xterm/xterm/css/xterm.css";
import "./index.css";
import App from "./App";

// No React.StrictMode: its double-mounted effects would open every SSH connection twice in dev.
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
