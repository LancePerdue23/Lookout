LOOKOUT   /   TV launcher
Open Start Lookout.cmd in the project root on your Windows PC. The dashboard is at http://127.0.0.1:50690/ and its preview is at http://127.0.0.1:50690/preview. Reload the dashboard if an older version was already open.

Close the browser tab to leave Lookout in the Windows notification area. Double-click the Lookout TV controller icon to reopen the dashboard. Right-click for Open or Quit. Windows may put it under the hidden icons arrow.

Wallpaper Engine
Choose Appearance on the PC dashboard or Settings → Wallpaper on the hosted remote with the PC linked. Save & apply scene uses Wallpaper Engine’s first monitor and switches the TV to the result. You can follow the recording from either screen. Select an animated wallpaper and use Preview animation to watch its silent loop. On the TV, press 0 or press Up twice from Apps. If motion is disabled, turn on Animate full-screen wallpapers in Appearance and save your layout.

Wait for Saved on TV before shutting down the PC. If the offline copy is incomplete, keep the PC on and reopen Lookout on the TV to retry. Browser storage can be cleared or evicted.

Phone wallpaper library
Open Settings and expand Manage wallpapers in the hosted remote. Link the PC and open Lookout on the TV. Add photos accepts multiple pictures from your album and saves up to 12 stills under %LOCALAPPDATA%\SmartCastHomeReturn\gallery. Each is center-cropped to 1280 by 720. The last one becomes active. Select another from Wallpaper or tap its thumbnail. Remove deletes a library picture from the controller and syncs the change when Lookout next connects. Other phones may retain cached copies.

Save Wallpaper Engine scene records the wallpaper on the first monitor (scene, web or video) until it repeats, and saves a still with a silent loop. Wallpapers that never repeat are recorded for 40 seconds, and the end fades into the start. Wallpaper Engine opens it in a window far outside every monitor, out of reach of the mouse. Menus show the loop paused, so the colours match. Press 0 and the loop plays. The phone and TV show the recording's progress, and the phone marks each picture as animated or still. A wallpaper that is already saved is not recorded twice; remove it first. If recording fails, the workshop preview is saved as a still. Save Windows wallpaper reads the Windows background cache. Neither action captures open windows. Wait for Saved on TV before shutting down the PC. The TV stores local copies in browser storage, which can be cleared or evicted. Reopen the PC version to sync again. No personal pictures are included in the public build.

On your TV
Use Left and Right to select an app and OK to open. Down moves to the two HDMI ports. Up from Apps selects Wallpaper. Press OK, browse with the arrows, and press OK again to save or Back to cancel. Back outside the menu jumps to the first app.

Press 0 or tap Up twice from Apps for full-screen wallpaper. Press OK or Back to return. Press 1 to open the picker; a wallpaper loads only when you press OK on it. Each row has a small picture, drawn one at a time as the picker opens, and the wallpaper's name: the Wallpaper Engine title for saved scenes (read from project.json, kept in names.json in the gallery folder, so it survives unsubscribing), otherwise Desktop 1, Photo 1 or My photo. Messages such as Opening or Could not open show on a dark pill under the date. Number keys only work inside Lookout when forwarded by the TV. Received digits appear in the controller log. The clock follows the Windows PC and refreshes its time zone every 30 seconds.

Personalize
Pick up to six unique apps in the dashboard. Empty slots collapse. Choose the mountain lookout, moonlit sea, dark gradient, or your own picture. A new photo replaces your previous custom wallpaper. Save layout, then choose Open on TV. The photo is cropped to fill 1280 x 720 and stored locally. App shortcuts depend on your SmartCast region and subscriptions. They do not install apps.

Settings and pairing
Your launcher.json and custom.jpg live under %LOCALAPPDATA%\SmartCastHomeReturn alongside a separate Windows-protected pairing file. Do not share the protected file. The ZIP does not include pairing or personal settings.
First use
Try Lookout.cmd opens a temporary preview with Node.js 24 or later, without running setup. You can also choose Try without pairing on the dashboard. Choose Try on TV for a one-time address. Open it within five minutes on your trusted network. Close the PC tab or choose End trial to finish. The TV trial lasts at most 30 minutes. Apps, Watch, device commands, personal pictures and history are unavailable. The browser may keep its own history.

