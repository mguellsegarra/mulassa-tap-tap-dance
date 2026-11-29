import CoreMotion
import SwiftUI

// Ronda 37 (the owner found ronda 36's lean cheap; Astra's recipe with Neon's sensor): how the phone is held against how it
// was held a moment ago, as two numbers in -1...1 (x: its right edge nearer the player, y: its bottom edge nearer), for
// the sky, the town and the mist to slide with (Depth).
// The fused attitude (gyroscope and accelerometer, no compass), as the tilt of the screen's normal against a reference
// attitude: 18° is the whole lean, eased past it. The level follows the hand only while it moves (past 10°/s, by the
// distance moved: 57° closes 63% of the gap), so a new angle becomes level again as the phone is handled, and a phone
// held still stays still (the old 8 s pull kept the sky sliding long after the hand stopped); past 60° a new reference is taken. One exponential filter (45 ms) per sample, 60 a second.
// The sensor runs only while the grid or a lifted cartridge shows (its holo): off under the account sheet or a game, out of the foreground and
// with Reduce Motion (asked again whenever any of them changes). The screen's own axes, whichever way an iPad is held.
@MainActor final class Tilt: ObservableObject {
    static let shared = Tilt()
    @Published private(set) var v = CGPoint.zero
    private let manager = CMMotionManager()
    private var reference: CMAttitude?
    private var level = CGPoint.zero // radians: where «flat» is, following the hand
    private var was = CGPoint.zero // radians: the previous sample's angle
    private var last: TimeInterval = 0
    private var home = false, game = false, sheet = false, lift = false // lift: a cartridge lifted over the home
    #if DEBUG
    private var sweep: Timer?
    // 9 s, then again: 3 s rolling side to side, 3 s nodding, 3 s round a circle; the same path as Android's Tilt.swept
    static func swept(_ t: Double) -> CGPoint {
        let s = t.truncatingRemainder(dividingBy: 9), a = sin(s.truncatingRemainder(dividingBy: 3) / 3 * 2 * .pi)
        if s < 3 { return CGPoint(x: a, y: 0) }
        if s < 6 { return CGPoint(x: 0, y: a) }
        let w = (s - 6) / 3 * 2 * Double.pi
        return CGPoint(x: sin(w), y: sin(w + .pi / 2) * 0.8)
    }
    #endif
    private var turned = UIInterfaceOrientation.portrait

