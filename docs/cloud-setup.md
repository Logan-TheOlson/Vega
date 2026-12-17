# Cloud sign-in setup

Vega signs in to a drive with an app registration you create once. It is free and takes about 15 minutes. The client ID is public by design (the sign-in uses PKCE), so it is baked into the build, not entered by users.

## Google Drive

1. In the [Google Cloud Console](https://console.cloud.google.com/) create a project. No billing is needed.
2. APIs & Services → Library → enable **Google Drive API**.
3. APIs & Services → OAuth consent screen: user type External, add the scope `.../auth/drive.file` (the only one Vega asks for; it is non-sensitive, so no app verification review).
4. Set the app's publishing status to **In production**. While it is in "Testing", refresh tokens expire after 7 days and only listed test users can sign in.
5. Credentials → Create credentials → OAuth client ID → type **Desktop app**.
6. Build Vega with the client's values in the environment:

```bash
VEGA_GOOGLE_CLIENT_ID=… VEGA_GOOGLE_CLIENT_SECRET=… npm run tauri build
```

Google asks for the client secret even for desktop apps; it is not a secret. Without these variables the build still works, and Settings → Cloud accounts shows the Connect button disabled.

## OneDrive

1. Sign in to [entra.microsoft.com](https://entra.microsoft.com) with a Microsoft account. A personal account may first ask you to create a free directory; no card is needed.
2. Identity → Applications → App registrations → **New registration**. Name it `Vega`. For supported account types choose the one that includes **personal Microsoft accounts**.
3. Under Redirect URI choose platform **Mobile and desktop applications** and enter `http://localhost`. Any port is then accepted.
4. Authentication → make sure **Allow public client flows** is **Yes**.
5. API permissions → Add → Microsoft Graph → Delegated: `Files.ReadWrite.AppFolder`, `offline_access`, `User.Read`. None needs administrator consent. Vega then sees only its own `Apps/Vega` folder in OneDrive.
6. Copy the **Application (client) ID** from Overview. There is no secret. Build with:

```bash
VEGA_MICROSOFT_CLIENT_ID=… npm run tauri build
```

Without the variable the build still works, and Settings → Cloud accounts shows the Connect button disabled.

## Dropbox

1. In the [Dropbox App Console](https://www.dropbox.com/developers/apps) choose **Create app** → **Scoped access** → **App folder**, and name it `Vega`. (The folder in users' Dropbox is `Apps/<that name>`.)
2. Permissions tab: tick `account_info.read`, `files.metadata.write`, `files.metadata.read`, `files.content.write`, `files.content.read`, then **Submit**.
3. Settings tab: under Redirect URIs add exactly `http://127.0.0.1:53682` (Dropbox matches the address exactly, so Vega always uses this port for Dropbox). Copy the **App key**. There is no secret in use: the sign-in uses PKCE.
4. Build with:

```bash
VEGA_DROPBOX_CLIENT_ID=… npm run tauri build
```

Until the app is approved for production, only the first 50 users can connect it; apply from the Settings tab when it is ready for others.

## WebDAV

Nothing to register. People enter their server's folder address, user name and password in Settings → Cloud accounts.

In fish, put `env` before the variables: `env VEGA_MICROSOFT_CLIENT_ID=… npm run dev:sandbox`.
