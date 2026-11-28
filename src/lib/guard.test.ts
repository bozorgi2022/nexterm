import { describe, expect, it } from "vitest";
import { dangerOf, guardApplies, scanInput } from "./guard";

describe("danger rules", () => {
  it("flags destructive network and Linux commands", () => {
    for (const c of [
      "reload",
      "reload in 5",
      "write erase",
      "erase startup-config",
      "delete /force flash:old.bin",
      "format flash:",
      "no router ospf 1",
      "no vlan 10",
      "default interface Gi1/0/1",
      "shutdown",
      "shut",
      "clear ip bgp *",
      "crypto key zeroize rsa",
      "/system reboot",
      "/system reset-configuration",
      "sudo reboot",
      "rm -rf /var/www",
      "cd /tmp && rm -fr build ",
      "sudo mkfs.ext4 /dev/sdb1",
      "dd if=/dev/zero of=/dev/sda bs=1M",
      "iptables -F",
      "sudo systemctl stop sshd",
      "ip link set eth0 down",
    ]) {
      expect(dangerOf(c), c).not.toBeNull();
    }
  });

  it("leaves everyday commands alone", () => {
    for (const c of [
      "show running-config",
      "show interfaces status",
      "no shutdown",
      "show reload",
      "ping 8.8.8.8",
      "rm file.txt",
      "ls -la",
      "systemctl status sshd",
      "interface Gi1/0/1",
      "description shutdown-window",
      "/interface print",
      "shutdown -c",
    ]) {
      expect(dangerOf(c), c).toBeNull();
    }
  });
});

describe("scanInput", () => {
  it("holds the Enter of a dangerous line, keeping typed text and the rest", () => {
    expect(scanInput("", "reload\r")).toEqual({ safe: "reload", rest: "\r", line: "reload", label: "Reboot / power off" });
    // Typed character by character: the line is tracked by the caller.
    expect(scanInput("reloa", "d")).toBeNull();
    expect(scanInput("reload", "\r")?.safe).toBe("");
    // Multi-line paste / macro: the first safe line passes, the dangerous one is held.
    const h = scanInput("", "conf t\rinterface Gi1/0/1\rshutdown\rend\r")!;
    expect(h.safe).toBe("conf t\rinterface Gi1/0/1\rshutdown");
    expect(h.rest).toBe("\rend\r");
    expect(h.line).toBe("shutdown");
  });

  it("follows backspace / Ctrl+U / Ctrl+C and ignores recalled history", () => {
    expect(scanInput("", "reboot\x7fs\r")).toBeNull(); // edited into "reboos"
    expect(scanInput("", "rebooX\x7ft\r")?.line).toBe("reboot"); // edited into "reboot"
    expect(scanInput("", "reboot\x15ls\r")).toBeNull();
    expect(scanInput("", "\x1b[A\r")).toBeNull();
    expect(scanInput("", "reboo\x7f\x7f\x7f\x7f\x7f\x7freboot\r")?.line).toBe("reboot");
  });

  it("applies per mode", () => {
    expect(guardApplies("off", 5, true)).toBe(false);
    expect(guardApplies("always", 1, false)).toBe(true);
    expect(guardApplies("multiexec", 1, true)).toBe(false);
    expect(guardApplies("multiexec", 3, true)).toBe(true);
    expect(guardApplies("multiexec", 3, false)).toBe(false);
  });
});
