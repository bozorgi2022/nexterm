//! TCP reachability probe used for the sidebar online/offline indicator.

use futures::stream::{self, StreamExt};
use serde::Deserialize;
use std::collections::HashMap;
use std::time::Duration;
use tokio::net::TcpStream;

#[derive(Debug, Deserialize)]
pub struct ProbeTarget {
    pub id: String,
    pub host: String,
    pub port: u16,
}

pub async fn probe_all(targets: Vec<ProbeTarget>, timeout_ms: u64) -> HashMap<String, bool> {
    stream::iter(targets)
        .map(|t| async move {
            let ok = tokio::time::timeout(Duration::from_millis(timeout_ms), TcpStream::connect((t.host.as_str(), t.port)))
                .await
                .map(|r| r.is_ok())
                .unwrap_or(false);
            (t.id, ok)
        })
        .buffer_unordered(64)
        .collect()
        .await
}
