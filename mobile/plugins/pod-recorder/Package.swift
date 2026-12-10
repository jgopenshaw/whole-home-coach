// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PodcoachPodRecorder",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "PodcoachPodRecorder", targets: ["PodRecorderPlugin"])
    ],
    dependencies: [
        .package(name: "capacitor-ios", path: "../../ios/App/CapApp-SPM/symlinks/capacitor-ios")
    ],
    targets: [
        .target(
            name: "PodRecorderPlugin",
            dependencies: [.product(name: "Capacitor", package: "capacitor-ios")],
            path: "ios/Sources/PodRecorderPlugin")
    ]
)
