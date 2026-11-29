import SwiftUI

// The Mulassa lockup without its GAMES line: the logo (tools/brand/logo.py, the asset catalog's mulassa_logo, a vector SVG):
// red Baloo letters in a cream ring, a black line and volume under it. Its box is 318.2 × 72.4 in the old lockup's units,
// drawn at the 48/110 scale the lockup had.
struct Logo: View {
    var body: some View {
        let s = 48 / 110.0
        Image("mulassa_logo")
            .resizable()
            .interpolation(.high)
            .frame(width: 318.2 * s, height: 72.4 * s)
            .accessibilityElement().accessibilityLabel("Mulassa")
    }
}
