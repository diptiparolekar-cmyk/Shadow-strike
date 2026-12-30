import * as THREE from 'three';

export const SUNSET_PALETTE = {
  zenith: 0x1b2140,
  midSky: 0x6f3959,
  horizon: 0xf07a44,
  sunGlow: 0xffd088,
  sunColor: 0xffab66,
  sunIntensity: 2.85,
  hemiSky: 0x7c86c9,
  hemiGround: 0x4b2f24,
  hemiIntensity: 1.05,
  fillColor: 0x89a8ff,
  fillIntensity: 0.62,
  rimColor: 0xff8d42,
  rimIntensity: 1.55,
  menuFogColor: 0x6f3e3b,
  menuFogDensity: 0.011,
  matchFogColor: 0x8b4f44,
  matchFogDensity: 0.0082,
  skyBgFallback: 0x3b273c,
};

export interface SunsetSkyController {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  sunDir: THREE.Vector3;
  setSunDirection: (dir: THREE.Vector3) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

export function createSunsetSkyDome(radius = 215): SunsetSkyController {
  const geo = new THREE.SphereGeometry(radius, 40, 24);
  const sunDir = new THREE.Vector3(-0.46, 0.24, -0.85).normalize();

  const material = new THREE.ShaderMaterial({
    name: 'SunsetSkyShader',
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color(SUNSET_PALETTE.zenith) },
      uMidColor: { value: new THREE.Color(SUNSET_PALETTE.midSky) },
      uHorizonColor: { value: new THREE.Color(SUNSET_PALETTE.horizon) },
      uSunGlowColor: { value: new THREE.Color(SUNSET_PALETTE.sunGlow) },
      uGroundColor: { value: new THREE.Color(0x281c22) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uGroundColor;
      varying vec3 vWorldDir;

      // Lightweight procedural FBM for glowing sunset cloud wisps
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p = p * 2.06 + vec2(1.7, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -1.0, 1.0);

        // Multi-stop golden hour gradient: indigo zenith -> mauve -> coral-orange horizon
        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.18, 0.85, h);
          col = mix(uHorizonColor, uMidColor, t1);
          col = mix(col, uZenithColor, t2);
        } else {
          col = mix(uHorizonColor * 0.65, uGroundColor, smoothstep(0.0, -0.35, h));
        }

        // Solar Mie scattering halo & crisp glowing sun disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float wideGlow = pow(sunDot, 5.0) * 0.55;
        float midGlow = pow(sunDot, 28.0) * 0.72;
        float sunDisc = smoothstep(0.9968, 0.9986, sunDot) * 2.1;

        // Warm horizon band amplified toward the sun azimuth
        float horizonBand = exp(-abs(h) * 7.5);
        col += uHorizonColor * horizonBand * (0.28 + 0.42 * pow(sunDot, 2.0));
        col += uSunGlowColor * (wideGlow + midGlow);
        col += vec3(1.0, 0.93, 0.78) * sunDisc;

        // Stratified sunset clouds rim-lit from underneath
        if (dir.y > 0.03) {
          vec2 uv = dir.xz / (dir.y + 0.24) * 1.45;
          uv += vec2(uTime * 0.014, uTime * 0.005);
          float n = fbm(uv);
          float cloudMask = smoothstep(0.46, 0.78, n) * smoothstep(0.03, 0.2, dir.y) * smoothstep(0.92, 0.28, dir.y);
          vec3 cloudShadow = mix(vec3(0.24, 0.14, 0.26), uMidColor * 0.8, 0.5);
          vec3 cloudLit = mix(uHorizonColor * 1.15, vec3(1.0, 0.84, 0.55), pow(sunDot, 3.0) * 0.85 + 0.15);
          float edgeLight = smoothstep(0.75, 0.42, n) * 0.6 + pow(sunDot, 4.0) * 0.55;
          vec3 cloudColor = mix(cloudShadow, cloudLit, clamp(edgeLight, 0.0, 1.0));
          col = mix(col, cloudColor, cloudMask * 0.68);
        }

        // Gentle warm twinkle stars high in the twilight zenith
        if (dir.y > 0.35) {
          float star = hash21(floor(dir.xz / dir.y * 120.0));
          if (star > 0.9965) {
            float twinkle = 0.5 + 0.5 * sin(uTime * 2.1 + star * 900.0);
            col += vec3(0.85, 0.9, 1.0) * smoothstep(0.35, 0.85, dir.y) * twinkle * 0.55;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  return {
    mesh,
    material,
    sunDir,
    setSunDirection(dir: THREE.Vector3) {
      sunDir.copy(dir).normalize();
      material.uniforms.uSunDir.value.copy(sunDir);
    },
    update(elapsed: number) {
      material.uniforms.uTime.value = elapsed;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

/**
 * Generates a rich warm-vs-cool sunset PMREM environment texture so metallic
 * weapons, helmet visors, vehicles, and glossy arena floors reflect real golden
 * horizon highlights and twilight indigo sky tones.
 */
export function buildSunsetEnvironmentTexture(
  pmrem: THREE.PMREMGenerator,
  sunDir: THREE.Vector3
): THREE.Texture {
  const envScene = new THREE.Scene();

  const sky = createSunsetSkyDome(40);
  sky.setSunDirection(sunDir);
  envScene.add(sky.mesh);

  // Subtle emissive ground bounce & architectural light strips for crisp metallic reflections
  const groundBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshBasicMaterial({ color: 0x3b2620 })
  );
  groundBounce.rotation.x = -Math.PI / 2;
  groundBounce.position.y = -4;
  envScene.add(groundBounce);

  const sunCard = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd28a })
  );
  sunCard.position.copy(sunDir).normalize().multiplyScalar(22);
  envScene.add(sunCard);

  const rimCard = new THREE.Mesh(
    new THREE.BoxGeometry(12, 3, 0.5),
    new THREE.MeshBasicMaterial({ color: 0x5c7be8 })
  );
  rimCard.position.set(-sunDir.x * 16, 8, -sunDir.z * 16);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const rt = pmrem.fromScene(envScene, 0.035);

  sky.dispose();
  groundBounce.geometry.dispose();
  (groundBounce.material as THREE.Material).dispose();
  sunCard.geometry.dispose();
  (sunCard.material as THREE.Material).dispose();
  rimCard.geometry.dispose();
  (rimCard.material as THREE.Material).dispose();

  return rt.texture;
}

/**
 * Real-time Screen-Space Ray-Traced Reflection / Bounce Glow + Volumetric Sun
 * Shafts & Sunset Filmic Grading shader pass for EffectComposer.
 */
export const RayTracePostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSunScreenPos: { value: new THREE.Vector2(0.32, 0.62) },
    uSunVisible: { value: 0.0 },
    uRayTraceStrength: { value: 1.0 },
    uSunsetStrength: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform float uRayTraceStrength;
    uniform float uSunsetStrength;
    varying vec2 vUv;

    float calcLuma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    void main() {
      vec4 baseSample = texture2D(tDiffuse, vUv);
      vec3 col = baseSample.rgb;

      if (uRayTraceStrength > 0.01) {
        vec2 texel = 1.0 / max(uResolution, vec2(1.0));

        // 1) Lightweight Screen-Space Global Illumination (SSGI) warm bounce approximation
        // Samples wide neighborhood ring for soft indirect light bleed onto nearby surfaces
        vec3 gi = vec3(0.0);
        float giWeight = 0.0;
        for (int i = 0; i < 6; i++) {
          float ang = float(i) * 1.0471975;
          vec2 dir = vec2(cos(ang), sin(ang));
          vec3 s1 = texture2D(tDiffuse, vUv + dir * texel * 9.0).rgb;
          vec3 s2 = texture2D(tDiffuse, vUv + dir * texel * 22.0).rgb;
          float l1 = smoothstep(0.35, 1.35, calcLuma(s1));
          float l2 = smoothstep(0.45, 1.45, calcLuma(s2));
          gi += s1 * l1 * 0.65 + s2 * l2 * 0.35;
          giWeight += 1.0;
        }
        gi /= giWeight;
        col += gi * 0.11 * uRayTraceStrength;

        // 2) Subtle Screen-Space Ground Reflection hint on lower screen quadrant
        // Mimics glossy sunset sky bounce on wet/metallic combat surfaces
        float floorMask = smoothstep(0.48, 0.06, vUv.y);
        if (floorMask > 0.01) {
          vec2 mirrorUv = vec2(vUv.x, clamp(0.92 - vUv.y * 0.86, 0.02, 0.98));
          vec3 refl = texture2D(tDiffuse, mirrorUv).rgb;
          float reflLum = smoothstep(0.45, 1.5, calcLuma(refl));
          col += refl * reflLum * floorMask * 0.075 * uRayTraceStrength;
        }

        // 3) Subtle crisp local contrast (micro-ray-traced occlusion feel)
        vec3 blurNear = (
          texture2D(tDiffuse, vUv + vec2(texel.x, 0.0) * 1.5).rgb +
          texture2D(tDiffuse, vUv - vec2(texel.x, 0.0) * 1.5).rgb +
          texture2D(tDiffuse, vUv + vec2(0.0, texel.y) * 1.5).rgb +
          texture2D(tDiffuse, vUv - vec2(0.0, texel.y) * 1.5).rgb
        ) * 0.25;
        vec3 detail = col - blurNear;
        col += detail * 0.16 * uRayTraceStrength;

        // 4) Soft volumetric sunset god-rays when looking toward the low sun
        if (uSunVisible > 0.01 && uSunsetStrength > 0.01) {
          vec2 rayDir = (vUv - uSunScreenPos) * (0.68 / 12.0);
          vec2 sampleUv = vUv;
          float illumination = 0.0;
          float decay = 1.0;
          for (int i = 0; i < 12; i++) {
            sampleUv -= rayDir;
            vec3 rs = texture2D(tDiffuse, clamp(sampleUv, 0.0, 1.0)).rgb;
            float bright = smoothstep(0.72, 1.65, calcLuma(rs));
            illumination += bright * decay;
            decay *= 0.88;
          }
          float sunProx = smoothstep(1.35, 0.0, length((vUv - uSunScreenPos) * vec2(1.4, 1.0)));
          vec3 rayColor = vec3(1.0, 0.72, 0.38);
          col += rayColor * (illumination / 12.0) * 0.22 * uSunVisible * uSunsetStrength * uRayTraceStrength * (0.45 + 0.55 * sunProx);
        }
      }

      // 5) Sunset filmic split-tone grading (cool indigo shadows / golden amber highlights)
      if (uSunsetStrength > 0.01) {
        float lum = calcLuma(col);
        vec3 shadowTint = vec3(0.95, 0.96, 1.07);
        vec3 highlightTint = vec3(1.08, 0.98, 0.88);
        vec3 graded = col * mix(shadowTint, highlightTint, smoothstep(0.08, 0.78, lum));
        col = mix(col, graded, 0.65 * uSunsetStrength);
      }

      // 6) Subtle optical vignette framing the horizon
      vec2 centered = (vUv - 0.5) * vec2(1.1, 1.0);
      float vig = smoothstep(0.92, 0.28, dot(centered, centered));
      col *= mix(0.88, 1.0, vig);

      gl_FragColor = vec4(col, baseSample.a);
    }
  `,
};

/**
 * Generates a soft radial contact shadow decal mesh so operators/props sit with
 * smooth ambient penumbra grounding on the concrete helipad.
 */
export function createSoftContactShadow(radius = 1.15, opacity = 0.52): {
  mesh: THREE.Mesh;
  dispose: () => void;
} {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
    grad.addColorStop(0, `rgba(10, 8, 14, ${opacity})`);
    grad.addColorStop(0.55, `rgba(12, 10, 18, ${opacity * 0.48})`);
    grad.addColorStop(1, 'rgba(12, 10, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.018;

  return {
    mesh,
    dispose() {
      tex.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
