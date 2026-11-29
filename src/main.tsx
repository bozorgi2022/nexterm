import ReactDOM from "react-dom/client";

// Core Persian fonts
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/vazirmatn/700.css";
import "shabnam-font/dist/font-face.css";
import "sahel-font/dist/font-face.css";
import "samim-font/dist/font-face.css";

// Core English & Monospace fonts
import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "@fontsource/fira-code/400.css";
import "@fontsource/fira-code/600.css";
import "@fontsource/cascadia-code/400.css";
import "@fontsource/cascadia-code/600.css";
import "@fontsource/source-code-pro/400.css";
import "@fontsource/source-code-pro/600.css";
import "@fontsource/space-mono/400.css";
import "@fontsource/space-mono/700.css";
import "@fontsource/inconsolata/400.css";
import "@fontsource/inconsolata/700.css";
import "@fontsource/ubuntu-mono/400.css";
import "@fontsource/ubuntu-mono/700.css";

import "@xterm/xterm/css/xterm.css";
import "./index.css";
import App from "./App";

// No React.StrictMode: its double-mounted effects would open every SSH connection twice in dev.
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
