// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "HarnessMacOS",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(name: "harness-macos", targets: ["HarnessMacOS"])
    ],
    targets: [
        .executableTarget(
            name: "HarnessMacOS",
            path: "Sources/HarnessMacOS",
            linkerSettings: [
                .linkedFramework("Virtualization"),
                .linkedFramework("ApplicationServices"),
                .linkedFramework("ScreenCaptureKit"),
                .linkedFramework("CoreGraphics"),
                .linkedFramework("AppKit")
            ]
        )
    ]
)
