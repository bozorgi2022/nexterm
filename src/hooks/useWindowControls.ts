import { useEffect, useState } from "react";
import { api } from "../lib/ipc";

/** Shared Tauri window chrome state and controls for all 6 UI layouts. */
export function useWindowControls() {
  const [fullscreen, setFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(true);

  useEffect(() => {
    void api.isFullscreen().then(setFullscreen);
    void api.isWindowMaximized().then(setIsMaximized);
    const handleResize = () => {
      void api.isWindowMaximized().then(setIsMaximized);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const toggleFs = async () => {
    await api.setFullscreen(!fullscreen);
    setFullscreen(await api.isFullscreen());
  };

  const handleToggleMaximize = async () => {
    const max = await api.toggleMaximizeWindow();
    setIsMaximized(max);
  };

  return {
    fullscreen,
    isMaximized,
    toggleFs,
    handleToggleMaximize,
    minimizeWindow: () => api.minimizeWindow(),
    closeWindow: () => api.closeCurrentWindow(),
  };
}
