// Adapted from poi (https://github.com/poooi/poi) assets/js/page-align.js
// MIT License, Copyright (c) poi contributors — 移植与改造：kuma 项目。
// MAIN WORLD
// window.align / window.unalign 由宿主经 webview.executeJavaScript 调用，
// 那跑在页面主世界，所以必须定义在主世界。经 executeInMainWorld 序列化；
// 保持自包含（只用全局量）。
function installPageAlign() {
  // Faster align setting
  const alignCSS = document.createElement('style')
  alignCSS.innerHTML = `html {
  overflow: hidden;
}
#w, #main-ntg {
  position: absolute !important;
  top: 0;
  left: 0;
  z-index: 100;
  margin-left: 0 !important;
  margin-top: 0 !important;
}
#game_frame {
  width: 1200px !important;
  position: absolute;
  top: 0px;
  left: 0;
}
.naviapp {
  z-index: -1;
}
#ntg-recommend {
  display: none !important;
}
#spacing_top {
  display: none;
}
#alert {
  left: 270px !important;
  top: 83px !important;
  border: 0;
}
aside {
  display: none !important;
}
ul:has([aria-label="close"]) {
  display: none !important;
}
`

  window.align = function () {
    if (
      location.href === 'https://games.dmm.com/detail/kancolle' ||
      location.hostname === 'accounts.dmm.com'
    ) {
      return
    }
    if (
      location.pathname.includes('kancolle') ||
      location.pathname.includes('854854') ||
      // DMM 外框页：子域名会换（osapi.dmm.com → osapi.games.dmm.com），与 game-sender 同一口径
      (/(^|\.)dmm\.com$/i.test(location.hostname) && location.pathname.startsWith('/gadgets/')) ||
      location.pathname.includes('kcs')
    ) {
      document.body.appendChild(alignCSS)
      window.scrollTo(0, 0)
    }
  }

  window.unalign = () => {
    if (document.body.contains(alignCSS)) {
      document.body.removeChild(alignCSS)
    }
  }

  const handleDocumentReady = () => {
    if (!document.body) {
      setTimeout(handleDocumentReady, 1000)
      return
    }
    window.align()
  }

  handleDocumentReady()
}

module.exports = { installPageAlign }
