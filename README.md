# Monitor Tune

Tunes a monitor using your phone's camera. It adjusts the monitor while your phone watches, tells you about the few settings it can't reach, then builds a colour profile for Windows to load.

## Start it

You need Windows, Node 20 or later, and Edge or Chrome. In a terminal in this folder, install it once:

```powershell
npm install
```

Then, each time you want to use it:

```powershell
npm start
```

1. A full-screen window opens on the monitor. Scan the code with your phone, on the same Wi-Fi/network as the PC.
2. The phone warns that the connection isn't private. That's expected: the app makes its own certificate, because phones only allow the camera on a secure page. Choose the option to continue (iPhone: Show Details › visit this website. Android: Advanced › Proceed), then tap **Start camera** and allow it.
3. Follow the six steps on either screen: the phone shows the same instructions, readings and progress as the PC.

### Placing the phone

Turn it sideways, about 50 cm from the screen and facing it straight on, leaning on something solid. Dim the room. All four corner marks should be in the picture, as large as they'll go.

The app checks every frame for position, tilt, movement, focus, brightness and reflections, and tells you what to fix. Measuring waits until it's happy. If the phone gets knocked or loses focus part-way, it pauses and then takes that reading again. Tap the picture on the phone to refocus.

Close other calibration tools first (TruHu, DisplayCAL, f.lux). They can overwrite the correction.

Stop the app with Ctrl+C.

## Which monitors

Any monitor on a Windows PC. The app asks each one who made it, how wide its colour range is and which settings the PC may change, then works with what it finds.

| Monitor | Menu names shown | What the app can change |
| --- | --- | --- |
| ROG Swift PG27UCDM | Its own | Brightness, contrast, red, green, blue, saturation, gamma |
| The ranges below | From a manual for that range. The app says so if it wasn't written for your exact model | Brightness, and red, green and blue where that's safe |
| Everything else | Plain words, such as "Picture mode" | The same |

| Make | Ranges with their own menu names |
| --- | --- |
| Acer | Predator X27U, X32, X34 (S, GS, V and X), X39, X45, XB273U and XB283K; Nitro VG270, VG271, XV271, XV272, XV273K, XV275 and XV282K; XZ322QU, EI242QR, KC242Y, B247Y, CB271 and BR277 |
| AOC | 24G2, 27G2, Q27G2S and CU34G2XP; 24G4, 27G4 and Q27G4, with and without the X; Q27G3XMN; Q2790PQ; AGON AG276QZD |
| ASUS | ROG Swift and Strix OLED; ROG Swift PG279QM; ROG Strix XG27AQ, AQV, AQMR, UQR, ACS, ACG, UCS and WCS; TUF VG27AQ, VG27BQ, VG27WQ, VG259Q, VG279Q and models ending in a number and letter, such as VG27AQ3A; VG249Q and VG278Q; ProArt PA models ending in V; VA24DQ, VA24EHE, VA27DQ and VA27VQSE |
| BenQ | PD from 2020 on, and PD2700U; MOBIUZ EX2510, EX2710, EX3210 and EX3410; EX2780Q; EW2480, EW2780, EW2790, EW3270U, EW3280U and EW3290; EL2870U; GW2280 to GW2780; GL2480 to GL2780; MA270 and MA320 |
| Cooler Master | Tempest GP2711 |
| Corsair | XENEON 27QHD240 OLED and 32UHD144 |
| Dell | Alienware and UltraSharp with 22 or later in the number, such as U2722D; U2520D, U3219Q, U3421WE, U4320Q and U4919DW; P2219H to P2719H, with or without a C; P2720DC, P2422HE, P2722HE, P3421W, P2423, P2723 and P3223; S2421HN, S2721HN, S2721D, S2721DS, S2721DGF, S2722DC, S2722QC, S3221QS, S3222DGM and S3422DWG; G2724D and G3223Q |
| EIZO | ColorEdge CS2420, CS2731 and CS2740; FlexScan EV2451, EV2456, EV2457, EV2460, EV2480, EV2485, EV2490, EV2495, EV2780, EV2781, EV2785, EV2795 and EV3285 |
| Gigabyte | AORUS FO27Q3, FO32U2, FO48U, FI27Q, FI32U, FV43U and CV27Q; M27Q, M28U, M32Q, M32U and M34WQ; G27Q, G27F and G24F 2 |
| HP | OMEN 27u, 27k and 27qs |
| iiyama | G-Master 2470 and 2770 |
| Lenovo | Legion R models ending in -30; ThinkVision P and T 24 and 27-inch models ending in -30; T27h-20, P27h-20, P27q-20, T34w-20 and P34w-20 |
| LG | UltraGear from about 2020 on |
| MSI | QD-OLED; MAG 274, 275, 322 and 323; Optix G241, G271, G24C4, G27C4, G27C5, G27CQ4, G32C4 and G32CQ4 |
| Philips | Evnia; Momentum 279M1RV and 329M1RV; 279P1, 329P1 and B8Q; 243B1, 345B1C and 346B1C; 241V8, 242V8 and most E1; 246E8F and 276E8F |
| Samsung | Odyssey OLED G6, G8 and G9; Odyssey Neo G9 57-inch; Smart Monitors; Odyssey G5, G7 and G9 from 2020 and 2021; Odyssey G40B, G50A and G52A; CHG70, CHG90, CRG9, C24RG50 and C27/C32JG5; S24A600, S27A600, S27A800 and S34A650; T35F and T45F; U28R55, U32J59, U32R59, S34J55, C27/C32R50 and the F39 curved models; ViewFinity S80PB |
| Sony | INZONE M9 and M10S |
| ViewSonic | VP from 2019 on, VP2458 and VP2768-4K; XG2405 and XG2431; XG272-2K-OLED; VX27 models with a 2K or QHD name; VX3211-4K and VX3276 |

