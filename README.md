# Lookout

A TV launcher with a phone remote, native VIZIO SmartCast controls and a beta mode for other TVs with a web browser.

## Try without pairing

Open **Try Lookout.cmd** to run a standalone preview using an existing Node.js 24+
runtime, or choose **Try without pairing** from the dashboard. The standalone
shortcut skips installation, discovery, the pairing vault and the normal controller.
Lookout keeps the trial in memory. Browsers and Windows may retain their own history.

Use the arrows and Enter to explore, 1 to change wallpapers and 8 for the night clock.
Apps, Watch and inputs stay closed. Choose **Try on TV** to generate a single-use
address for a TV browser on your trusted home network. Open it within five minutes.
Keep the PC tab open. The TV session ends after 30 minutes or when you end the trial.
The temporary page contains only bundled content. It cannot change a saved pairing.

## Install on Windows

Run **Lookout-Setup-1.0.0.exe** (from `dist-release/` after `npm run package`) to install Lookout as a standard Windows application:

- Bundles a private Node.js 24 runtime, FFmpeg, and all controller dependencies (offline install, no prerequisites)
- Adds Start Menu shortcuts (**Lookout**, **Try Lookout (Guest Mode)**, and **Uninstall Lookout**) plus an optional Desktop shortcut
- Configures a Private-network-only Windows Firewall rule automatically when installed with administrator privileges (or supports `/CURRENTUSER` for per-user installs)
- Preserves saved TV pairing, wallpapers, and Watch history in `%LOCALAPPDATA%\SmartCastHomeReturn` across upgrades

A self-contained portable archive (`Lookout-1.0.0-win-x64-portable.zip`) is also generated alongside `SHA256SUMS.txt`.

## Run from source on Windows

On Windows x64, extract the whole folder to a writable location and double-click
**Start Lookout.cmd**. The first run needs internet access. It checks for Node.js 24+
and downloads a verified private runtime if needed, prepares dependencies and opens
the [dashboard](http://127.0.0.1:50690/). Watch uses Chrome when installed and falls back to Microsoft Edge.

With the PC and TV on the same home network, click **Connect** beside the
discovered VIZIO TV and type its four digits. If prompted, allow local network
access on your private network. Phone linking and Windows startup are optional.

For Samsung Tizen and LG webOS, **Connect** requests permission to open the
browser on the selected TV. Approve with the TV remote, then enter the browser
code on the PC. If the TV does not respond, use the displayed address manually.
The TV may remember the permission. Lookout saves the browser pairing, not
the manufacturer remote-control key. This setup is experimental and has been
tested with simulated TVs only.

For other TVs, choose **Use its web browser (beta)** and open the displayed
address in the TV browser. Type the code shown on the TV into the PC. Keep the
PC on and use the same browser with cookies enabled. This mode offers Lookout
screens, wallpapers and Watch on compatible browsers. Native apps, volume,
HDMI switching, automatic Home return and PC-free operation require native support.
See the [controller guide](outputs/HomeReturn/README.txt) for details.

## TV connectors

The controller registers connectors in `outputs/HomeReturn/server.cjs`. The VIZIO
connector in `tv-vizio.cjs` owns mDNS discovery, SmartCast requests, pairing, status,
launching and device commands. The browser connector in `tv-browser.cjs` uses an
expiring invitation and a browser cookie. Capabilities determine which actions the
TV and PC offer. Existing saved pairings without a connector ID default to VIZIO.
The hosted PC-free phone and TV pages still target SmartCast.

## Develop locally

- Edit the TV, phone, and PC pages in `outputs/HomeReturn`.
- Run `npm run build` to generate the hosted phone and TV pages in
  `outputs/LookoutCloud/dist`. The build also uses `outputs/LookoutDirect/companion.js`.
- Run `npm test` for the controller tests and `npm run test:sync` for the Chrome wallpaper tests.
- Run `npm run bench` and open http://localhost:4190/bench for a simulated TV.
  In another terminal run `node outputs/LookoutCloud/test.cjs` and then
  `node outputs/LookoutCloud/test-pc.cjs`. See the [cloud guide](outputs/LookoutCloud/README.md).

The build runs locally. Deployment is separate. Keep pairing data, private keys,
personal galleries, and Windows network settings outside Git. The controller
stores local state under `%LOCALAPPDATA%\SmartCastHomeReturn`.