Samsung and LG setup (beta)
Choose Connect on the detected Samsung or LG TV, or select its brand and enter its address manually. Allow the browser request on the TV. If the browser does not open, enter the displayed address yourself. Enter the four digits shown in the TV browser to save a browser pairing. The TV may remember approval. Lookout discards the remote-control key. Native app, power, input and volume controls are unavailable in this mode.

VIZIO setup
Turn on your VIZIO TV on the same home network as the PC. Click Connect next to the TV name. Type the four digits displayed on the TV. Lookout saves the pairing and opens automatically. If discovery is blocked, expand Enter a TV address manually and use the IP in the TV's network settings. To add a phone, scan the QR code on Overview.

Other TVs with a web browser (beta)
Select the TV browser option, open the displayed local address on the TV and type the TV code on the PC within five minutes. Save the short address for later and allow cookies. Use a trusted home network. This mode uses local HTTP, depends on the PC and works with one paired browser and TV address at a time. If your TV address changes or the TV clears its cookies, forget the TV in Settings and reconnect. Watch depends on TV media support and Chrome or Edge on the PC. Use the TV remote for native apps, inputs and volume. Automatic Home return and PC-free operation are VIZIO features.

Later
Restart the controller on the same Windows account. It restores the TV address, device identity, certificate fingerprint, authorization token and Home settings. The PIN is never saved. The protected file is %LOCALAPPDATA%\SmartCastHomeReturn\pairing.dpapi and is outside this folder. Forget TV clears this local file. If the TV revokes paired devices, changes its certificate or changes address, check its IP, forget and pair again. A DHCP reservation can keep the TV address stable.

The controller watches for SMARTCAST 4/1 after another app. It can react to any return to Home, even without a physical press. The elapsed time is from first detecting Home until the launcher reports its script started, excluding remote processing, initial detection and final display. Vizio Home can still flash. This does not replace startup or launch automatically at Windows sign-in.

Switch off Return to Lookout to use the original Home screen. Switch it on and choose Open on TV to return. Stop controller exits and retains pairing. Closing the browser tab alone leaves the process running. Keep the PC awake on the same private network. The TV page uses PC port 4176. No firmware changes.


Recorded Wallpaper Engine wallpapers play their loop. Turn off Animate wallpapers in the PC dashboard, save the layout and choose Open on TV for a still wallpaper.
Tile transparency updates the TV and preview live and saves separately from the app layout. Higher percentages make the shared backgrounds clearer. Motion runs only in full-screen wallpaper mode to keep navigation responsive.

Recovery and performance
While Home Return is enabled, the controller checks for network recovery, resumes after confirmed standby on SmartCast Home and leaves HDMI and other active apps alone. It retries a failed Home launch once after confirming the TV is still on Home. Turn off Return to Lookout to stay on Vizio Home. Keep the Windows controller running and the TV IP stable.

Activity shows the latest arrow event to the next browser frame callback after navigation stops. This excludes remote transmission and screen scanout. App and HDMI acknowledgments measure the TV API response, not when the destination is ready. The idle frame interval is sampled separately.

Optional Windows startup
Open the localhost dashboard and enable Start with Windows. It remembers the network the PC is on at that moment (network.json in %LOCALAPPDATA%\SmartCastHomeReturn). At sign-in on another network the controller exits; with no network yet it waits. If you change Wi-Fi, clear the box and select it again. Clear the box to remove the current user's Lookout TV controller shortcut. The controller starts in the notification area (tray) with no window. Start Lookout.cmd opens the dashboard even when already paired. Double-click the tray icon to open it. Keep this installation and Node in their current locations. Turn the option off before moving the folder. This setting does not power on the TV.

