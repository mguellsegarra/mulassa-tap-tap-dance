#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

// The Faldó's ripple (LauncherView.swift, Breeze): how far a point of the drawing moves, in points. `phase` runs round
// once every 2.4 s and `strength` breathes between 0.5 and 1. A wave crosses from the left, 1.2 of them across the width;
// the bend starts 24 pt over the cloth's edge, grows down to the gold line and swings the strands' tips a little behind.
// Android's Faldo (LauncherScreens.kt, ripple) is the same function.
static float2 ripple(float2 p, float cloth, float width, float phase, float strength) {
    float y = p.y - (cloth - 24.0), u = p.x / width;
    float g = strength * smoothstep(0.0, 24.0, y), tip = smoothstep(24.0, 40.0, y);
    float ph = phase - 2.0 * M_PI_F * 1.2 * u, side = smoothstep(0.0, 0.05, u) * smoothstep(0.0, 0.05, 1.0 - u); // no gap at the edges
    return float2(1.6 * g * side * (1.0 + 1.5 * tip) * sin(ph - 0.5 * tip), -2.0 * g * (1.0 + cos(ph)) * 0.5);
}

// Where each pixel takes its colour from: the q with q + ripple(q) = p, two steps of the fixed point.
[[ stitchable ]] float2 faldoBreeze(float2 p, float cloth, float width, float phase, float strength) {
    float2 q = p - ripple(p, cloth, width, phase, strength);
    return p - ripple(q, cloth, width, phase, strength);
}
