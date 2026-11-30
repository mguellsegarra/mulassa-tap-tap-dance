// swift-tools-version: 5.10
import PackageDescription

let package = Package(
    name: "MulassaSession",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [.library(name: "MulassaSession", targets: ["MulassaSession"])],
    dependencies: [.package(url: "https://github.com/supabase/supabase-swift.git", exact: "2.55.8")],
    targets: [
        .target(name: "MulassaSession", dependencies: [.product(name: "Auth", package: "supabase-swift")],
                resources: [.copy("alias-check.js")]),
        .testTarget(name: "MulassaSessionTests", dependencies: ["MulassaSession"])
    ]
)
