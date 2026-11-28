//! Serial console (COMx / /dev/ttyUSBx) — e.g. a Cisco console cable at 9600 8N1.

use crate::connection::{ConnCmd, Connection};
use crate::telnet_conn::arm_login;
use pulseterm_core::model::{FlowControl, Parity, Session};
use serde::Serialize;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tokio::sync::mpsc;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortInfo {
    pub name: String,
    pub description: String,
}

pub fn list_ports() -> Vec<PortInfo> {
    let mut out: Vec<PortInfo> = serialport::available_ports()
        .unwrap_or_default()
        .into_iter()
        .map(|p| {
            let description = match p.port_type {
                serialport::SerialPortType::UsbPort(u) => {
                    let mut d = [u.manufacturer.unwrap_or_default(), u.product.unwrap_or_default()].join(" ").trim().to_owned();
                    if d.is_empty() {
                        d = format!("USB {:04x}:{:04x}", u.vid, u.pid);
                    }
                    d
                }
                serialport::SerialPortType::BluetoothPort => "Bluetooth".into(),
                serialport::SerialPortType::PciPort => "PCI".into(),
                serialport::SerialPortType::Unknown => String::new(),
            };
            PortInfo { name: p.port_name, description }
        })
        .collect();
    // Linux without udev: fall back to the usual device nodes.
    #[cfg(target_os = "linux")]
    if out.is_empty() {
        if let Ok(rd) = std::fs::read_dir("/dev") {
            for e in rd.flatten() {
                let n = e.file_name().to_string_lossy().into_owned();
                if n.starts_with("ttyUSB") || n.starts_with("ttyACM") {
                    out.push(PortInfo { name: format!("/dev/{n}"), description: String::new() });
                }
            }
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

fn open_port(s: &Session) -> Result<Box<dyn serialport::SerialPort>, String> {
    let c = s.serial;
    c.validate().map_err(|e| e.to_string())?;
    let data_bits = match c.data_bits {
        5 => serialport::DataBits::Five,
        6 => serialport::DataBits::Six,
        7 => serialport::DataBits::Seven,
        _ => serialport::DataBits::Eight,
    };
    let parity = match c.parity {
        Parity::None => serialport::Parity::None,
        Parity::Odd => serialport::Parity::Odd,
        Parity::Even => serialport::Parity::Even,
    };
    let stop_bits = if c.stop_bits == 2 { serialport::StopBits::Two } else { serialport::StopBits::One };
    let flow = match c.flow_control {
        FlowControl::None => serialport::FlowControl::None,
        FlowControl::Software => serialport::FlowControl::Software,
        FlowControl::Hardware => serialport::FlowControl::Hardware,
    };
    serialport::new(s.host.trim(), c.baud_rate)
        .data_bits(data_bits)
        .parity(parity)
        .stop_bits(stop_bits)
        .flow_control(flow)
        .timeout(Duration::from_millis(150))
        .open()
        .map_err(|e| format!("{}: {e}", s.host))
}

pub async fn run(app: AppHandle, conn: Arc<Connection>, s: Session, mut rx: mpsc::UnboundedReceiver<ConnCmd>) {
    let c = s.serial;
    conn.status("connecting", format!("Opening {} at {} baud…", s.host, c.baud_rate));
    let mut port = match open_port(&s) {
        Ok(p) => p,
        Err(e) => {
            conn.status("error", e.clone());
            conn.closed(e, false, None);
            return;
        }
    };
    let mut reader = match port.try_clone() {
        Ok(r) => r,
        Err(e) => {
            conn.closed(e.to_string(), false, None);
            return;
        }
    };
    arm_login(&app, &conn, &s);
    conn.status("connected", format!("{} {} {}{}{}", s.host, c.baud_rate, c.data_bits, parity_char(c.parity), c.stop_bits));

    // Blocking reader thread → async loop.
    let stop = Arc::new(AtomicBool::new(false));
    let (data_tx, mut data_rx) = mpsc::unbounded_channel::<Result<Vec<u8>, String>>();
    let stop2 = stop.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        while !stop2.load(Ordering::Relaxed) {
            match reader.read(&mut buf) {
                Ok(0) => {}
                Ok(n) => {
                    if data_tx.send(Ok(buf[..n].to_vec())).is_err() {
                        break;
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::TimedOut || e.kind() == std::io::ErrorKind::Interrupted => {}
                Err(e) => {
                    let _ = data_tx.send(Err(e.to_string()));
                    break;
                }
            }
        }
    });
    // Wake network devices so they print a prompt (avoid on servers/embedded/PLCs to prevent interrupting boot).
    if s.device_type.is_network() {
        let _ = port.write_all(b"\r");
        let _ = port.flush();
    }

    let (clean, reason) = loop {
        tokio::select! {
            d = data_rx.recv() => match d {
                Some(Ok(bytes)) => {
                    if let Some(reply) = conn.on_output(&bytes) {
                        if let Err(e) = port.write_all(reply.as_bytes()).and_then(|_| port.flush()) {
                            break (false, e.to_string());
                        }
                    }
                }
                Some(Err(e)) => break (false, format!("serial port error: {e}")),
                None => break (false, "serial reader stopped".into()),
            },
            cmd = rx.recv() => match cmd {
                Some(ConnCmd::Data(d)) => {
                    if let Err(e) = port.write_all(&d).and_then(|_| port.flush()) {
                        break (false, e.to_string());
                    }
                }
                Some(ConnCmd::Resize(..)) => {}
                Some(ConnCmd::Close) | None => break (true, "closed".into()),
            },
        }
    };
    stop.store(true, Ordering::Relaxed);
    if !clean {
        conn.status("error", reason.clone());
    }
    conn.closed(reason, clean, None);
}

fn parity_char(p: Parity) -> char {
    match p {
        Parity::None => 'N',
        Parity::Odd => 'O',
        Parity::Even => 'E',
    }
}