    private init() {
        for name in [UIApplication.didBecomeActiveNotification, UIApplication.willResignActiveNotification,
                     UIAccessibility.reduceMotionStatusDidChangeNotification, .NSProcessInfoPowerStateDidChange] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.set() }
            }
        }
    }

    func set(home: Bool? = nil, game: Bool? = nil, sheet: Bool? = nil, lift: Bool? = nil) {
        if let home { self.home = home }
        if let lift { self.lift = lift }
        if let game { self.game = game }
        if let sheet { self.sheet = sheet }
        let open = self.home && !self.game && !self.sheet && UIApplication.shared.applicationState == .active
            && !ProcessInfo.processInfo.isLowPowerModeEnabled
        if Wind.shared.open != open { Wind.shared.open = open }
        #if DEBUG // `-launcherTilt sweep` moves the lean as a hand would (a slow roll, then a nod, then both), for recordings
        if UserDefaults.standard.string(forKey: "launcherTilt") == "sweep" {
            if (self.home || self.lift) && !self.sheet, sweep == nil {
                let from = CACurrentMediaTime()
                sweep = Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { [weak self] _ in
                    MainActor.assumeIsolated { self?.v = Tilt.swept(CACurrentMediaTime() - from) }
                }
            } else if !((self.home || self.lift) && !self.sheet) { sweep?.invalidate(); sweep = nil; v = .zero }
            return
        }
        // `-launcherTilt 0.8,-0.5` holds a lean, for captures on a simulator (it has no motion sensor)
        if let t = UserDefaults.standard.string(forKey: "launcherTilt")?.split(separator: ",").compactMap({ Double($0) }), t.count == 2 {
            v = (self.home || self.lift) && !self.sheet ? CGPoint(x: t[0], y: t[1]) : .zero
            return
        }
        #endif
        let on = (self.home || self.lift) && !self.game && !self.sheet && UIApplication.shared.applicationState == .active
            && !UIAccessibility.isReduceMotionEnabled && manager.isDeviceMotionAvailable
        if !on {
            manager.stopDeviceMotionUpdates(); reference = nil
            if v != .zero { v = .zero }
        } else if !manager.isDeviceMotionActive {
            manager.deviceMotionUpdateInterval = 1.0 / 60
            // the newest sample, not the queued one: a busy main queue backs samples up, and replaying them showed the lean late
            manager.startDeviceMotionUpdates(using: .xArbitraryZVertical, to: .main) { [weak self] _, _ in
                MainActor.assumeIsolated {
                    guard let self, let m = self.manager.deviceMotion, m.timestamp > self.last else { return }
                    self.feed(m)
                }
            }
        }
    }

    private func feed(_ m: CMDeviceMotion) {
        guard let reference, let now = m.attitude.copy() as? CMAttitude else { return start(m) }
        now.multiply(byInverseOf: reference)
        // the screen's normal now, in the reference's own axes (x right, y up, z to the player): the matrix's third row
        let r = now.rotationMatrix, n = (x: r.m31, y: r.m32, z: r.m33)
        guard n.z > 0.5 else { return start(m) }
        let facing = Self.orientation()
        if facing != turned { turned = facing; return start(m) } // the screen turned: a new level, in its new axes
        let s = Self.screen(n.x, n.y, facing)
        let angle = CGPoint(x: -atan2(s.x, n.z), y: atan2(s.y, n.z)), dt = min(0.1, max(0, m.timestamp - last))
        last = m.timestamp
        let moved = hypot(angle.x - was.x, angle.y - was.y); was = angle
        let slow = dt > 0 && moved / dt > Self.moving ? 1 - exp(-moved) : 0, quick = 1 - exp(-dt / 0.045), full = 18 * Double.pi / 180
        level = CGPoint(x: level.x + (angle.x - level.x) * slow, y: level.y + (angle.y - level.y) * slow)
        let to = CGPoint(x: tanh(Self.past(angle.x - level.x) / full), y: tanh(Self.past(angle.y - level.y) / full))
        let next = CGPoint(x: v.x + (to.x - v.x) * quick, y: v.y + (to.y - v.y) * quick)
        if abs(next.x - v.x) > 0.002 || abs(next.y - v.y) > 0.002 { v = next } // still: nothing is redrawn
    }

    private static func orientation() -> UIInterfaceOrientation {
        UIApplication.shared.connectedScenes.lazy.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }?.interfaceOrientation ?? .portrait
    }

    // The normal's sideways parts, from the device's axes (x to its natural right, y to its natural top) to the screen's as
    // it is shown now: with the home edge on the right (.landscapeRight), the screen's right is the device's bottom.
    // Android's Tilt.screen is the same table (RowsTest.kt).
    static func screen(_ x: Double, _ y: Double, _ facing: UIInterfaceOrientation) -> (x: Double, y: Double) {
        switch facing {
        case .landscapeRight: return (-y, x)
        case .portraitUpsideDown: return (-x, -y)
        case .landscapeLeft: return (y, -x)
        default: return (x, y)
        }
    }

    // a hand's tremor is not a lean: the first 0.3° either way count for nothing
    private static func past(_ a: Double) -> Double { let dead = 0.3 * Double.pi / 180; return a > dead ? a - dead : a < -dead ? a + dead : 0 }

    private static let moving = 10 * Double.pi / 180 // rad/s: slower is a hand at rest (its tremor), not a move

    private func start(_ m: CMDeviceMotion) {
        reference = m.attitude.copy() as? CMAttitude; level = .zero; was = .zero; last = m.timestamp
    }
}

// Ronda 40, «caixa d'aire sobre Valls», ronda 41 (the owner: the cartridges moving «va fatal i mareja»): the screen is a
// window on the air over Valls. The cartridges stand still; a lean moves only the planes behind and in front of them, by
// their depth: the clouds most, the town's roofs and bell tower less, both with the lean; a wisp of mist against it.
// Travel at full lean, pt.
enum Depth {
    static let clouds = CGSize(width: 22, height: 14), town = CGSize(width: 14, height: 7), mist = CGSize(width: -16.5, height: -11)
}

// Whether the Faldó's wind may blow (LauncherView.swift, Breeze): the grid shows, the app is in front and Low Power Mode
// is off. Apart from Tilt so the header does not redraw with every sample of the lean.
@MainActor final class Wind: ObservableObject {
    static let shared = Wind()
    @Published fileprivate(set) var open = false
}

// A playable cartridge's holo (Holo.metal): its foil's light follows the lean; the cartridge itself never moves. Off,
// with the lean, under Reduce Motion (the lean stays 0 and the holo rests faint).
struct Holo: ViewModifier {
    let u: CGFloat
    var on = true // a game to come keeps its plain glass
    @ObservedObject private var tilt = Tilt.shared
    func body(content: Content) -> some View {
        content.colorEffect(ShaderLibrary.cartHolo(.float4(1.21 * u, 2.35 * u, 7.9 * u, 5.35 * u), // Window's art rect
                                                   .float2(tilt.v), .float(on ? 0.28 : 0)), isEnabled: on)
    }
}

// A playable cartridge's art, live over its still bitmap (Cartridge's drawingGroup, Lift's face): its planes slide with
// the lean in their window. Placed at the cartridge's top left corner.
struct LeaningWindow: View {
    let cart: Cartridge
    @ObservedObject private var tilt = Tilt.shared
    var body: some View { Window(cart: cart, lean: tilt.v) }
}

// A plane of the sky, moved with the lean (`by`: its travel at full lean; the further, the more).
struct Drifting: ViewModifier {
    var by = Depth.clouds
    @ObservedObject private var tilt = Tilt.shared
    func body(content: Content) -> some View { content.offset(x: tilt.v.x * by.width, y: tilt.v.y * by.height) }
}
