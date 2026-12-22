import * as THREE from 'three'
import { box, cylinder, mat } from './geometry'
import { terrainHeight } from './movement'

/** Terrain is a display projection. Actors and landmarks use the same height sampler. */
export function groundHeight(alpine: boolean, x: number, z: number) {
  const highland = terrainHeight(x, z)
  if (alpine || z >= -8) return highland
  const shore = THREE.MathUtils.smoothstep(-z, 8, 23)
  const sand = 0.05 * Math.cos(0.65 * x + 0.18 * z) - 0.15
  return THREE.MathUtils.lerp(highland, sand, shore) - 0.22 * Math.max(0, -z - 26 - Math.sin(x * 0.23))
}

// Seamless value noise for the sky. Compute the cloud density once per canvas,
// leaving the animation loop with a single filtered texture lookup per pixel.
function clouds() {
  const size = 256
  const pixels = new Uint8Array(size * size)
  let seed = 381909
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const fade = (n: number) => n * n * (3 - 2 * n)
  const mix = THREE.MathUtils.lerp
  for (let cells = 4, weight = 124; cells <= 128; cells *= 2, weight *= 0.51) {
    const lattice = Float32Array.from({ length: cells * cells }, random)
    const at = (x: number, y: number) => lattice[(x % cells) + (y % cells) * cells]
    for (let y = 0; y < size; y++) {
      const v = y * cells / size
      const j = Math.floor(v)
      for (let x = 0; x < size; x++) {
        const u = x * cells / size
        const i = Math.floor(u)
        const k = fade(u - i)
        pixels[y * size + x] += Math.floor(weight * mix(
          mix(at(i, j), at(i + 1, j), k), mix(at(i, j + 1), at(i + 1, j + 1), k), fade(v - j),
        ))
      }
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

const worldVertex = `
  varying vec3 worldPoint;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    worldPoint = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
  }
`

export function atmosphere(scene: THREE.Scene, alpine: boolean, textures: Set<THREE.Texture>) {
  const noise = clouds()
  textures.add(noise)
  const sun = new THREE.Vector3(alpine ? 0.46 : -0.53, alpine ? 0.4 : 0.105, -1).normalize()
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(290, 40, 20),
    new THREE.ShaderMaterial({
      depthWrite: false, side: THREE.BackSide,
      uniforms: {
        noise: { value: noise }, sun: { value: sun },
        horizon: { value: new THREE.Color(alpine ? '#deedfc' : '#ffd6aa') },
        zenith: { value: new THREE.Color(alpine ? '#4079a5' : '#32759a') },
      },
      vertexShader: worldVertex,
      fragmentShader: `
        uniform vec3 horizon, zenith, sun;
        uniform sampler2D noise;
        varying vec3 worldPoint;
        void main() {
          vec3 d = normalize(worldPoint - cameraPosition);
          float altitude = max(0., d.y);
          float facing = max(0., dot(d, sun));
          vec3 sky = mix(horizon, zenith, pow(smoothstep(0., 0.63, altitude), 0.36));
          vec2 cloudUv = d.xz / (max(d.y, 0.) + 0.055) * vec2(0.062, 0.092);
          float density = smoothstep(0.46, 0.71, texture2D(noise, cloudUv).r);
          sky = mix(sky, vec3(1.03, 1., 0.95), density * 0.74 * smoothstep(0., 0.17, altitude));
          sky += vec3(1.,0.66,0.32) * (0.53 * pow(facing, 18.) + 1.65 * pow(facing, 490.));
          sky += vec3(5., 3.2, 1.9) * smoothstep(0.9998, 0.99993, facing);
          gl_FragColor = vec4(sky, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  )
  sky.renderOrder = -1
  scene.add(sky)
  if (alpine) return () => {}
  const clock = { value: 0 }
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(430, 192),
    new THREE.ShaderMaterial({
      uniforms: { noise: { value: noise }, sun: { value: sun }, time: clock },
      vertexShader: worldVertex,
      fragmentShader: `
        uniform sampler2D noise;
        uniform vec3 sun;
        uniform float time;
        varying vec3 worldPoint;
        void main() {
          vec3 ray = normalize(worldPoint - cameraPosition);
          vec2 uv = worldPoint.xz;
          float wave = texture2D(noise, uv * vec2(.08, .42) + vec2(.005,-.034)*time).r - .5;
          float chop = texture2D(noise, uv * vec2(.32, .92) - vec2(.013,.018)*time).r - .5;
          vec3 n = normalize(vec3(.14 * wave, 1., .13 * chop + .13 * wave));
          float distanceFog = smoothstep(55., 196., length(cameraPosition - worldPoint));
          float fresnel = pow(1. - max(0., dot(-ray, n)), 4.);
          float glitter = pow(max(dot(reflect(ray, n), sun), 0.), 1450.);
          vec3 color = mix(vec3(.012,.18,.2), vec3(.12,.32,.45), fresnel);
          color += vec3(1.,.71,.39) * glitter * 2.4 + vec3(.13,.34,.39) * wave;
          float tide = -uv.y + sin(.38 * uv.x) + 1.8 * wave;
          color += .35 * (1. - smoothstep(26.,29.,tide));
          color = mix(color, vec3(.78,.71,.6), distanceFog);
          gl_FragColor = vec4(color, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  )
  sea.rotation.x = -Math.PI / 2
  sea.position.set(0, -0.34, -121)
  scene.add(sea)
  return (dt: number) => { clock.value += dt }
}

/** A rocky headland well beyond the playable area provides a stable visual bearing. */
export function headland(scene: THREE.Scene, random: () => number) {
  const basalt = mat('#45515b', 0.97)
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), basalt, 124)
  const pose = new THREE.Object3D()
  for (let i = 0; i < rocks.count; i++) {
    const angle = random() * Math.PI * 2
    const radius = random() * 10
    const far = i >= 48
    const x = far ? -105 + random() * 196 : -3 + Math.sin(angle) * radius
    const z = far ? -108 - 14 * Math.cos(x * 0.12) : -55 + radius * 0.54 * Math.cos(angle)
    const h = far ? Math.max(0.4, 7 + 4.5 * Math.sin(0.085 * x) + 3 * Math.sin(.28 * x)) : 3.2 - radius * 0.19
    pose.position.set(x, -0.84, z)
    pose.scale.set(far ? 10 : 2.4, h, far ? 9 : 3.5)
    pose.rotation.set(0.04 * random(), angle, (random() - 0.5) * 0.28)
    pose.updateMatrix()
    rocks.setMatrixAt(i, pose.matrix)
    rocks.setColorAt(i, new THREE.Color().setScalar(0.76 + random() * 0.48))
  }
  scene.add(rocks)
  const tower = new THREE.Group()
  tower.position.set(-3, 1.95, -55)
  const warm = mat('#f3ebd7')
  const red = mat('#b74129')
  const iron = mat('#364651', 0.38, 0.46)
  cylinder(tower, 1.7, 2.3, 0.75, [0, 0, 0], iron, 16)
  for (let i = 0; i < 3; i++)
    cylinder(tower, 1.24 - i * 0.16, 1.4 - i * 0.16, 2.7, [0, 1.65 + i * 2.7, 0], i === 1 ? red : warm)
  cylinder(tower, 1.41, 1.05, 0.47, [0, 8.55, 0], iron, 16)
  cylinder(tower, 0.72, 0.72, 1.4, [0, 9.4, 0],
    new THREE.MeshStandardMaterial({ color: '#ffdc88', emissive: '#ffa640', emissiveIntensity: 2.4 }), 12)
  cylinder(tower, 0.12, 1, 0.72, [0, 10.44, 0], red, 12)
  cylinder(tower, 0.035, 0.055, 1.3, [0, 11.2, 0], iron, 6)
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3
    cylinder(tower, 0.05, 0.05, 1.46, [0.75 * Math.cos(a), 9.4, 0.75 * Math.sin(a)], iron, 5)
  }
  for (const [y, depth] of [[2, 1.32], [6.8, 1.03]]) box(tower, [0.38, 0.83, 0.13], [0, y, depth], iron)
  scene.add(tower)
}
