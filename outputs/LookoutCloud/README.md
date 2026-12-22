# Lookout without the PC

`dist/` is a static site: `/` is the phone remote, `/tv/` is the TV page. The phone talks straight to the TV's own
remote API (`https://<tv>:7345`); the TV keeps an offline copy of `/tv/`. The PC is optional: when the
HomeReturn controller answers, the phone uses it, and either copy hands the TV over to the other (see HomeReturn/README.txt).

**Do not edit `dist/`.** It is generated from `../HomeReturn/tv.html` and `phone.html`:

    python walls.py        (only after a HomeReturn picture changes: gradients in the same colours)
    node build.cjs         (stops with an error if a line it replaces has changed in HomeReturn)
    node bench.cjs         (local test bench with a fake TV, http://localhost:4190/bench)
    node test.cjs          (end-to-end check, needs the bench running)
    node test-pc.cjs       (handover to and from a copy of the PC controller, needs the bench running)
    node test-sync.cjs     (offline pictures and wallpaper loops; needs no bench)
    node test-engine.cjs   (PC and hosted Wallpaper Engine controls with simulated recording and real video previews)
    npx wrangler pages deploy dist --project-name lookout-tv --branch main

The hosted remote exposes Wallpaper Engine under Settings → Wallpaper when the Windows controller is linked. Capture and preview run over the private PC connection. The public build does not include the user's saved scenes. The TV stores synced loops in IndexedDB for offline playback where supported.

- `phone-local.js` replaces the PC routes on the phone; `phone-setup.*` is TV pairing; `phone-settings.html` is the rest of the settings sheet; `icon.png` is the Home Screen icon.
- `tv-local.js` replaces the PC routes on the TV. Phone commands arrive as typed letters, read by `phoneKey` in tv.html.
- The pairing key and TV address stay in the phone's storage. Weather town and clock offset reach the TV in the URL
  fragment, which is not sent to the web host. The build stops if saved location or phone code ends up in a page.

The phone shows 1Waves in both layouts while the linked PC controller answers. Opening it loads the PC version on the TV. If the PC disconnects, the phone closes the 1Waves controls and hides both buttons.

To link an installed app separately, press 7 in Lookout on the TV. Enter the Phone Remote address from the dashboard in **Settings → PC connection** on the phone. The address includes a private code, so keep it on your home network. The Lookout shortcut checks the linked PC again before opening the offline TV page.

The offline TV page has no AI screen (5), 1Waves, PC stats, return to Lookout after Home, or HDMI buttons
(the phone can switch inputs).
The phone does not see screen changes made with the TV's own remote.

Opening the phone app while the TV is on Vizio Home opens Lookout (`autoOpen`). It leaves apps, HDMI and an off TV alone, and leaves it to the PC when the PC is on.
