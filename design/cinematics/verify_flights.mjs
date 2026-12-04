// Run at the project root with node design/cinematics/verify_flights.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const layoutOnly = process.argv.includes('--layout')
const motionOnly = process.argv.includes('--motion-only')
if (layoutOnly) console.log = console.error
const json = path => JSON.parse(readFileSync(root + path, 'utf8'))
const flights = Object.fromEntries(['flight_in', 'flight_out'].map(name =>
  ['../../../design/cinematics/' + name + '.json', json('design/cinematics/' + name + '.json')]))

const { outputFiles } = await build({
  stdin: {
    contents: `export * from './src/world/opening/cinematics';
      export * from './src/world/opening/skyline'; export * from './src/world/opening/SkylineCity';`,
    resolveDir: root,
  },
  bundle: true, format: 'esm', platform: 'node', write: false, jsx: 'transform',
  define: { 'import.meta.env.DEV': 'false' },
  tsconfigRaw: { compilerOptions: { jsx: 'react', baseUrl: root, paths: { '@/*': ['src/*'] } } },
  plugins: [{
    name: 'headless-skyline',
    setup(plugin) {
      plugin.onResolve({ filter: /^three(?:\/.*)?$/ }, ({ path }) => ({ path: import.meta.resolve(path), external: true }))
      plugin.onResolve({ filter: /^(react|@react-three\/fiber)$/ }, ({ path }) => ({ path, namespace: 'headless' }))
      plugin.onLoad({ filter: /.*/, namespace: 'headless' }, () => ({ contents: `
        export const useFrame = () => {};
        export const useMemo = create => create();
        export const useEffect = () => {};
        export const useRef = current => ({ current });
        export const useState = initial => [typeof initial === 'function' ? initial() : initial, () => {}];
        export default { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) };
      ` }))
      plugin.onLoad({ filter: /[\/\\]cinematics\.ts$/ }, ({ path }) => ({
        contents: readFileSync(path, 'utf8').replace(/import\.meta\.glob\([^\n]+/,
          JSON.stringify(flights) + ' as Record<string, unknown>'),
        loader: 'ts',
      }))
    },
  }],
})
const world = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const { CineSampler, newCineSample, loadCinematic, SKY_LANES, STPAD, LPAD, OPEN_OFFSET } = world
const canvasContext = new Proxy({}, { get: () => () => {} })
globalThis.document = { createElement: () => ({ getContext: () => canvasContext }) }
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} })
globalThis.ProgressEvent ??= class ProgressEvent {}

const vec = (x, y, z) => new THREE.Vector3(x, y, z)
const loader = new GLTFLoader()
async function asset(name) {
  const file = readFileSync(root + 'public/models/' + name + '.glb')
  const glb = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
  assert(!glb.extensionsUsed?.some(e => /draco|meshopt/i.test(e)))
  const data = await loader.parseAsync(Uint8Array.from(file).buffer, '')
  return { ...data, size: file.length, glb }
}

const [shuttle, pilot, researcher, station, pad] = await Promise.all(
  ['shuttle', 'pilot', 'researcher', 'station', 'labpad'].map(asset))
// Decimal byte budgets for the accepted realistic pilot (1,930,004 bytes).
// The proposed texture downscale has not landed in public/models: allow 2 MB
// for this pilot and 2.5 MB for the pair, without relaxing unrelated assets.
const pilotByteLimit = 2_000_000
const shuttlePilotByteLimit = 2_500_000
const exactClips = [
  [shuttle, ['RampOpen','RampClose','GearDown','GearUp','Hover','EngineSpool','CabinShake','EngineGlow','NavBlink','WingsFold','WingsDeploy']],
  [pilot, ['Idle','TurnToCabin','TurnBack','ThrottlePush']],
  [researcher, ['Idle','Walk','Wave','Talk','Shrug']],
]
for (const [model, clips] of exactClips) {
  const limit = model === shuttle ? 2_200_000 : model === pilot ? pilotByteLimit : 1_500_000
  assert(model.size <= limit, `${model.scene.children[0].name}: ${model.size} bytes exceeds ${limit}`)
  assert.deepEqual(model.animations.map(a => a.name).sort(), clips.sort())
  assert(model.animations.every(a => a.duration > 0 && a.tracks.length > 0))
  console.log(model.scene.children[0].name, model.size, 'bytes', model.animations
    .map(a => `${a.name} ${a.duration.toFixed(2)}s`).join(', '))
}

