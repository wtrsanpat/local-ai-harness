import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif

/// Demonstration recorder for `/learn` mode using CGEventTap + ScreenCaptureKit keyframes.
enum InputRecorder {
    static func statusJSON() -> String {
        #if canImport(CoreGraphics)
        let screenAccess = CGPreflightScreenCaptureAccess()
        return "{\"ready\":true,\"screen_recording_granted\":\(screenAccess),\"capture_engine\":\"ScreenCaptureKit+CGEventTap\"}"
        #else
        return "{\"ready\":false,\"capture_engine\":\"unavailable\"}"
        #endif
    }
}
