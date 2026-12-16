//! Google Drive's sign-in. Asks only for `drive.file`: Vega sees just the files it made itself, which also keeps the
//! app out of Google's verification review. The app registration is baked in at build time (see docs/cloud-setup.md).

use crate::cloud::{client, post_form, Provider, Tokens};

const AUTH: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const REVOKE: &str = "https://oauth2.googleapis.com/revoke";
const ABOUT: &str = "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)";
/// An app registration for Google's "Desktop app" type. Its secret is not secret (Google asks for it anyway).
const CLIENT_ID: Option<&str> = option_env!("VEGA_GOOGLE_CLIENT_ID");
const CLIENT_SECRET: Option<&str> = option_env!("VEGA_GOOGLE_CLIENT_SECRET");

pub struct Google;

impl Provider for Google {
    const ID: &'static str = "google";

    fn auth_url(&self, redirect: &str, challenge: &str, state: &str) -> Option<String> {
        let id = CLIENT_ID.filter(|s| !s.is_empty())?;
        let q = url::form_urlencoded::Serializer::new(String::new()).extend_pairs([
            ("client_id", id), ("redirect_uri", redirect), ("response_type", "code"), ("scope", "https://www.googleapis.com/auth/drive.file"),
            ("code_challenge", challenge), ("code_challenge_method", "S256"), ("state", state),
            // (without these Google hands out no refresh token after the first sign-in)
            ("access_type", "offline"), ("prompt", "consent"),
        ]).finish();
        Some(format!("{AUTH}?{q}"))
    }

    async fn exchange(&self, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[
            ("client_id", CLIENT_ID.unwrap_or("")), ("client_secret", CLIENT_SECRET.unwrap_or("")), ("code", code),
            ("code_verifier", verifier), ("grant_type", "authorization_code"), ("redirect_uri", redirect),
        ]).await?;
        let get = |k: &str| v[k].as_str().map(str::to_string);
        Ok(Tokens { access: get("access_token").ok_or("Google gave no access.")?, refresh: get("refresh_token").ok_or("Google gave no lasting sign-in. Try again.")? })
    }

    async fn account(&self, access: &str) -> Result<String, String> {
        let resp = client()?.get(ABOUT).bearer_auth(access).send().await.map_err(|_| "Could not reach Google Drive.")?;
        if !resp.status().is_success() { return Err(format!("Google Drive refused ({}).", resp.status().as_u16())); }
        let v: serde_json::Value = serde_json::from_slice(&resp.bytes().await.map_err(|_| "Google Drive did not answer.")?).map_err(|_| "Google Drive answered oddly.")?;
        v["user"]["emailAddress"].as_str().map(str::to_string).ok_or_else(|| "Google Drive did not say who you are.".into())
    }

    async fn revoke(&self, refresh: &str) { let _ = post_form(REVOKE, &[("token", refresh)]).await; }
}