const ship = shuttle.scene
const node = name => {
  const obj = ship.getObjectByName(name)
  assert(obj, 'missing shuttle node ' + name)
  return obj
}
for (const name of ['Shuttle','Hull','Wings','Fin','Cockpit','Cabin','Ramp','Gear','Engines','Lights','CamSeat',
  'CamCopilot','ExitSeatRise','ExitStand','ExitCockpitDoor','ExitAisle','ExitRearDoor','ExitRampHinge','ExitRampTip','ExitRampFoot',
  'CamRampTop','CamRampBottom','CamCockpit','PilotSeat','ThrustL','ThrustR',
  'Light_Cabin','Light_Cockpit','Light_Ramp','Light_Landing',
  'EngineGlowL','EngineGlowR','NavLightL','NavLightR','Beacon']) node(name)
assert(node('Shuttle').position.length() < .0001)
assert(node('Gear').scale.distanceTo(vec(1,1,1)) < .001)
assert(Math.abs(pilot.animations.find(a => a.name === 'TurnToCabin').duration - 1.5) < .001)
for (const name of ['Torso','Head','ArmL','ArmR','LegL','LegR']) assert(researcher.scene.getObjectByName(name))
const researcherBox = new THREE.Box3().setFromObject(researcher.scene, true)
assert(Math.abs(researcherBox.max.y - researcherBox.min.y - 1.78) < .001, researcherBox.max.y)
assert(Math.abs(researcherBox.min.y) < .001)
const screens = shuttle.glb.nodes.filter(n => n.name?.startsWith('Screen_'))
assert(screens.length >= 6)
const materials = screens.map(n => {
  const [p, ...extra] = shuttle.glb.meshes[n.mesh].primitives
  assert(!extra.length)
  assert.equal(shuttle.glb.accessors[p.attributes.POSITION].count, 4)
  const uv = shuttle.glb.accessors[p.attributes.TEXCOORD_0]
  assert(uv && uv.count === 4)
  const attribute = node(n.name).geometry.getAttribute('uv')
  const uvValues = Array.from({ length: attribute.count }, (_,i) => [attribute.getX(i), attribute.getY(i)]).flat().map(v => Math.round(v * 1e6) / 1e6)
  const corners = new Set(Array.from({ length: 4 }, (_,i) => uvValues.slice(i*2,i*2+2).join(',')))
  assert.deepEqual([...corners].sort(), ['0,0','0,1','1,0','1,1'])
  return p.material
})
assert.equal(materials.length, new Set(materials).size)
for (const name of ['glass_canopy','glass_window'])
  assert(shuttle.glb.materials.some(m => m.name === name && m.alphaMode === 'BLEND'))