Extra screens: dashboard (7), night clock (8) and Doom (Konami code)
Press 7 for the wall dashboard and 7 or Back to return. Press 8 for the dim night clock; Up and Down change its brightness, 8 or Back returns. Enter Up Up Down Down Left Right Left Right OK for Doom. In Doom: OK fires and selects, 0 uses, 4 and 6 strafe, Back opens the Doom menu, 9 exits.
For anyone editing these files: keep these parts when changing Lookout.
- tv.html: the block that starts with the comment "Extra screens" after Lookout's main script. It catches 7, 8, 9 and the Konami code in the capture phase, before Lookout's own key handler.
- server.cjs: hostStats(), weather(), wasm(), the 'stats' POST event, and the /0/doom.wasm, /preview/doom.wasm and /preview/stats routes.
- doom/doom.wasm: doom.wasm v0.1.0 from github.com/jacobenget/doom.wasm (GPL-2.0, Doom shareware episode built in).
- Weather location: %LOCALAPPDATA%\SmartCastHomeReturn\weather.json with {"place":"City, ST","lat":0,"lon":0}. Weather comes from api.open-meteo.com every 15 minutes. Without the file, the dashboard shows no weather.

Phone controller
----------------
Open http://<this PC>:4177/<code> on a phone on the same Wi-Fi. The code is in
%LOCALAPPDATA%\SmartCastHomeReturn\phone.json and the full address shows in the dashboard (7) footer.
Buttons act like the TV remote (screens, D-pad, OK, Back) launch the home apps, Apple TV+, HBO Max or an HDMI input,
and change volume (POST /<code>/vol sends SmartCast key codes 5/0 down, 5/1 up, 5/4 mute). The Doom gamepad has
no button of its own: it appears only while Doom runs (Konami code): tv.html posts {event:'mode'} on each screen change and the phone polls /<code>/state.
How it works: server.cjs runs a second server on port 4177 (home network addresses only, code required).
Each press is relayed to the TV page as a 'pad' event on the existing /style event stream, and tv.html
replays it as a keydown/keyup. Keep phone.html, the phone server in server.cjs and the pad listener in tv.html.

Phone layouts: Console (round D-pad, tabs, sideways Doom gamepad) and Ambient (touchpad, app strip, volume
slider), Ambient is the default; switched in Settings and saved in the phone's localStorage. App logos come from tv.html when the hosted
app is built. Colours are worked out on the phone
from the current wallpaper (GET /<code>/wall); Midnight has fixed colours. No emoji in the design: icons are inline SVG.

The hosted phone app is a secure page, so the PC also answers it over https on port 4178 with a self-signed certificate
(phone-cert.pem / phone-key.pem in %LOCALAPPDATA%\SmartCastHomeReturn; the phone warns once).

AI screen (5)
-------------
Remote button 5 (or AI on the phone) shows Claude, Codex and Gemini in three equal columns: plan usage on top, then that provider's T3 Code
threads (project, title, model, state, how long it has run or since it finished, last few lines). "Needs you" (a pending approval or question)
is amber and sorts first; the top line sums up, e.g. "2 working · 1 needs you". 5 or Back returns. Up to two live threads per column get a
card; other live threads and running subagents get one line each (3 at most, then a count). With nothing live, the latest thread shows as idle.
ais.cjs reads T3's database (~/.t3/userdata/statev2.sqlite) read-only for a moment each time, so nothing is written. T3 runs Gemini as
"antigravity". Claude and Codex sessions run outside T3 (their logs in ~/.claude/projects, ~/.codex) are added while working, unless T3 already
has that session id. If the T3 database cannot be opened, Claude and Codex come from those logs alone and Gemini shows an error.
A T3 run with no activity for 30 minutes counts as done. Claude usage comes from `claude -p /usage` every 3 minutes while the screen is open.
Codex usage is the last reading Codex logged. Gemini shows "No plan usage available": nothing on this PC holds Gemini limits without a sign-in.
Command output is not shown, and anything that looks like a key or password is hidden. The page is ai.html, inserted into tv.html at the AI marker.
PC version only: the cloud build leaves it out. Check with `node ais.test.cjs`.

