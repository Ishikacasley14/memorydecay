# Deploy to Serverpod Cloud (Windows)

Written from the official Serverpod 4.2 documentation as of 23 December 2026:
[Cloud tool setup](https://docs.serverpod.dev/cloud/getting-started/installation),
[launch](https://docs.serverpod.dev/cloud/getting-started/launch),
[plans](https://docs.serverpod.dev/cloud/concepts/plans-and-billing).

**Cost.** Your first Starter project has a one-month free trial and needs no card until the trial ends. If you add no billing details, the project is suspended at that point. Choose **Starter**: a Growth project asks for a card straight away.

## 1. Install the tools (once)

You need the Dart SDK and the Serverpod Cloud command-line tool. You don't need Flutter: only Serverpod's code generator uses it, and the generated code is already in this project.

1. In PowerShell:

   ```powershell
   winget install --id=Google.DartSDK -e
   ```

2. Close PowerShell, open it again, then run:

   ```powershell
   dart --version
   dart install serverpod_cloud_cli
   [Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$env:LOCALAPPDATA\Dart\install\bin", "User")
   ```

   Dart must be 3.12.2 or later.

3. Close and reopen PowerShell once more, then check:

   ```powershell
   scloud version
   ```

## 2. Run it on your computer first

```powershell
cd path\to\memorydecay
dart pub get
cd memorydecay_server
dart run bin/main.dart
```

Open http://localhost:8082 and try a quiz. Press Ctrl+C to stop.

## 3. Create an account and sign in

1. Sign up at https://console.serverpod.dev/auth/signup.
2. Back in PowerShell:

   ```powershell
   scloud auth login
   ```

   Your browser opens so you can approve the sign-in. Never share the token it creates.

## 4. Launch: this makes the app public

From the `memorydecay_server` folder:

```powershell
scloud launch --no-pre-deploy-scripts
```

`--no-pre-deploy-scripts` skips the code generator, which this project doesn't need because it has no endpoints or database.

| It asks | Answer |
| --- | --- |
| Create a new project in the browser? | Yes |
| Project ID | `memorydecay`, or another name if it is taken: 6 to 32 lowercase letters, numbers or hyphens. It becomes your web address. |
| Database | Off. The app doesn't use one. |
| Plan | Starter, with the free trial |
| Passwords to copy | None |

Wait for "Rollout successful". Your address is `https://<project-id>.serverpod.space`.

## 5. Check the live site

From the main `memorydecay` folder:

```powershell
npm install
$env:BROWSER_CHANNEL = "chrome"
$env:BASE_URL = "https://<project-id>.serverpod.space"
npm run test:e2e
```

Then open the address in a private window and on your phone. A private window proves that it works without your login.

## Later changes

```powershell
cd memorydecay_server
scloud deploy
```

## Good to know

- **Slow first visit.** On Starter, the server sleeps after about 5 minutes without visitors and takes roughly 4 to 6 seconds to wake. The app lets Serverpod's CDN keep copies for a day, which should hide most of this. Open the site a minute before you present anyway.
- **Page not found after deploying.** Run `scloud deploy --wet-run --show-files` and check that `web/app/index.html` is listed. Serverpod's template tells Git to ignore `web/app`, and ignored files are not uploaded. That line has been removed from `memorydecay_server/.gitignore`; don't add it back.
- **Something else failed.** `scloud log` shows the server's messages.