ship.updateMatrixWorld(true)
const anchor = name => node(name).getWorldPosition(vec())
assert(anchor('CamSeat').distanceTo(vec(-1.1,1.92,1.46)) < .001)
assert(anchor('PilotSeat').distanceTo(vec(-.62,1.18,-3.55)) < .001)
// A plain Object3D clone leaves skinned meshes pointing at the source bones.
// Match the runtime's seated Idle pose on an independently cloned skeleton.
const pilots = cloneSkeleton(pilot.scene)
node('PilotSeat').add(pilots)
const pilotMixer = new THREE.AnimationMixer(pilots)
pilotMixer.clipAction(pilot.animations.find(a => a.name === 'Idle')).play()
pilotMixer.update(0)
function posedPilotBounds() {
  ship.updateMatrixWorld(true)
  pilots.traverse(o => {
    if (!o.isSkinnedMesh) return
    o.skeleton.update()
    // Refresh the mesh cache too: bounds must describe current skinned vertices,
    // never the loader's bind-pose or an earlier frame's cached box. Box3's
    // precise pass below also reads skinned vertices in world space.
    o.computeBoundingBox()
  })
  return new THREE.Box3().setFromObject(pilots, true)
}
const sitsInSeat = box => box.min.y > .72 && box.max.y < 2.15 && box.max.x < -.25
const pilotBox = posedPilotBounds()
console.log('Seated Idle pilot bounds (m)', { min: pilotBox.min.toArray(), max: pilotBox.max.toArray() })
assert(sitsInSeat(pilotBox), 'pilot must sit wholly over the deck and in the left seat')
for (const [side,sign] of [['L',-1],['R',1]]) {
  const wristNode = pilots.getObjectByName('Wrist'+side)
  assert(wristNode, 'missing pilot wrist ' + side)
  const wrist = wristNode.getWorldPosition(vec())
  const grip = vec(-.62+sign*.20,1.613,-4.16)
  const distance = wrist.distanceTo(grip)
  console.log('Wrist'+side, wrist.toArray(), 'grip distance (m)', distance)
  assert(distance < .075, 'pilot must reach both yoke grips')
  assert(wrist.clone().add(vec(0,0,.20)).distanceTo(grip) >= .075, 'grip check must reject a 20 cm offset')
}
// Regression probes use the same fresh-bounds path as the real seat check.
// Restore the pose afterwards; no asset or flight state is changed.
const seatedPosition = pilots.position.clone()
for (const offset of [vec(1,0,0),vec(0,1,0),vec(0,-1,0)]) {
  pilots.position.copy(seatedPosition).add(offset)
  assert(!sitsInSeat(posedPilotBounds()), 'seat check must reject a 1 m right/up/down displacement')
}
pilots.position.copy(seatedPosition)
assert(sitsInSeat(posedPilotBounds()), 'seat check must recover after displacement probes')
console.log('Seat displacement and grip offset regression probes passed')
pilotMixer.stopAllAction()
pilots.removeFromParent()
console.log('Shuttle + pilot', shuttle.size+pilot.size, 'bytes; limits', { pilot: pilotByteLimit, combined: shuttlePilotByteLimit })
assert(shuttle.size+pilot.size <= shuttlePilotByteLimit, 'shuttle + pilot byte budget exceeded')
const expectedAnchors = {
  CamCopilot:[.62,1.92,-3.55],ExitSeatRise:[.62,2.37,-3.55],ExitStand:[.62,2.37,-2.65],ExitCockpitDoor:[0,2.37,-2.3],
  ExitAisle:[0,2.37,1],ExitRearDoor:[0,2.37,5.7],ExitRampHinge:[0,2.457,6.03],
  ExitRampTip:[0,1.833,8.46],ExitRampFoot:[0,1.68,8.5],
}
for (const [name,p] of Object.entries(expectedAnchors)) {
  assert(anchor(name).distanceTo(vec(...p)) < .0001, name+' exported transform')
  console.log('Exported eye anchor',name,anchor(name).toArray())
}
assert(anchor('ExitRearDoor').distanceTo(anchor('CamRampTop')) < .0001)
assert(anchor('ExitRampFoot').distanceTo(anchor('CamRampBottom')) < .0001)
const anchorPositions = new Map(['CamSeat','CamRampTop','CamRampBottom',...Object.keys(expectedAnchors)].map(n => [n, anchor(n)]))
const resolve = name => anchorPositions.get(name) ?? null

const city = world.SkylineCity({ content: { profile: { email: '' } }, projectShowcase: { material: null }, reducedMotion: true })
const [buildingPrimitives, , , signPrimitives, boards, hire] = city.children
const buildingBoxes = []
for (const { props: { object } } of buildingPrimitives) {
  const positions = object.geometry.getAttribute('position')
  assert.equal(positions.count % 30, 0, 'opening/geo.box must emit five faces')
  for (let start = 0; start < positions.count; start += 30) {
    const box = new THREE.Box3()
    for (let i = start; i < start + 30; i++) box.expandByPoint(vec().fromBufferAttribute(positions, i))
    buildingBoxes.push(box)
  }
}
const signBoxes = signPrimitives.map(({ props }) => new THREE.Box3().setFromObject(props.object))
function boardBoxes(group) {
  const [x,y,z] = group.props.position
  const yaw = group.props.rotation[1]
  const q = new THREE.Quaternion().setFromAxisAngle(vec(0,1,0), yaw)
  return group.children.filter(m => m.type === 'mesh').map(({ props, children }) => {
    const geom = props.geometry ?? children.find(e => /Geometry$/.test(e.type))
    const size = geom.props?.args ?? [geom.parameters.width,geom.parameters.height,geom.parameters.depth ?? .002]
    const center = vec(...(props.position ?? [0,0,0])).applyQuaternion(q).add(vec(x,y,z))
    const half = vec(size[0]/2,size[1]/2,(size[2] ?? .002)/2)
    return {
      center,
      bounds: new THREE.Box3(half.clone().negate(),half).applyMatrix4(new THREE.Matrix4().compose(center, q, vec(1,1,1))),
    }
  })
}
const billboards = boards.flatMap(boardBoxes)
const cityBoxes = [...buildingBoxes, ...signBoxes, ...billboards.map(b => b.bounds), ...boardBoxes(hire).map(b => b.bounds)]
if (layoutOnly) {
  const layout = JSON.stringify({
    buildings: buildingBoxes.map(b => [...b.min.toArray(), ...b.max.toArray()]),
    bodies: buildingPrimitives[0].props.object.geometry.getAttribute('position').count / 30,
  })
  await new Promise(resolve => process.stdout.write(layout, resolve))
  process.exit(0)
}

