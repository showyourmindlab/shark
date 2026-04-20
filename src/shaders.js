export const sharkVertexShader = /* glsl */ `
varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec2 vUv;

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const sharkFragmentShader = /* glsl */ `
uniform float uTime;
uniform vec3 uPointerDir;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform float uAmbient;

varying vec3 vWorldPosition;
varying vec3 vNormal;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

  // Stronger, more visible pattern: mix world-space and UV.
  vec2 caustUv = vWorldPosition.xz * 0.55 + vWorldPosition.y * 0.18;
  vec2 uvWarp = vUv * 3.0 + vec2(0.0, uTime * 0.05);
  float t = uTime * 0.22;
  float c1 = noise(caustUv * 3.6 + vec2(t, -t * 0.7));
  float c2 = noise(caustUv * 7.4 + vec2(-t * 0.9, t * 0.5));
  float c3 = noise(uvWarp * 6.0 + vec2(t * 0.4, -t * 0.3));
  float causticsRaw = c1 * 0.40 + c2 * 0.45 + c3 * 0.15;
  float caustics = smoothstep(0.45, 0.90, causticsRaw);

  float gaze = max(dot(normalize(uPointerDir), N), 0.0);
  vec3 L = normalize(uLightDir);
  float ndl = max(dot(N, L), 0.0);
  float spec = pow(max(dot(reflect(-L, N), V), 0.0), 48.0);

  // A subtle body banding so it never reads as a flat gray blob.
  float bands = 0.5 + 0.5 * sin((vUv.y * 10.0) + (uTime * 0.6));
  bands = smoothstep(0.15, 0.85, bands);

  vec3 tint = vec3(0.70, 0.78, 0.82);
  vec3 deep = vec3(0.32, 0.38, 0.42);
  vec3 baseTint = mix(deep, tint, 0.55 + 0.35 * bands);

  vec3 caustColor = vec3(0.55, 0.86, 0.92) * caustics * (0.9 + 0.6 * gaze);

  vec3 lit = baseTint * (uAmbient + ndl) * uLightColor;
  lit += caustColor * (0.35 + 0.65 * ndl);
  lit += vec3(1.0) * (spec * 0.55 + fresnel * 0.45);

  float alpha = 0.70 + fresnel * 0.18 + caustics * 0.16;
  gl_FragColor = vec4(lit, clamp(alpha, 0.0, 0.98));
}
`;
