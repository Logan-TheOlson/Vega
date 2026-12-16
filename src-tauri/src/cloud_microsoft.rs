//! OneDrive's sign-in, through Microsoft's identity platform. Asks only for `Files.ReadWrite.AppFolder` (Vega sees just
//! its own folder, `Apps/Vega`, so no administrator has to approve it), `offline_access` (a sign-in that lasts) and
//! `User.Read` (to show which account is connected). The app registration is baked in at build time (see
//! docs/cloud-setup.md). It is a public client: there is no secret.

use crate::cloud::{client, post_form, Provider, Tokens};

const AUTH: &str = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
const TOKEN: &str = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const ME: &str = "https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName";
const SCOPE: &str = "Files.ReadWrite.AppFolder offline_access User.Read";
const CLIENT_ID: Option<&str> = option_env!("VEGA_MICROSOFT_CLIENT_ID");

pub struct Microsoft;

impl Provider for Microsoft {
    const ID: &'static str = "microsoft";
    // (the app registration accepts `http://localhost` on any port; Microsoft does not take the numeric address)
    const REDIRECT_HOST: &'static str = "localhost";

    fn auth_url(&self, redirect: &str, challenge: &str, state: &str) -> Option<String> {
        let id = CLIENT_ID.filter(|s| !s.is_empty())?;
        let q = url::form_urlencoded::Serializer::new(String::new()).extend_pairs([
            ("client_id", id), ("redirect_uri", redirect), ("response_type", "code"), ("response_mode", "query"), ("scope", SCOPE),
            ("code_challenge", challenge), ("code_challenge_method", "S256"), ("state", state), ("prompt", "select_account"),
        ]).finish();
        Some(format!("{AUTH}?{q}"))
    }

    async fn exchange(&self, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[
            ("client_id", CLIENT_ID.unwrap_or("")), ("scope", SCOPE), ("code", code), ("code_verifier", verifier),
            ("grant_type", "authorization_code"), ("redirect_uri", redirect),
        ]).await?;
        let get = |k: &str| v[k].as_str().map(str::to_string);
        Ok(Tokens { access: get("access_token").ok_or("Microsoft gave no access.")?, refresh: get("refresh_token").ok_or("Microsoft gave no lasting sign-in. Try again.")? })
    }

    async fn refresh(&self, refresh: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[("client_id", CLIENT_ID.unwrap_or("")), ("scope", SCOPE), ("refresh_token", refresh), ("grant_type", "refresh_token")])
            .await.map_err(|e| format!("{e} Your Microsoft sign-in may have ended: disconnect and connect again."))?;
        // (Microsoft replaces the refresh token each time; the old one soon stops working)
        Ok(Tokens { access: v["access_token"].as_str().ok_or("Microsoft gave no access.")?.to_string(), refresh: v["refresh_token"].as_str().unwrap_or(refresh).to_string() })
    }

    async fn account(&self, access: &str) -> Result<String, String> {
        let resp = client()?.get(ME).bearer_auth(access).send().await.map_err(|_| "Could not reach OneDrive. Are you online?")?;
        if !resp.status().is_success() { return Err(format!("OneDrive refused ({}).", resp.status().as_u16())); }
        let v: serde_json::Value = serde_json::from_slice(&resp.bytes().await.map_err(|_| "OneDrive did not answer.")?).map_err(|_| "OneDrive answered oddly.")?;
        v["mail"].as_str().or(v["userPrincipalName"].as_str()).map(str::to_string).ok_or_else(|| "OneDrive did not say who you are.".into())
    }
}
