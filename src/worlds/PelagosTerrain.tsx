import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { PelagosScene } from './pelagos'

function MapView({ scene, phases }: {scene: PelagosScene; phases: number[]}) {
  return <svg viewBox="0 0 33 33" role="img" aria-label="环礁地形图，中心营地通往西、北、东三个地点">
    {scene.height_cm.map((h,i) => <rect key={i} x={i%33} y={Math.floor(i/33)} width="1.03" height="1.03"
      fill={h < -120 ? '#144365' : h < 0 ? '#23798a' : h < 65 ? '#dbc894' : h < 275 ? '#519983' : '#256459'}/>)}
    <path d="M7.5 16.5 H25.5 M16.5 16.5 V7.5" stroke="#fff5c8" strokeWidth=".15" strokeDasharray=".45 .2"/>
    {scene.sites.map(([x,z],i) => <circle key={i} cx={x+.5} cy={z+.5} r=".65" fill={['#ffbf55','#fff','#57ffb2'][phases[i]]} stroke="#132d35" strokeWidth=".14"/>)}
    <rect x="16" y="16" width="1" height="1" fill="white"/>
  </svg>
}

export default function PelagosTerrain({scene, phases}: {scene:PelagosScene; phases:number[]}) {
  const mount=useRef<HTMLDivElement>(null)
  const [flat,setFlat]=useState(false)
  const [failed,setFailed]=useState(false)
  const phaseKey=phases.join('')
  const markers=useRef<T.Mesh<T.CylinderGeometry,T.MeshStandardMaterial>[]>([])
  const draw=useRef<()=>void>(()=>{})
  useEffect(()=>{
    if(flat || failed || !mount.current) return
    const host=mount.current
    let renderer:T.WebGLRenderer
    try { renderer=new T.WebGLRenderer({antialias:true,alpha:false}) } catch {setFailed(true);return}
    const lost=(event:Event)=>{ event.preventDefault();setFailed(true) }
    renderer.domElement.addEventListener('webglcontextlost',lost)
    renderer.domElement.setAttribute('aria-label','环礁三维地形，可拖动旋转与缩放')
    host.appendChild(renderer.domElement)
    renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
    renderer.toneMapping=T.ACESFilmicToneMapping
    const world=new T.Scene()
    world.background=new T.Color('#c9e4ec')
    world.fog=new T.FogExp2(0xb4d6e5,.012)
    const camera=new T.PerspectiveCamera(42,1,.1,160)
    camera.position.set(6,34,35)
    const controls=new OrbitControls(camera,renderer.domElement)
    controls.enablePan=false
    controls.minDistance=18
    controls.maxDistance=70
    controls.maxPolarAngle=1.26
    controls.target.set(0,1,0)
    controls.update()
    world.add(new T.HemisphereLight(0xfff9eb,0x447582,1.95))
    const sun=new T.DirectionalLight(0xffe1a9,3.7)
    sun.position.set(-18,24,8)
    world.add(sun)
    const land=new T.PlaneGeometry(32,32,32,32)
    land.rotateX(-Math.PI/2)
    const colors:number[]=[]
    const p=land.attributes.position
    scene.height_cm.forEach((h,i)=>{
      p.setY(i,h/100)
      const c=new T.Color(h < -120 ? '#216b73' : h<0 ? '#53c9bb' : h<75 ? '#efd899' : h<250 ? '#82ae58' : h<430 ? '#388668' : '#697f71')
      c.multiplyScalar(.9+(i*17%31)/150).toArray(colors,3*i)
    })
    land.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    land.computeVertexNormals()
    world.add(new T.Mesh(land,new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.94})))
    const water=new T.Mesh(new T.PlaneGeometry(165,165),new T.MeshStandardMaterial({color:0x168eaa,transparent:true,opacity:.74,roughness:.31}))
    water.rotation.x=-Math.PI/2
    world.add(water)
    const forest=new T.InstancedMesh(new T.ConeGeometry(.29,1.1,7),new T.MeshStandardMaterial({color:0x22604e,flatShading:true}),1089)
    const transform=new T.Object3D()
    let count=0
    scene.height_cm.forEach((h,i)=>{
      const x=i%33-16,z=Math.floor(i/33)-16
      if(!x||!z||h<125||h>440||(i*31+scene.seed)%7>3)return
      transform.position.set(x,h/100+.35,z)
      transform.scale.y=.8+(i%5)*.18
      transform.updateMatrix()
      forest.setMatrixAt(count++,transform.matrix)
    })
    forest.count=count
    world.add(forest)
    markers.current=scene.sites.map(([x,z])=>{
      const marker=new T.Mesh(new T.CylinderGeometry(.19,.27,3,12),new T.MeshStandardMaterial({emissiveIntensity:.48}))
      marker.position.set(x-16,scene.height_cm[z*33+x]/100+1.5,z-16)
      world.add(marker)
      return marker
    })
    const camp=new T.Mesh(new T.SphereGeometry(.85,16,8,0,Math.PI*2,0,Math.PI/2),new T.MeshStandardMaterial({color:0xf7f2df}))
    camp.position.y=scene.height_cm[544]/100
    world.add(camp)
    const paint=()=>renderer.render(world,camera)
    draw.current=paint
    controls.addEventListener('change',paint)
    const resize=()=>{
      const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight)
      renderer.setSize(w,h,false)
      camera.aspect=w/h; camera.updateProjectionMatrix();paint()
    }
    const observer=new ResizeObserver(resize)
    observer.observe(host);resize()
    return ()=>{
      draw.current=()=>{}
      markers.current=[]
      observer.disconnect()
      controls.removeEventListener('change',paint);controls.dispose()
      renderer.domElement.removeEventListener('webglcontextlost',lost)
      world.traverse(object=>{
        if(object instanceof T.Mesh) {
          object.geometry.dispose()
          object.material.dispose()
          if(object instanceof T.InstancedMesh)object.dispose()
        }
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
  },[scene,flat,failed])
  useEffect(()=>{
    markers.current.forEach((marker,i)=>{
      marker.material.color.set([0xff9f21,0xfafaff,0x33ff89][Number(phaseKey[i])])
      marker.material.emissive.copy(marker.material.color)
    })
    draw.current()
  },[scene,phaseKey,flat,failed])
  return <div className="play-stage reef-view">
    {flat||failed ? <MapView scene={scene} phases={phases}/> : <div ref={mount} className="reef-mount"/>}
    <div className="stage-overlay stage-location"><span>PELAGOS / {scene.seed}</span><strong>沧海环礁</strong></div>
    {failed ? <span className="stage-prompt">三维视图不可用，已切换为地图</span> :
      <button className="reef-switch" onClick={()=>setFlat(!flat)}>{flat?'返回三维视图':'切换到地图'}</button>}
  </div>
}