Home page: the dark #shade gradient over the wallpaper was turned off on request (#shade{display:none}).

Watch
Open Watch on the TV or in the phone remote while the PC is connected. Watch uses a local provider configuration file at %LOCALAPPDATA%\SmartCastHomeReturn\waves\providers.json so no external media sources are hardcoded in Lookout. Press Up from the first row for Play and My List, then Up again for Home, Movies, Series, My List and Search. My List is saved on this TV. In a series, select a season and episode. When a PC relay provider is configured, Lookout plays it in an isolated Chrome/Edge session on your PC and sends audio and video to the TV as a local MP4 stream with H.264 video and AAC audio. Keep the PC awake. The player requests 1080p when available. Actual quality depends on the source, the PC encoder and the local network.

Selecting a movie, episode or Next episode opens the default configured player. If PC relay startup fails or no clock arrives within 20 seconds, Lookout tries the configured fallback player. Press Back for the player list.

Continue watching
When history exists, this is the first tab you see. Titles are ordered by most recent activity. Press OK on an unfinished title to resume on the default player. Use the Series tab to choose another episode. A manual episode bookmark without a timestamp opens the episode selector. The PC stores playback positions reported by the player and manual bookmarks in %LOCALAPPDATA%\SmartCastHomeReturn\waves\continue.json. Other players may not report positions.

Playback controls
- OK pauses after the player has reported its position. OK again resumes playback.
- Left and Right adjust the paused position by ten seconds. Hold to move further, then press OK once to resume.
- Down opens Playback settings. Up focuses the player controls. Use Left or Right and OK there. Episodes opens the season and episode panel. Use Left for seasons, Up and Down to browse, Right for episodes and OK to select. Back cancels browsing. The PC relay player offers English closed captions, speed and preferred quality. Toggle captions in Settings or with the CC button. The TV remembers your choice. English SDH is preferred when available. Changing quality restarts playback at the current position. Back returns to the player list and cancels any unconfirmed jump.
- The phone's Watch arrows and OK work the same way. The PC controller uses Chrome or Edge, playwright-core, and the bundled FFmpeg binary. Keep the phone link private.

One phone app, with or without this PC
The phone app is https://lookout-tv.pages.dev (built from these files by ../LookoutCloud/build.cjs; see its README).
http://<PC>:4177/<code> now opens it and links it to this PC; /<code>/classic is the old PC-only remote with the Watch buttons.
- While this controller answers on https port 4178 the app uses it; otherwise it talks to the TV directly.
- tv.html moves itself to the hosted copy about 15 seconds after the PC stops answering (cfg.fallback), but not during Doom.
- claim() in server.cjs puts the PC version back when the hosted copy has been on screen for 10 seconds and automatic return is on.
- The AI screen (5) and Watch exist only here. phoneKey() in tv.html reads phone commands typed through the TV's own API.
- The dashboard waveform is kept in the TV's localStorage (lookout-hist), so it continues after a reload.
After changing tv.html or phone.html: node build.cjs, run the two tests in LookoutCloud, then publish dist/.

Icon colours on the TV
----------------------
Icons and text are white, and logos keep their own colour while it has at least 3:1 contrast with the picture; below that they turn
white or black too. Each one turns black by itself when 40% or more of the picture behind it is too light for white. ink() in
tv.html measures the wallpaper together with the tile tint. One across a light and dark edge also gets a thin outline glow; tile backgrounds stay as they are except in the accent case below.
The accent setting (TV tile colours in phone Settings, which needs no PC, or the PC dashboard) colours them from the wallpaper instead, using a small
vivid colour that stands out from the rest (red eyes on a purple face) or else the main one, lighter or darker where needed. If the rest of the picture is grey it keeps one strong shade. A tile on top of
that colour keeps the accent and gets a dark backing; the clock and headings turn white or black there. Grey wallpapers have no accent, so they keep black and white.
