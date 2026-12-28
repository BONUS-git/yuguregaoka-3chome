import UIKit
import WebKit

// WKWebView で、アプリに同梱した Web のクライアントの組み立て結果（dist/）を読む（YGO-214、.ai/app-shell.md）。
// 独自の scheme ygo-shell の handler が Bundle の public/ を返す。この scheme の外へはページを移らない。
final class ShellViewController: UIViewController, WKNavigationDelegate {
    private static let scheme = "ygo-shell"
    private var webView: WKWebView!

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: ShellViewController.scheme)
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        #if DEBUG
        if #available(iOS 16.4, *) {
            view.isInspectable = true
        }
        #endif
        webView = view
        self.view = view
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let url = URL(string: "\(ShellViewController.scheme)://localhost/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if navigationAction.request.url?.scheme == ShellViewController.scheme {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }
}
