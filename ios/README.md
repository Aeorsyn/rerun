# RERUN — iOS Package

## Option 1: Instant iPhone/iPad Install (No Mac / No Xcode!)
Serve the `ios-pwa/` folder over HTTPS or local Wi-Fi (or open `rerun-standalone.html` hosted on GitHub Pages / Netlify / `python3 -m http.server 8080`):
1. Open the URL in **Safari** on your iPhone/iPad.
2. Tap **Share** → **Add to Home Screen**.
3. Launch **RERUN** from your Home Screen — runs fullscreen with no Safari bars, offline-cached, and with native touch/PS5 DualSense support!

## Option 2: Sideload Native `.ipa` (via GitHub Actions macOS Runner)
1. Go to the **Actions** tab on GitHub (`Aeorsyn/rerun`) → **Build iOS IPA** → **Run workflow** (also runs automatically on `main` pushes).
2. Download the **`RERUN-ios-unsigned.ipa`** artifact.
3. Install on iPhone/iPad via **AltStore**, **SideStore**, **Sideloadly**, or **TrollStore** (or sign with your Apple Developer certificate).

## Option 3: Build Locally on a Mac with Xcode
```bash
cd ios
brew install xcodegen
xcodegen generate
open RERUN.xcodeproj
```
Select your iPhone/iPad and hit **Run (⌘R)** (enable Automatic Signing with your Apple ID under Signing & Capabilities).