Some monitors report a name that covers many different menus, such as "LG ULTRAWIDE" or "ZOWIE XL LCD". The app uses plain words for those, because a wrong name is worse than none.

- **Only the PG27UCDM's controls have been checked on a real one.** The rest has been rehearsed with pretend monitors, including ones that lock their settings or report them wrongly.
- **If the app can't reach a monitor's settings**, look for a DDC/CI switch in its menu. Without it, the app tells you what to set and you do it by hand.
- **In a monitor's sRGB mode the app usually leaves red, green and blue alone** and corrects white in software. On many makes, changing them would quietly leave sRGB mode.
- **The colour step needs a monitor with a wide colour range and an sRGB mode.** On a standard sRGB monitor there's nothing to learn true colours from, so it's skipped. White and greys are still corrected.

To add names for another monitor, see [CONTRIBUTING.md](CONTRIBUTING.md). Everything works without them.

## What it does

| Step | What happens |
| --- | --- |
| Get ready | Lists the menu options to set. The app sets the ones it can when you continue (gamma, saturation and contrast on the PG27UCDM); you tick off the rest. |
| White | Compares the monitor's white with your other monitor, or with a phone, tablet or laptop screen, and adjusts brightness, red, green and blue until they match. Your eye makes the final call. |
| Greys | Compares solid greys with fine pixel patterns whose brightness is known, changes the monitor's Gamma if that gets closer, and works out the correction. Takes about a minute, or two if Gamma changes. |
| Colours | Checks red, green, blue, cyan, magenta, yellow and skin. Adjusts Saturation where it can, and says which single colour to turn if one is off. |
| Result | Shows before and after. **Keep this correction** saves an ICC profile to `profiles/` and makes it the monitor's default. |

To make the changes yourself, choose **I'll do it myself** under Get ready.

### Why the colour step switches modes

You switch the monitor to its full colour range and back to sRGB once, in its own menu. On the PG27UCDM that's **Display Color Space**, Wide Gamut then sRGB. At full range the panel shows its own pure red, green and blue, whose exact colours the monitor reports. The app mixes those into correct sRGB colours and remembers how your phone sees them. Back in sRGB mode, the monitor's own colours should look identical.

On most other monitors those are two separate picture modes, which can differ in white and brightness as well. The app allows for that, so there it only points out larger colour errors.

Six-axis Saturation has to be at its defaults while the app learns. Otherwise it learns your changed colours as the true ones and can't see the difference. If you've followed its Six-axis advice before, reset those first when you run it again.

## Putting things back

- **Put back what I had** restores the old profile, curves, and the brightness, contrast, colour temperature, red/green/blue, saturation and gamma settings. It can only restore settings the monitor lets it read. The ones you changed by hand, such as picture mode, stay as you set them.
- Cancelling, closing the window or pressing Ctrl+C part-way restores the curves. If the app is killed, it restores them the next time it starts. Menu settings only go back when you use the button.
- To remove a kept profile by hand, open Colour Management in Windows, pick the monitor and remove the "Monitor Tune …" entry.

## How far to trust it

A phone camera can't measure exact colour. The app never asks it to: every reading compares two areas in the same picture and adjusts until they match.

- Greys and gamma don't depend on the camera's accuracy, so this is the most reliable part.
- White can only be as good as the screen you match it to. It makes two screens agree; it doesn't prove either is exactly 6500K.
- Colours are only as right as the red, green and blue the monitor reports for its panel. The colour step is for the everyday sRGB setup; for Photo and video the profile uses those reported values as they are.
- The app measures how much your phone's colour readings wander. It ignores errors that could be chance and marks them "Too close to call".
- It is for SDR. Turn HDR off while tuning.

For print or paid colour work, use a colorimeter.

## Privacy

Video never leaves the phone; it sends only average colours to the PC. The phone link works only on your network, contains a new random code each run, and stops working when the app stops.

`.data/` holds the private key for that link and your saved monitor settings. Git ignores it and `profiles/`; leave both out if you share this folder another way.

## Try it without a phone

```powershell
npm run demo
```

Then open http://localhost:4740 for a simulated monitor and camera, with buttons to move, tilt or blur the phone. It doesn't touch your real monitors.

Add a name to rehearse with a different monitor: `npm run demo -- lg`, `lcd` (wide-range LCD), `office` (sRGB only), `locked` (ignores colour changes) or `none` (no control from the PC).

## Tests

```powershell
npm test
```

## macOS

`lib/mac.js` and `mac/display-profile.swift` are a macOS version of the profile and curve parts. They have never been run on a Mac. On a Mac the app can't read or set the monitor's menu, so you type the values in.

## Options

- `PORT` (default 4600) and `LAN_PORT` (default 4643) change the ports.
- `node server.js --no-window` starts without opening the full-screen window.

## Licence and credit

Copyright 2026 Burns. Licensed under the [Apache License 2.0](LICENSE).

You can use, change, share and sell it, including inside other products. If you pass it on, changed or not, you must include the licence, keep the copyright notices, mark the files you changed, and carry the credit in [NOTICE](NOTICE) with it. The licence itself is what counts; this is only a summary.

`npm install` fetches `selfsigned`, `uqr` and the packages they need. Those keep their own licences (MIT, BSD, 0BSD and Apache 2.0).

Monitor and brand names belong to their owners and are used only to say which monitors the app works with. None of those companies made or endorsed it.