// Pad GLBs merge structures with the deck. Test the actual above-deck surfaces,
// excluding painted marks and recessed lights that are part of the walking surface.
const supports = []
for (const [model, at, yaw] of [[station,vec(0,40,0),0],[pad,LPAD,Math.PI]]) {
  model.scene.position.copy(at)
  model.scene.rotation.y = yaw
  model.scene.updateMatrixWorld(true)
  model.scene.traverse(o => {
    if (!o.isMesh) return
    const a = vec(), b = vec(), c = vec()
    const vertices = []
    const { index } = o.geometry
    const position = o.geometry.getAttribute('position')
    const get = (i,v) => v.fromBufferAttribute(position,index ? index.getX(i) : i).applyMatrix4(o.matrixWorld)
    for (let i=0; i<(index?.count ?? position.count); i+=3) {
      get(i,a); get(i+1,b); get(i+2,c)
      if (Math.max(a.y,b.y,c.y) > at.y+.075) vertices.push(...a.toArray(),...b.toArray(),...c.toArray())
    }
    if (!vertices.length) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
    geometry.computeBoundingBox()
    supports.push({ name:o.name, station:model===station,box:geometry.boundingBox, bvh:new MeshBVH(geometry) })
  })
}

const gap = (a,b) => Math.hypot(
  Math.max(0, a.min.x-b.max.x, b.min.x-a.max.x),
  Math.max(0, a.min.y-b.max.y, b.min.y-a.max.y),
  Math.max(0, a.min.z-b.max.z, b.min.z-a.max.z))
const temporary = new THREE.Box3()
const hullMeshes = []
ship.traverse(o => {
  if (o.isMesh && !o.name.startsWith('Flame')) {
    o.geometry.computeBoundingBox()
    o.geometry.boundsTree ??= new MeshBVH(o.geometry, { indirect: true })
    hullMeshes.push(o)
  }
})
const gear = node('Gear')
const ramp = node('Ramp')
assert(ramp.position.distanceTo(vec(0,.72,5.96)) < .001)
assert(gear.position.distanceTo(vec(0,.52,0)) < .001)
const samplerState = newCineSample()
const ray = new THREE.Raycaster()
const mixer = new THREE.AnimationMixer(ship)
function control(name) {
  const clip = shuttle.animations.find(a => a.name === name)
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  return action
}
const rampOpen = control('RampOpen')
assert(Math.abs(rampOpen.getClip().duration-1.3)<.0001)
assert(Math.abs(shuttle.animations.find(a=>a.name==='RampClose').duration-1.3)<.0001)
const gearDown = control('GearDown')
const wingActions = { deploy: control('WingsDeploy'), fold: control('WingsFold') }
for (const action of [rampOpen,gearDown]) action.play().paused = true
const pilotsAt = ['L','R'].map(side => node('WingPivot'+side))
for (const [i,side] of ['L','R'].entries()) {
  const sign = i === 0 ? -1 : 1
  assert(pilotsAt[i].parent === node('Wings'))
  assert(pilotsAt[i].position.distanceTo(vec(sign*3.17,1.94,3.97)) < .001)
  assert(node('NavLight'+side).parent === pilotsAt[i])
  for (let j=0; j<2; j++) {
    node('HydraulicBarrel'+side+j)
    node('HydraulicRod'+side+j)
  }
}

