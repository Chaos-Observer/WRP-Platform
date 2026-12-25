import { useId } from 'react'
import type { Playable } from './worlds'

/** Small original landscape illustrations. Loading the directory requires no WebGL. */
export function WorldArt({ id }: { id: Playable['id'] }) {
  const gradient = useId()
  const sky = {
    pelagos: ['#165780', '#91e5e3'],
    alpine: ['#253864', '#b9c9e7'],
    helios: ['#593963', '#ffa273'],
    'orbital-city': ['#050918', '#304a78'],
  }[id]
  return (
    <svg
      viewBox="0 0 360 176"
      className="catalog-art"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id={gradient} x2="0" y2="1">
          <stop stopColor={sky[0]} />
          <stop offset="1" stopColor={sky[1]} />
        </linearGradient>
      </defs>
      <rect width="360" height="176" fill={`url(#${gradient})`} />
      <g fill="#e1f4ff" opacity=".8">
        <circle cx="92" cy="50" r="1" />
        <circle cx="180" cy="25" r="1.3" />
        <circle cx="269" cy="52" r=".9" />
        <circle cx="246" cy="18" r=".7" />
        <circle cx="128" cy="21" r="1" />
        <circle cx="316" cy="65" r="1.2" />
      </g>
      {id === 'pelagos' && (
        <>
          <circle cx="235" cy="64" r="33" fill="#ebffed" />
          <path d="M0 94 49 67 86 82 128 52 174 87 213 99 309 63 360 93V176H0Z" fill="#328191" />
          <path d="M88 82 128 52 165 80 136 71 126 78 113 73Z" fill="#ace6d9" />
          <path d="M0 94Q35 88 71 103T165 102Q234 83 360 99V176H0Z" fill="#144859" />
          <path d="M0 106H360V176H0Z" fill="#12a0a8" />
          <ellipse cx="187" cy="141" rx="137" ry="25" fill="#8fe6ca" />
          <ellipse cx="189" cy="142" rx="105" ry="19" fill="#147b97" />
          <path
            d="M0 129Q35 118 89 139L139 166 221 176H0Z M360 126Q310 129 267 155L231 176H360Z"
            fill="#eedca9"
          />
          <path d="M0 106 54 116 93 149 126 162 185 176H0Z M360 105 316 144 267 176H360Z" fill="#13525b" />
          <g stroke="#c3fff1" strokeWidth="1.6" strokeLinecap="round" fill="none">
            <path d="M100 114h46m94 2h45m-174 26h34m49 10h34m-1-18h22m-80 29h25" />
            <path d="m213 92 4-2 4 2m4-5 3-2 4 2" />
          </g>
          <path d="M177 137h23l-5 5h-15Z M188 135v-22l-10 22Zm2-18v18h9Z" fill="#fff3d4" />
        </>
      )}
      {id === 'alpine' && (
        <>
          <circle cx="96" cy="62" r="19" fill="#e4edff" />
          <path d="M0 108 41 68 80 103 141 49 190 96 242 30 314 102 360 61V176H0Z" fill="#657fa3" />
          <path
            d="m104 82 37-33 33 32-23-9-6 7-11-12Zm92 6 46-58 54 54-45-24-9 12-10-12-13 18Z"
            fill="#eefaff"
          />
          <path d="m242 30 54 54-45-24Zm-101 19 33 32-23-9Z" fill="#bfd5ef" />
          <path d="M0 79 82 128 152 94 229 125 297 91 360 120V176H0Z" fill="#344c69" />
          <path d="M0 132Q148 139 232 117T360 127V176H0Z" fill="#dbeaf3" />
          <path d="M0 156 131 139 255 148 360 128V176H0Z" fill="#91abcb" />
          <g fill="#152f4a">
            {[8, 24, 45, 70, 310, 338, 360].map((x, i) => (
              <path
                key={x}
                transform={`translate(${x} 165) scale(${0.8 + (i % 3) * 0.35})`}
                d="M-20 1-10-18H-15L0-56 15-18H10L20 1Z"
              />
            ))}
            <path d="M136 132v-24l20-12 21 12v24Z" />
          </g>
          <path d="M134 109 156 94 180 109" stroke="#f5faff" strokeWidth="5" fill="none" />
          <path d="M143 114h8v8h-8zm18 0h8v8h-8Z" fill="#ffd691" />
          <path
            d="M210 130V68m-13 12h26m-26-6v10m26-10v10m-21 45 8-24 8 24"
            stroke="#192e48"
            strokeWidth="3"
            fill="none"
          />
          <circle cx="210" cy="66" r="4" fill="#ff9564" />
        </>
      )}
      {id === 'helios' && (
        <>
          <circle cx="133" cy="85" r="47" fill="#ffd691" />
          <path d="M0 105 65 84 89 101 114 92 170 114 228 99 311 76 360 82V176H0Z" fill="#a45768" />
          <path d="M0 110H360V176H0Z" fill="#6a4a74" />
          <path d="M71 115h127l-51 5H96Zm29 11h78l-60 5Zm-6 10h79l-31 6Zm12 19h53l-39 4Z" fill="#ffa274" />
          <path
            d="M0 88 51 115 73 123 58 128 97 147 55 145 122 176H0Z M360 91 301 94 250 121 201 127 218 138 172 149 223 160 185 176H360Z"
            fill="#393150"
          />
          <path d="m360 102-92 32 41-4-95 46h146Z M0 110 58 139 30 136 85 176H0Z" fill="#201e3d" />
          <path d="M244 127 252 63H264L274 127Z" fill="#edd4b9" />
          <path d="m258 64 6-1 10 64h-13Z" fill="#98576d" />
          <path d="M245 59h26v6h-26zm4-10 9-9 10 9Z" fill="#28203b" />
          <path d="M249 50h18v9h-18Z" fill="#fff7c0" />
          <path d="M249 51 155 43 249 58Z" fill="#ffe7ad" opacity=".48" />
          <path d="M252 79h5v9h-5Zm-2 22h5v9h-5Z" fill="#694357" />
        </>
      )}
      {id === 'orbital-city' && (
        <>
          <circle cx="244" cy="65" r="34" fill="#2e91aa" opacity=".8" />
          <circle cx="244" cy="65" r="42" fill="none" stroke="#6be7dc" strokeWidth="2" opacity=".75" />
          <ellipse cx="180" cy="91" rx="122" ry="28" fill="none" stroke="#efb975" strokeWidth="4" opacity=".9" transform="rotate(-16 180 91)" />
          <ellipse cx="180" cy="91" rx="104" ry="19" fill="none" stroke="#63d9d1" strokeWidth="2" opacity=".8" transform="rotate(-16 180 91)" />
          <g fill="#b8f5f0">
            <rect x="96" y="74" width="7" height="19" rx="2" />
            <rect x="111" y="70" width="8" height="24" rx="2" />
            <rect x="127" y="76" width="6" height="17" rx="2" />
            <rect x="143" y="67" width="9" height="27" rx="2" />
            <rect x="159" y="73" width="7" height="21" rx="2" />
          </g>
          <path d="M60 142h240" stroke="#7ea6cf" strokeWidth="1" opacity=".5" />
        </>
      )}
    </svg>
  )
}
