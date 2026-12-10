import UIKit
import WebKit
import Tauri

/// 애플 펜슬 두 번 두드리기를 받아 웹 화면에 `conti-pencil` 이벤트로 보낸다.
/// action은 아이패드 설정(설정 > Apple Pencil)의 두 번 두드리기 동작이다.
class PencilPlugin: Plugin, UIPencilInteractionDelegate {
  private weak var webview: WKWebView?

  @objc public override func load(webview: WKWebView) {
    self.webview = webview
    DispatchQueue.main.async {
      let interaction = UIPencilInteraction()
      interaction.delegate = self
      webview.addInteraction(interaction)
    }
  }

  // iPadOS 17.5 이상
  @available(iOS 17.5, *)
  func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
    send()
  }

  // iPadOS 17.4 이하
  func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
    send()
  }

  private func send() {
    let action: String
    switch UIPencilInteraction.preferredTapAction {
    case .ignore: action = "ignore"
    case .switchPrevious: action = "switchPrevious"
    case .showColorPalette: action = "showColorPalette"
    default: action = "switchEraser"
    }
    let js = "window.dispatchEvent(new CustomEvent('conti-pencil', { detail: { action: '\(action)' } }))"
    DispatchQueue.main.async { [weak self] in
      self?.webview?.evaluateJavaScript(js, completionHandler: nil)
    }
  }
}

@_cdecl("init_plugin_pencil")
func initPlugin() -> Plugin {
  return PencilPlugin()
}
