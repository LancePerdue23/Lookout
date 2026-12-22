/* Only call from Lookout on a Vizio TV. No remote SDK download or pairing. */
(function (w,d) {
  'use strict'
  var pending
  w.loadLookoutVizio = function () {
    if (pending) return pending
    pending = new Promise(function (resolve) {
      var tag = d.createElement('script'), finished = false, loaded = false
      var event = 'VIZIO_LIBRARY_DID_LOAD'
      function finish(status) {
        if (finished) return
        finished = true
        clearTimeout(timer)
        d.removeEventListener(event, ready)
        tag.onerror = tag.onload = null
        resolve({status:status, sdk:status === 'ready' ? w.VIZIO : null})
      }
      function ready() {
        if (w.VIZIO) finish('ready')
        else setTimeout(function () { finish(w.VIZIO ? 'ready' : 'missing-global') }, 0)
      }
      var timer = setTimeout(function () {
        finish(loaded ? 'no-ready-event' : 'timeout')
      }, 12000)
      d.addEventListener(event, ready)
      if (w.VIZIO) return finish('already-present')
      tag.onload = function () { loaded = true }
      tag.onerror = function () { finish('script-error') }
      tag.src = 'http://localhost:12345/scfs/cl/js/vizio-companion-lib.js'
      d.head.appendChild(tag)
    })
    return pending
  }
})(window, document)
