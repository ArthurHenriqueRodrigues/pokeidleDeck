//! What the deck does inside the game pages: ULTRA and reduced motion.

use crate::{
    accounts,
    deck::{self, Deck},
    webkit,
};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Webview};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use uuid::Uuid;

pub const MOTION_JS: &str = include_str!("../scripts/motion.js");
const EVAL_TIMEOUT: Duration = Duration::from_secs(10);

// Modo ULTRA Economia do jogo ("ULTRA Battery Saver"): a escolha fica no localStorage ("cfg-ultra") e o
// jogo acende a classe "modo-ultra" no <html> quando entra com ela ligada. Liga pelo mesmo caminho do
// jogador (Configurações → interruptor do ULTRA) e desliga pelo "Voltar ao jogo" da caixa. Fora do jogo,
// ou com a conta ainda sem equipe, só fica a escolha: o próprio jogo liga ao entrar.
const SET_ULTRA_JS: &str = "const on = ON;\n\
    const ultra = () => document.documentElement.classList.contains('modo-ultra');\n\
    if (!on) { document.querySelector('#ultra-sair')?.click(); localStorage.setItem('cfg-ultra', '0'); return !ultra(); }\n\
    if (ultra()) return true;\n\
    const app = document.querySelector('#app');\n\
    if (!app || app.classList.contains('hidden') || localStorage.getItem('cfg-ultra') === '1') { localStorage.setItem('cfg-ultra', '1'); return true; }\n\
    document.querySelector('#btn-config')?.click(); document.querySelector('#cfg-ultra')?.click();\n\
    return ultra();";

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
/// "ligado" (na tela), "escolhido" (liga ao entrar no jogo), "normal" ou "fora" (fora do jogo).
pub const ULTRA_STATE_JS: &str = "return document.documentElement.classList.contains('modo-ultra') ? 'ligado'\n\
    : localStorage.getItem('cfg-ultra') === '1' ? 'escolhido'\n\
    : document.querySelector('#app:not(.hidden)') ? 'normal' : 'fora';";

fn game_webviews(app: &AppHandle) -> Vec<(Uuid, String, Webview)> {
    app.state::<Deck>()
        .accounts()
        .into_iter()
        .filter(|a| !a.off)
        .filter_map(|a| app.get_webview(&accounts::label(&a.id)).map(|w| (a.id, a.name, w)))
        .collect()
}

fn on_game(webview: &Webview) -> bool {
    webview.url().is_ok_and(|u| u.host_str() == Some("pokeidle.io"))
}

/// A página do jogo terminou de carregar (inclusive quando o próprio jogo recarrega numa versão nova):
/// ela começa sem nada do deck, então tudo volta.
pub fn on_game_loaded(app: &AppHandle, id: Uuid) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Some(webview) = app.get_webview(&accounts::label(&id)) else { return };
        let (ultra, reduce_motion) = app.state::<Deck>().read(|c| (c.ultra, c.reduce_motion));
        let _ = webkit::call_async(&webview, &motion_script(reduce_motion), EVAL_TIMEOUT).await;
        if ultra {
            let _ = webkit::call_async(&webview, &SET_ULTRA_JS.replace("ON", "true"), EVAL_TIMEOUT).await;
        }
    });
}

fn motion_script(reduce: bool) -> String {
    format!("return window.__deckMotion ? window.__deckMotion.set({reduce}) : null;")
}

pub fn set_reduce_motion(app: &AppHandle, reduce: bool) {
    app.state::<Deck>().update(|c| c.reduce_motion = reduce);
    deck::refresh(app);
    for (_, _, webview) in game_webviews(app) {
        tauri::async_runtime::spawn(async move {
            let _ = webkit::call_async(&webview, &motion_script(reduce), EVAL_TIMEOUT).await;
        });
    }
}

pub fn set_ultra(app: &AppHandle, on: bool) {
    app.state::<Deck>().update(|c| c.ultra = on);
    deck::refresh(app);
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let script = SET_ULTRA_JS.replace("ON", if on { "true" } else { "false" });
        let mut failed = Vec::new();
        for (_, name, webview) in game_webviews(&app) {
            if !on_game(&webview) {
                continue;
            }
            let ok = webkit::call_async(&webview, &script, EVAL_TIMEOUT).await.as_deref() == Ok("true");
            if !ok {
                failed.push(name);
            }
        }
        if !failed.is_empty() {
            app.dialog()
                .message(format!(
                    "Não consegui {} o ULTRA em: {}.\n\nO deck usa o interruptor do próprio jogo (Configurações → \
                     Desempenho → Modo ULTRA Economia): recarregue a conta e tente de novo, ou ligue por lá.",
                    if on { "ligar" } else { "desligar" },
                    failed.join(", ")
                ))
                .title("ULTRA")
                .kind(MessageDialogKind::Warning)
                .show(|_| {});
        }
    });
}

/// Um aviso rápido no cabeçalho da conta (some sozinho).
pub fn note(app: &AppHandle, id: Uuid, text: String) {
    let _ = app.emit_to("deck", "note", serde_json::json!({ "id": id, "text": text }));
}
