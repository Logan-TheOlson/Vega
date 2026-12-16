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