function checkWingPose(degrees) {
  const rad = degrees*Math.PI/180
  for (const [i,side] of ['L','R'].entries()) {
    const sign = i === 0 ? -1 : 1
    assert(pilotsAt[i].quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(vec(0,0,1),rad*sign)) < .001)
    for (const [j,y] of [-3.26,-4.95].entries()) {
      const pivot = pilotsAt[i]
      const pin = pivot.localToWorld(vec(sign*(4.15-3.17),2.10-1.94,-y-3.97))
      assert(pin.distanceTo(anchor('HydraulicRod'+side+j)) < .004, 'hydraulic rod lost its hinge pin')
    }
  }
}
checkWingPose(78)
const folded = new THREE.Box3().setFromObject(node('Wings'),true)
for (const [name,action] of Object.entries(wingActions)) {
  assert(Math.abs(action.getClip().duration-67/24) < .001)
  action.play().paused = true
  for (const [fraction,angle] of name === 'deploy' ? [[0,78],[55/67,-1.8],[1,0]] : [[0,0],[55/67,79.8],[1,78]]) {
    action.time = action.getClip().duration*fraction
    mixer.update(0)
    ship.updateMatrixWorld(true)
    checkWingPose(angle)
    if (angle === 0) {
      const deployed = new THREE.Box3().setFromObject(node('Wings'),true)
      const metreSpan = deployed.max.x-deployed.min.x
      assert(metreSpan > 17.7 && metreSpan < 18.1)
      console.log('Wing envelope', metreSpan.toFixed(2), 'm deployed,', (folded.max.x-folded.min.x).toFixed(2), 'm folded')
    }
  }
  action.stop()
}

function actuator(cine, type, time, duration, positive) {
  let old = 1, k = 1
  for (const cue of cine.events) {
    if (cue.t > time) break
    if (cue.type !== type) continue
    old = k
    k = cue.value === positive ? 1 : 0
    const u = Math.min(1, (time-cue.t)/duration)
    const ease = u < .5 ? 4*u**3 : 1-(-2*u+2)**3/2
    if (u < 1) return old + (k-old)*ease
  }
  return k
}

