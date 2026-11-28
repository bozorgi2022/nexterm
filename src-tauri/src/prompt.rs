//! Ask the UI a question (host key confirmation, keyboard-interactive, password)
//! and await the answer delivered through the `prompt_respond` command.

use crate::state::{AppState, PromptAnswer};
use serde_json::Value;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;

const PROMPT_TIMEOUT: Duration = Duration::from_secs(300);

pub async fn ask(app: &AppHandle, event: &str, mut payload: Value) -> PromptAnswer {
    let id = pulseterm_core::new_id();
    let (tx, rx) = oneshot::channel();
    app.state::<AppState>().prompts.lock().unwrap().insert(id.clone(), tx);
    if let Value::Object(m) = &mut payload {
        m.insert("id".into(), Value::String(id.clone()));
    }
    if app.emit(event, payload).is_err() {
        app.state::<AppState>().prompts.lock().unwrap().remove(&id);
        return PromptAnswer::default();
    }
    match tokio::time::timeout(PROMPT_TIMEOUT, rx).await {
        Ok(Ok(answer)) => answer,
        _ => {
            app.state::<AppState>().prompts.lock().unwrap().remove(&id);
            PromptAnswer::default()
        }
    }
}

pub fn respond(app: &AppHandle, id: &str, answer: PromptAnswer) -> bool {
    let tx = app.state::<AppState>().prompts.lock().unwrap().remove(id);
    match tx {
        Some(tx) => tx.send(answer).is_ok(),
        None => false,
    }
}
