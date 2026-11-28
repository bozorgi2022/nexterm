import { describe, expect, it } from "vitest";
import { createHighlighter } from "./highlight";

const strip = (s: string) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");

describe("highlighter", () => {
  it("colors IPs, states and interfaces without changing the text", () => {
    const h = createHighlighter();
    const input = "GigabitEthernet1/0/1   10.0.0.1  YES up  down\r\n";
    const out = h.process(input);
    expect(strip(out)).toBe(input);
    expect(out).toContain("\x1b[96m10.0.0.1\x1b[39;22m");
    expect(out).toContain("\x1b[94mGigabitEthernet1/0/1");
    expect(out).toContain("\x1b[32mup\x1b[39;22m");
    expect(out).toContain("\x1b[31mdown\x1b[39;22m");
  });

  it("highlights errors in bold red, prefers first rule on overlap", () => {
    const out = createHighlighter().process("% Invalid input detected at '^' marker.");
    expect(out.startsWith("\x1b[1;31m% Invalid input")).toBe(true);
  });

  it("leaves remote-colored text alone", () => {
    const h = createHighlighter();
    const out = h.process("\x1b[32mup 10.1.1.1\x1b[0m then 10.2.2.2");
    expect(out).toContain("\x1b[32mup 10.1.1.1\x1b[0m");
    expect(out).toContain("\x1b[96m10.2.2.2");
  });

  it("does nothing on the alternate screen", () => {
    const h = createHighlighter();
    const out = h.process("\x1b[?1049hdown 10.0.0.1\x1b[?1049l up");
    expect(out).toBe("\x1b[?1049hdown 10.0.0.1\x1b[?1049l \x1b[32mup\x1b[39;22m");
  });

  it("buffers escape sequences split across chunks", () => {
    const h = createHighlighter();
    const a = h.process("abc\x1b[3");
    const b = h.process("1mred\x1b[0m");
    expect(a).toBe("abc");
    expect(b).toBe("\x1b[31mred\x1b[0m");
  });

  it("does not match inside words or invalid IPs", () => {
    const out = createHighlighter().process("startup 999.1.1.1 backup");
    expect(out).toBe("startup 999.1.1.1 backup");
  });

  it("passes OSC titles through", () => {
    const out = createHighlighter().process("\x1b]0;user@host: ~\x07$ ");
    expect(out).toBe("\x1b]0;user@host: ~\x07$ ");
  });
});
