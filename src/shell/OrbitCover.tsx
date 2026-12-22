// Deterministic cover art. This view does not initialize a 3D engine or contact a node.
const stars = Array.from({ length: 172 }, (_, index) => {
  const value = (n: number) => {
    const f = Math.sin(12.9898 * n + 78.233) * 43758.5453
    return f - Math.floor(f)
  }
  return {
    cx: value(2 * index) * 560, cy: value(2 * index + 1) * 450,
    r: .28 + .99 * value(index + 420) ** 3, opacity: .25 + .75 * value(index + 640),
  }
})

export function OrbitCover() {
  return (
    <div className="hero-scene" role="img" aria-label="一颗有海洋、云层和夜间灯火的星球，轨道上有一座空间站">
      <svg className="starfield" viewBox="0 0 560 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {stars.map((star, i) => <circle key={i} {...star} fill={i % 4 ? '#dce8ff' : '#ffdeb7'} />)}
      </svg>
      <div className="hero-ring ring-a" />
      <div className="hero-ring ring-b" />
      <div className="hero-planet" />
      <svg className="station" viewBox="0 0 102 42" aria-hidden="true">
        <path stroke="#aea9c4" strokeWidth="2" d="M2 20h98M51 3v36M40 21v14" />
        {[2, 20, 67, 85].map(x => (
          <g key={x} transform={'translate(' + x + ',0)'}>
            <rect x="0" y="6" width="15" height="28" rx="1" fill="#52649f" stroke="#b7c7ee" />
            <path d="M7.5 6v28M0 12h15M0 19h15M0 26h15" stroke="#829adb" strokeWidth=".75" />
            <path d="M0 6h15" stroke="#fff1d6" strokeWidth="1.5" />
          </g>
        ))}
        <rect x="38" y="14" width="26" height="12" rx="5" fill="#929cb8" />
        <rect x="38" y="14" width="26" height="6" rx="3" fill="#e3eafd" />
        <rect x="46" y="6" width="10" height="28" rx="2" fill="#a3b2d4" stroke="#d6e0f8" />
        <path d="M46 11h10m-10 15h10" stroke="#575d8d" strokeWidth="3" />
        <circle cx="50" cy="19" r="4" fill="#eef5ff" />
        <circle cx="51" cy="3" r="2.3" fill="#ffc896" />
      </svg>
      <div className="scene-label label-top"><span>01 / ORBIT</span><b>星球与轨道</b></div>
      <div className="scene-label label-bottom"><span>WORLD ATLAS</span><b>概念插画</b></div>
    </div>
  )
}
