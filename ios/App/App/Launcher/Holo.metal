#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

// The holo on a playable cartridge's art (ronda 41, the owner: «holo sutil amb Metal»): the cartridge stands still and
// only its foil's light answers the phone. A rainbow band across the window, its hues sliding with the lean (`lean`,
// Motion.swift's -1...1), faint at rest and up to `strength` at full lean; added over the art, only inside `art`.
[[ stitchable ]] half4 cartHolo(float2 p, half4 c, float4 art, float2 lean, float strength) {
    float2 uv = (p - art.xy) / art.zw;
    if (any(uv < 0.0) || any(uv > 1.0)) return c;
    float t = dot(uv, float2(0.62, 0.38)) * 1.4 + lean.x * 0.9 + lean.y * 0.6;
    float3 hue = 0.5 + 0.5 * cos(2.0 * M_PI_F * (t + float3(0.0, 0.33, 0.67)));
    float band = smoothstep(0.24, 0.0, abs(dot(uv - 0.5, float2(0.8, 0.6)) - 0.5 * lean.x - 0.3 * lean.y)); // where the light falls
    float k = strength * (0.2 + 0.8 * min(1.0, length(lean) * 1.4)) * (0.12 + 0.88 * band * band);
    return half4(c.rgb + half3(hue * k) * c.a, c.a);
}
