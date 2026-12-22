# Lookout Direct · SmartCast TV

Open index.html through SmartCast on a trusted HTTPS origin under a dedicated path. Wait for the saved message before taking the host offline. The TV needs a launch command to open Lookout. The cache can be evicted. The test setup is separate from the live HomeReturn controller.

The YouTube and Netflix tiles use the local Vizio companion library with the public four-argument function. The order is namespace (number), app ID (string), message (null here), callback. The callback receives SUCCESS or FAILURE. Lookout releases the selection lock on failure or timeout. It never falls back to the PC for these tiles.

    window.VIZIO.launchApp(5, '1', null, callback)  // YouTube
    window.VIZIO.launchApp(3, '1', null, callback)  // Netflix

## Hardware verification

Home Return was paused. The PC issued only the initial Lookout launch for each attempt, checked active app IDs and managed test navigation and cleanup. The test HTTPS server was stopped before each cached launch. An extra test-only script on the TV clicked the actual tile after page startup. That script is excluded from this package.

- YouTube moved from 4/17 to 5/1, confirmed again after 2.4 seconds.
- The first attempt to reopen Lookout after YouTube stayed on Vizio Home. The second page never recorded startup. A fresh Netflix-only run moved from 4/17 to 3/1, confirmed again after 2.4 seconds.

Both temporary registrations reported removal. This verifies the TV-side launch path while the PC was powered on for observation. It does not verify playback, automatic startup or restoring Lookout after leaving an app. Other app tiles and HDMI remain controller-dependent. The TV needs its own network connection for streaming.
