import * as T from '/three.js'

const canvas = document.querySelector('#space')
const gl = canvas.getContext('webgl2',{antialias:true,alpha:true})
if(gl) init()
else document.querySelector('.hero p').textContent='使用下方资源列表选择目标。'

function init(){
  const renderer = new T.WebGLRenderer({canvas,context:gl,antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const scene = new T.Scene(), group = new T.Group()
  scene.add(group)
  const camera = new T.PerspectiveCamera(39,1,.1,80)
  camera.position.set(0,3.7,7.4)
  camera.lookAt(0,0,0)
  const light = new T.DirectionalLight(0xffe3cc,3)
  light.position.set(-4,6,3)
  scene.add(new T.HemisphereLight(0xceeaff,0x58538c,1.8),light)
  function mesh(geometry,color,x,y,z,emission=0){
    const material = new T.MeshStandardMaterial({color,metalness:.44,roughness:.47,emissive:emission})
    const obj = new T.Mesh(geometry,material)
    obj.position.set(x,y,z)
    group.add(obj)
    return obj
  }
  function ring(radius,width,color,y){
    const obj = mesh(new T.TorusGeometry(radius,width,10,96),color,0,y,0,color)
    obj.rotation.x = Math.PI/2
    return obj
  }
  const stars = new T.BufferGeometry()
  stars.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:3600},()=>Math.random()*40-20),3))
  scene.add(new T.Points(stars,new T.PointsMaterial({size:.04,color:0xb8d9ff})))
  const sphere = mesh(new T.SphereGeometry(15,64,32),0x243a80,0,-17,-1,0x102458)
  group.remove(sphere)
  scene.add(sphere)
  const orbit = ring(2.59,.02,0x278ace,-.45)
  ring(2.11,.06,0xff9955,-.34)
  mesh(new T.CylinderGeometry(2.05,1.6,.36,12),0x39567a,0,-.54,0)
  mesh(new T.CylinderGeometry(.42,.82,1.65,8),0x7893b3,0,.43,-.53)
  ring(.76,.045,0x55eadd,.17)
  const towers = []
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16, h=.25+((i*17)%11)*.09
    const x=Math.sin(a)*1.85, z=Math.cos(a)*1.85
    const block = mesh(new T.BoxGeometry(.25,h,.32),0x647ba0,x,h/2-.36,z)
    block.rotation.y=a
    towers.push(block,mesh(new T.BoxGeometry(.18,.05,.18),0xfece91,x,h-.32,z,0xff9851))
  }
  const gems = [0x36dfff,0xc981ff,0xffb757].map((color,i)=>{
    const x=(i-1)*1.5
    const obj=mesh(new T.OctahedronGeometry(.43),color,x,1.04,1.1,color)
    obj.scale.y=1.45
    obj.material.emissiveIntensity=.36
    mesh(new T.CylinderGeometry(.48,.39,.18,12),0x647292,x,.08,1.1)
    return obj
  })
  const halo = ring(.5,.035,0xffdc91,.23)
  let world=0
  function render(){
    renderer.render(scene,camera)
  }
  function resize(){
    const w=canvas.clientWidth, h=canvas.clientHeight
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    camera.setViewOffset(w,h,-w*.2,0,w,h)
    group.scale.setScalar(Math.min(1,w/h*.36))
    render()
  }
  new ResizeObserver(resize).observe(canvas)
  function update({state,item}){
    world=state.world
    scene.background=new T.Color(world?0x191335:0x081831)
    sphere.material.emissive.setHex(world?0x4f245c:0x102458)
    orbit.material.emissive.setHex(world?0xef8b7c:0x278ace)
    towers.forEach(t=>t.visible=!!world)
    gems.forEach((obj,i)=>{
      obj.position.y=state.items[i]<0?1.04:.47
      obj.material.emissiveIntensity=state.items[i]<0?.36:0
      obj.scale.setScalar(state.items[i]<0?1:.58)
      obj.scale.y*=1.45
    })
    halo.position.set(gems[item].position.x,.22,1.1)
    render()
  }
  window.addEventListener('wrp-scene',e=>update(e.detail))
  if(window.liveView) update(window.liveView)
  let start
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId)
    start=[e.clientX,group.rotation.y]
  }
  canvas.onpointermove=e=>{
    if(!start)return
    group.rotation.y=start[1]+(e.clientX-start[0])*.012
    render()
  }
  canvas.onpointercancel=()=>{start=null}
  canvas.onpointerup=e=>{
    if(!start)return
    const moved=Math.abs(e.clientX-start[0])
    start=null
    if(moved>5)return
    const box=canvas.getBoundingClientRect()
    const ray=new T.Raycaster()
    ray.setFromCamera({x:(e.clientX-box.left)/box.width*2-1,y:1-2*(e.clientY-box.top)/box.height},camera)
    const hit=ray.intersectObjects(gems)[0]
    if(hit)document.getElementById('items').children[gems.indexOf(hit.object)]?.click()
  }
  canvas.tabIndex=0
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    camera.zoom=Math.max(.6,Math.min(2.8,camera.zoom*Math.exp(-e.deltaY*.001)))
    camera.updateProjectionMatrix()
    render()
  },{passive:false})
  canvas.onkeydown=e=>{
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault()
    const dx=(e.key==='ArrowRight')-(e.key==='ArrowLeft')
    const dy=(e.key==='ArrowUp')-(e.key==='ArrowDown')
    group.rotation.y+=dx*.16
    group.rotation.x=Math.min(1,Math.max(-.7,group.rotation.x+dy*.1))
    render()
  }
  resize()
  canvas.parentElement.classList.add('live')
}
