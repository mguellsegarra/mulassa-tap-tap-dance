#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

// The Faldó's ripple (LauncherView.swift, Breeze): how far a point of the drawing moves, in points. `phase` runs round
// once every 2.4 s and `strength` breathes between 0.5 and 1. A wave crosses from the left, 1.2 of them across the width.
// The whole cloth sways from its top, up to 5 pt at the hem, a little later lower down, so its folds swing; the gold line
// rises up to 2 and the strands' tips only follow the cloth, 0.8 pt further (owner, 29 Nov: the folds, not the fringe).
// Android's Faldo (LauncherScreens.kt, ripple) is the same function.
static float2 ripple(float2 p, float cloth, float width, float phase, float strength) {
    float u = p.x / width, depth = clamp(p.y / cloth, 0.0, 1.0);
    float hem = smoothstep(cloth - 24.0, cloth, p.y), tip = smoothstep(cloth, cloth + 16.0, p.y);
    float ph = phase - 2.0 * M_PI_F * 1.2 * u, side = smoothstep(0.0, 0.05, u) * smoothstep(0.0, 0.05, 1.0 - u); // no gap at the edges
    return float2(strength * side * (5.0 * depth + 0.8 * tip) * sin(ph - 0.8 * depth - 0.4 * tip), -2.0 * strength * hem * (1.0 + cos(ph)) * 0.5);
}

// Where each pixel takes its colour from: the q with q + ripple(q) = p, two steps of the fixed point.
[[ stitchable ]] float2 faldoBreeze(float2 p, float cloth, float width, float phase, float strength) {
    float2 q = p - ripple(p, cloth, width, phase, strength);
    return p - ripple(q, cloth, width, phase, strength);
}