let failed = false
for (const name of ['flight_in','flight_out']) {
  const cine = loadCinematic(name)
  const sampler = new CineSampler(cine, resolve)
  const inFlight = name === 'flight_in'
  const eyeHeights = [[11.3,1.92],[20,1.92],[28.8,1.92],[30.5,1.92]]
  for (const [time, height] of eyeHeights)
    assert(Math.abs(sampler.sample(time,samplerState).camPos.y-height) < .00015,
      `${name} eye height at ${time}s must include the seat anchor exactly once`)
  assert.equal(cine.version, 1)
  assert.equal(cine.space, 'opening')
  assert.equal(cine.duration,inFlight ? 52 : 54)
  if (!inFlight) {
    const deployment = cine.events.filter(e => e.type === 'wings' && e.value === 'deploy').at(-1)
    assert(deployment.t + shuttle.animations.find(a => a.name === 'WingsDeploy').duration <= cine.duration,
      'the exterior must show the complete final deployment')
    const final = sampler.sample(cine.duration,samplerState)
    assert.equal(final.space,'world')
    assert(final.camPos.distanceTo(vec(0,41.65,-10)) < .0001,'floor camera must hold on gangway')
    assert(final.shipPos.distanceTo(final.camPos) >= 40,'departing shuttle must clear floor observer')
    const before = sampler.sample(cine.duration-.1,newCineSample())
    assert(final.shipPos.y > before.shipPos.y,'departure must still climb at handoff')
  }
  assert(cine.keyframes.every((k,i,keys) => i === 0 || k.t > keys[i-1].t))
  assert(cine.keyframes.every(k => Math.abs(Math.hypot(...k.shuttle.quat)-1) < .00001))
  assert(cine.events.every((e,i,a) => e.t >= 0 && e.t <= cine.duration && (!i || e.t >= a[i-1].t)))
  const caption = cine.events.find(e => e.type === 'caption')
  assert(caption.en === "Hold tight, we'll be there soon." && caption.zh === "坐稳了，我们马上就到。")
  assert.deepEqual(cine.keyframes[0].shuttle.pos, (inFlight ? STPAD : LPAD).toArray())
  assert(cine.keyframes.some(k => vec(...k.shuttle.pos).distanceTo(inFlight ? LPAD : STPAD) < .00011))
  const last = sampler.sample(cine.duration,samplerState)
  const worldEye = last.space === 'world' ? last.camPos.clone() : last.camPos.clone().applyQuaternion(last.shipQuat).add(last.shipPos)
  const worldLook = last.space === 'world' ? last.camLook.clone() : last.camLook.clone().applyQuaternion(last.shipQuat).add(last.shipPos)
  const raw = json('design/cinematics/'+name+'.json')
  assert(worldEye.distanceTo(vec(...raw.end.spawn)) < .0001,'end.spawn must be last world eye')
  assert(worldLook.distanceTo(vec(...raw.end.look)) < .0001,'end.look must be last world look')
  if(!inFlight) {
    const i=cine.keyframes.findIndex(k=>k.camera.space==='world')
    const a=sampler.sample(cine.keyframes[i-1].t,newCineSample())
    const b=sampler.sample(cine.keyframes[i].t,newCineSample())
    assert(a.camPos.clone().applyQuaternion(a.shipQuat).add(a.shipPos).distanceTo(b.camPos)<.0001,'space boundary eye jump')
    assert(a.camLook.clone().applyQuaternion(a.shipQuat).add(a.shipPos).distanceTo(b.camLook)<.0001,'space boundary gaze jump')
  }
  if (inFlight) {
    assert(last.shipPos.distanceTo(LPAD) < .001)
    assert(vec(0,0,-1).applyQuaternion(last.shipQuat).distanceTo(vec(0,0,1)) < .001)
    const eye = last.camPos.clone().applyQuaternion(last.shipQuat).add(last.shipPos)
    assert(eye.distanceTo(vec(0,50.15,10.2).sub(OPEN_OFFSET)) < .001)
  }

  const wingCues = cine.events.filter(e => e.type === 'wings')
  assert.deepEqual(wingCues.map(e => e.value), inFlight ? ['deploy','fold'] : ['deploy','fold','deploy'])
  const firstLift = cine.events.find(e => e.name === 'shuttle-takeoff')
  const touchdown = cine.events.find(e => e.name === 'shuttle-land')
  assert(wingCues[0].t > firstLift.t && wingCues[1].t + wingActions.fold.getClip().duration < touchdown.t)
  let wingAction = null
  let nextWing = 0
  let cityClearance = Infinity, trafficClearance = Infinity, trafficHullGap = Infinity
  let billboardClearance = Infinity, supportClearance = Infinity, highest = -Infinity
  let cloudSeconds = 0, lowestPadOffset = Infinity, padDebug
  let maxYawRate = 0,maxYawAcceleration = 0,previousYaw,previousRate,maxYawAccelerationTime,maxWalkTime
  let maxWindowAcceleration = 0,maxGazeRate = 0,previousGaze
  let maxWalkSpeed = 0,minEyeClearance = Infinity,minWalkFloorGap = Infinity,maxWalkFloorGap = -Infinity
  let rightWingStationClearance = Infinity
  const rightWingMeshes = new Set()
  node('WingPivotR').traverse(o=>{if(o.isMesh)rightWingMeshes.add(o)})
  const obstructions = new Set()
  const buildingHits = new Map()
  for (let f=0; f<=Math.round(cine.duration*120); f++) {
    const t = f/120
    const { shipPos, shipQuat, camPos, camLook } = sampler.sample(t,samplerState)
    assert(camLook.distanceTo(camPos)>1,'gaze target must never pass through the eye')
    const gaze=camLook.clone().sub(camPos).normalize()
    if(samplerState.space!=='world')gaze.applyQuaternion(shipQuat)
    if(previousGaze)maxGazeRate=Math.max(maxGazeRate,THREE.MathUtils.radToDeg(gaze.angleTo(previousGaze))*120)
    previousGaze=gaze
    const nose = vec(0,0,-1).applyQuaternion(shipQuat)
    const yaw = Math.atan2(-nose.x,-nose.z)
    if (previousYaw !== undefined) {
      const rate = THREE.MathUtils.radToDeg(Math.atan2(Math.sin(yaw-previousYaw),Math.cos(yaw-previousYaw)))*120
      maxYawRate = Math.max(maxYawRate,Math.abs(rate))
      if (previousRate !== undefined && Math.abs(rate-previousRate)*120 > maxYawAcceleration) {
        maxYawAcceleration = Math.abs(rate-previousRate)*120
        maxYawAccelerationTime = t
      }
      if (t>.1 && t<cine.duration-.1) {
        const yawAt = time => {
          const s=sampler.sample(time,newCineSample())
          const n=vec(0,0,-1).applyQuaternion(s.shipQuat)
          return Math.atan2(-n.x,-n.z)
        }
        const a=yawAt(t-.1),b=yawAt(t),c=yawAt(t+.1)
        const delta=(x,y)=>Math.atan2(Math.sin(x-y),Math.cos(x-y))
        maxWindowAcceleration=Math.max(maxWindowAcceleration,Math.abs(THREE.MathUtils.radToDeg(delta(c,b)-delta(b,a))/.01))
      }
      previousRate = rate
      if (Math.abs(rate) > .05 && Math.min(shipPos.distanceTo(STPAD),shipPos.distanceTo(LPAD)) < 9)
        assert(shipPos.y-Math.min(...[STPAD,LPAD].filter(p => Math.hypot(shipPos.x-p.x,shipPos.z-p.z)<9).map(p=>p.y)) >= 3,
          name+' must complete dock turn at least 3m above deck')
    }
    previousYaw = yaw
    if (t>=12 && t<=30.5) assert(camPos.distanceTo(anchorPositions.get('CamCopilot')) < .001,'stay seated through landing and ramp opening')
    if (t>=31.25 && t<=46) assert(Math.abs(Math.atan2(Math.sin(yaw-(inFlight ? -Math.PI : 0)),Math.cos(yaw-(inFlight ? -Math.PI : 0)))) < .001,'ship must hold dock yaw throughout exit')
    if (t>0 && ((t<=11) || (t>=34.3 && t<=43))) {
      const prev = sampler.sample(t-1/120,newCineSample())
      const speed=camPos.distanceTo(prev.camPos)*120
      if(speed>maxWalkSpeed){maxWalkSpeed=speed;maxWalkTime=t}
    }
    if(motionOnly) continue
    highest = Math.max(highest, shipPos.y)
    if (shipPos.y >= 150) cloudSeconds += 1/120
    ship.position.copy(shipPos)
    ship.quaternion.copy(shipQuat)
    rampOpen.time = actuator(cine,'ramp',t,1.3,'open') * rampOpen.getClip().duration
    gearDown.time = actuator(cine,'gear',t,1.0,'down') * gearDown.getClip().duration
    if (nextWing < wingCues.length && t >= wingCues[nextWing].t) {
      wingAction?.stop()
      wingAction = wingActions[wingCues[nextWing++].value]
      wingAction.reset().play().paused = true
    }
    if (wingAction) wingAction.time = Math.min(wingAction.getClip().duration, t-wingCues[nextWing-1].t)
    mixer.update(0)
    ship.updateMatrixWorld(true)
    if (f%12===0 && (t<11.3 || (t>=12 && t<=43.1))) {
      const eye = camPos.clone().applyQuaternion(shipQuat).add(shipPos)
      for(const o of hullMeshes) {
        if(/glass/.test(o.material?.name ?? ''))continue
        const localEye=eye.clone().applyMatrix4(o.matrixWorld.clone().invert())
        const result=o.geometry.boundsTree.closestPointToPoint(localEye)
        if(result) minEyeClearance=Math.min(minEyeClearance,result.point.clone().applyMatrix4(o.matrixWorld).distanceTo(eye))
      }
      if(t>=32.85 && t<=43.1) {
        ray.set(eye,vec(0,-1,0))
        const floorHit=ray.intersectObjects([...hullMeshes,...station.scene.children,...pad.scene.children],true).find(h=>h.distance>.1)
        if(floorHit){minWalkFloorGap=Math.min(minWalkFloorGap,floorHit.distance);maxWalkFloorGap=Math.max(maxWalkFloorGap,floorHit.distance)}
      }
    }
    const envelope = new THREE.Box3()
    let lowMesh
    for (const o of hullMeshes) {
      temporary.setFromObject(o,true)
      if (temporary.min.y < envelope.min.y) lowMesh = o.name
      envelope.union(temporary)
      for (const { name: obstacle, station:stationFixture,box, bvh } of supports) {
        const rightWing = !inFlight && stationFixture && rightWingMeshes.has(o)
        const limit = rightWing ? Math.max(supportClearance,rightWingStationClearance) : supportClearance
        if (gap(temporary,box) > limit) continue
        const hit = bvh.closestPointToGeometry(o.geometry,o.matrixWorld,{}, {},0,limit)
        if (hit && hit.distance < supportClearance) supportClearance = hit.distance
        if (rightWing && hit) rightWingStationClearance=Math.min(rightWingStationClearance,hit.distance)
        if (hit?.distance < .001) obstructions.add(`${obstacle} / ${o.name} near t=${Math.round(t*2)/2}`)
      }
    }
    for (const box of cityBoxes) {
      const distance = gap(envelope, box)
      cityClearance = Math.min(cityClearance, distance)
      if (distance === 0 && !buildingHits.has(box))
        buildingHits.set(box, [t, shipPos.toArray(), box.min.toArray(), box.max.toArray()])
    }
    for (const board of billboards)
      billboardClearance = Math.min(billboardClearance, shipPos.distanceTo(board.center))
    for (const lane of SKY_LANES) {
      const lateral = lane.a === 'z' ? shipPos.x-lane.x : shipPos.z-lane.z
      trafficClearance = Math.min(trafficClearance, Math.hypot(lateral, shipPos.y-lane.y))
      const p = lane.a === 'z' ? lane.x : lane.z
      const lo = lane.a === 'z' ? envelope.min.x : envelope.min.z
      const hi = lane.a === 'z' ? envelope.max.x : envelope.max.z
      trafficHullGap = Math.min(trafficHullGap, Math.hypot(
        Math.max(0,lo-(p+1.2),p-1.2-hi),
        Math.max(0,envelope.min.y-(lane.y+.85),lane.y-.45-envelope.max.y)))
    }
    for (const padPos of [STPAD,LPAD]) {
      if (Math.hypot(shipPos.x-padPos.x,shipPos.z-padPos.z) < 9 && envelope.min.y-padPos.y < lowestPadOffset) {
        lowestPadOffset = envelope.min.y-padPos.y
        padDebug = [t,lowMesh,shipPos.toArray()]
      }
    }
    if (inFlight && [15,17,20,23,26,28].includes(t)) {
      ray.set(camPos.clone().applyQuaternion(shipQuat).add(shipPos),
        camLook.clone().sub(camPos).normalize().applyQuaternion(shipQuat))
      const hit = ray.intersectObjects(hullMeshes,false).find(h =>
        !h.object.name.startsWith('Glass_') && !/glass/.test(h.object.material?.name ?? '') && h.distance < 10)
      console.log('Sightline', t, hit ? `${hit.object.name} (${hit.object.material?.name}) at ${hit.distance.toFixed(2)} m` : 'clear through glass')
      assert(!hit,'copilot forward city view must clear opaque cockpit geometry')
    }
  }
  console.log(name, `${cine.duration}s, ${cine.keyframes.length} keys, ${cine.events.length} cues`,
    'peak', highest.toFixed(2), 'm, above 150 m for', cloudSeconds.toFixed(2), 's')
  console.log('  minimum clearances (m):', {
    city: +cityClearance.toFixed(2), trafficAxis: +trafficClearance.toFixed(2), trafficHull: +trafficHullGap.toFixed(2),
    billboard: +billboardClearance.toFixed(2), padStructures: +supportClearance.toFixed(2), deck: +lowestPadOffset.toFixed(3),
  })
  console.log('  motion:',{maxYawRate:+maxYawRate.toFixed(3),maxYawAcceleration:+maxYawAcceleration.toFixed(3),maxYawAccelerationTime,maxWindowAcceleration:+maxWindowAcceleration.toFixed(3),maxGazeRate:+maxGazeRate.toFixed(3),maxWalkSpeed:+maxWalkSpeed.toFixed(3),maxWalkTime,endEye:worldEye.toArray(),endLook:worldLook.toArray()})
  if(!motionOnly) {
    console.log('  walk / station wing:',{minEyeClearance,minWalkFloorGap,maxWalkFloorGap,rightWingStationClearance})
    assert(minEyeClearance>=.10,'walking and seated eye must stay clear of opaque surfaces')
    assert(minWalkFloorGap>=1.5 && maxWalkFloorGap<=1.8,'exit eye must follow deck/ramp surface')
    if(!inFlight)assert(rightWingStationClearance>.1,'right wing must clear station crossbeam and other fixtures')
  }
  assert(maxYawRate <= 45,name+' exceeds 45 degrees/s yaw limit')
  assert(maxGazeRate <= 300,name+' gaze has abrupt rotation')
  assert(maxWindowAcceleration < 150,name+' 100ms yaw acceleration exceeds tolerance')
  assert(maxWalkSpeed <= 1.45,name+' ramp/aisle walk exceeds approximately 1.4m/s')
  wingAction?.stop()
  if (lowestPadOffset < -.005) console.log('  deck closest', padDebug)
  if (obstructions.size) console.log('  pad fixture mesh contacts:', [...obstructions].slice(0,10).join(', '))
  if (buildingHits.size) console.log('  first overlap per city box (t, ship, min, max):', [...buildingHits.values()])
  if (cityClearance <= 0 || trafficClearance < 14 || billboardClearance < 14 || trafficHullGap <= 0 ||
      supportClearance <= 0 || lowestPadOffset < -.005)
    failed = true
}
console.log(motionOnly ? 'Motion-only pass; collision scan skipped' : `${buildingBoxes.length} tower, antenna and trim boxes inspected at 120 Hz on each flight`)
if (failed) process.exitCode = 1
