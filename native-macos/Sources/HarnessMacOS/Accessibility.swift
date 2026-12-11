import Foundation
#if canImport(ApplicationServices)
import ApplicationServices
import CoreGraphics
import AppKit
#endif

/// AX-first macOS GUI inspection and CGEvent input synthesis (gated by the Permission Sub-Agent).
enum AccessibilityController {
    static func dumpFocusedAppTree() -> String {
        #if canImport(ApplicationServices)
        guard let app = NSWorkspace.shared.frontmostApplication else {
            return "{\"app\":null,\"elements\":[]}"
        }
        let appName = app.localizedName ?? "Unknown"
        let bundleId = app.bundleIdentifier ?? ""
        let axApp = AXUIElementCreateApplication(app.processIdentifier)

        var focusedWindow: CFTypeRef?
        let status = AXUIElementCopyAttributeValue(axApp, kAXFocusedWindowAttribute as CFString, &focusedWindow)
        if status != .success {
            return "{\"app\":\"\(appName)\",\"bundle_id\":\"\(bundleId)\",\"ax_trusted\":\(AXIsProcessTrusted())}"
        }
        return "{\"app\":\"\(appName)\",\"bundle_id\":\"\(bundleId)\",\"ax_trusted\":true,\"window_accessible\":true}"
        #else
        return "{\"error\":\"macOS ApplicationServices unavailable\"}"
        #endif
    }

    static func postClick(x: Double, y: Double) {
        #if canImport(CoreGraphics)
        let pt = CGPoint(x: x, y: y)
        let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: pt, mouseButton: .left)
        let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: pt, mouseButton: .left)
        down?.post(tap: .cghidEventTap)
        up?.post(tap: .cghidEventTap)
        #endif
    }
}
