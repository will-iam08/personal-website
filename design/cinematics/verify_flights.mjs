// Run at the project root with node design/cinematics/verify_flights.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const layoutOnly = process.argv.includes('--layout')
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
  tsconfigRaw: { compilerOptions: { jsx: 'react' } },
  plugins: [{
    name: 'headless-skyline',
    setup(plugin) {
      plugin.onResolve({ filter: /^three$/ }, () => ({ path: import.meta.resolve('three'), external: true }))
      plugin.onResolve({ filter: /^(react|@react-three\/fiber)$/ }, ({ path }) => ({ path, namespace: 'headless' }))
      plugin.onLoad({ filter: /.*/, namespace: 'headless' }, () => ({ contents: `
        export const useFrame = () => {};
        export const useMemo = create => create();
        export const useEffect = () => {};
        export const useRef = current => ({ current });
        export default { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }) };
      ` }))
      plugin.onLoad({ filter: /[\\/]cinematics\.ts$/ }, ({ path }) => ({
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
const exactClips = [
  [shuttle, ['RampOpen','RampClose','GearDown','GearUp','Hover','EngineSpool','CabinShake','EngineGlow','NavBlink','WingsFold','WingsDeploy']],
  [pilot, ['Idle','TurnToCabin','TurnBack','ThrottlePush']],
  [researcher, ['Idle','Walk','Wave','Talk','Shrug']],
]
for (const [model, clips] of exactClips) {
  assert(model.size < (model === shuttle ? 2_200_000 : 1_500_000))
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
const pilots = pilot.scene.clone(true)
node('PilotSeat').add(pilots)
ship.updateMatrixWorld(true)
const pilotBox = new THREE.Box3().setFromObject(pilots,true)
assert(pilotBox.min.y > .72 && pilotBox.max.y < 2.15 && pilotBox.max.x < -.25, 'pilot must sit wholly over the deck and in the left seat')
for (const [side,sign] of [['L',-1],['R',1]]) {
  const wrist = pilots.getObjectByName('Wrist'+side).getWorldPosition(vec())
  assert(wrist.distanceTo(vec(-.62+sign*.20,1.613,-4.16)) < .075, 'pilot must reach both yoke grips')
}
pilots.removeFromParent()
const anchorPositions = new Map(['CamSeat','CamRampTop','CamRampBottom'].map(n => [n, anchor(n)]))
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
    supports.push({ name:o.name, box:geometry.boundingBox, bvh:new MeshBVH(geometry) })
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
  const eyeHeights = inFlight
    ? [[2.45833,1.92],[16.20833,1.95],[18.625,2.35],[19.29167,2.37]]
    : [[2.25,1.92],[16.33333,1.61],[18.45833,2.37]]
  for (const [time, height] of eyeHeights)
    assert(Math.abs(sampler.sample(time,samplerState).camPos.y-height) < .00015,
      `${name} eye height at ${time}s must include the seat anchor exactly once`)
  assert.equal(cine.version, 1)
  assert.equal(cine.space, 'opening')
  assert(cine.duration >= 18 && cine.duration <= (inFlight ? 22 : 24))
  if (!inFlight) {
    const deployment = cine.events.filter(e => e.type === 'wings' && e.value === 'deploy').at(-1)
    assert(deployment.t + shuttle.animations.find(a => a.name === 'WingsDeploy').duration <= cine.duration,
      'the exterior must show the complete final deployment')
    const nose = sampler.sample(22, samplerState)
    assert(nose.camPos.x < -8 && nose.camPos.z < -12, 'final exterior must frame the nose from the front quarter')
  }
  assert(cine.keyframes.every((k,i,keys) => i === 0 || k.t > keys[i-1].t))
  assert(cine.keyframes.every(k => Math.abs(Math.hypot(...k.shuttle.quat)-1) < .00001))
  assert(cine.events.every((e,i,a) => e.t >= 0 && e.t <= cine.duration && (!i || e.t >= a[i-1].t)))
  const caption = cine.events.find(e => e.type === 'caption')
  assert(caption.en === "Hold tight, we'll be there soon." && caption.zh === "坐稳了，我们马上就到。")
  assert.deepEqual(cine.keyframes[0].shuttle.pos, (inFlight ? STPAD : LPAD).toArray())
  assert(cine.keyframes.some(k => vec(...k.shuttle.pos).distanceTo(inFlight ? LPAD : STPAD) < .00011))
  const last = sampler.sample(cine.duration,samplerState)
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
  const obstructions = new Set()
  const buildingHits = new Map()
  for (let f=0; f<=Math.round(cine.duration*120); f++) {
    const t = f/120
    const { shipPos, shipQuat, camPos, camLook } = sampler.sample(t,samplerState)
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
    const envelope = new THREE.Box3()
    let lowMesh
    for (const o of hullMeshes) {
      temporary.setFromObject(o,true)
      if (temporary.min.y < envelope.min.y) lowMesh = o.name
      envelope.union(temporary)
      for (const { name: obstacle, box, bvh } of supports) {
        if (gap(temporary,box) > supportClearance) continue
        const hit = bvh.closestPointToGeometry(o.geometry,o.matrixWorld,{}, {},0,supportClearance)
        if (hit && hit.distance < supportClearance) supportClearance = hit.distance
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
    if (inFlight && [5.5,7,9.5,11,16.5,17].includes(t)) {
      ray.set(camPos.clone().applyQuaternion(shipQuat).add(shipPos),
        camLook.clone().sub(camPos).normalize().applyQuaternion(shipQuat))
      const hit = ray.intersectObjects(hullMeshes,false).find(h =>
        !h.object.name.startsWith('Glass_') && h.distance < 10)
      console.log('Sightline', t, hit ? `${hit.object.name} at ${hit.distance.toFixed(2)} m` : 'clear through glass')
    }
  }
  console.log(name, `${cine.duration}s, ${cine.keyframes.length} keys, ${cine.events.length} cues`,
    'peak', highest.toFixed(2), 'm, above 150 m for', cloudSeconds.toFixed(2), 's')
  console.log('  minimum clearances (m):', {
    city: +cityClearance.toFixed(2), trafficAxis: +trafficClearance.toFixed(2), trafficHull: +trafficHullGap.toFixed(2),
    billboard: +billboardClearance.toFixed(2), padStructures: +supportClearance.toFixed(2), deck: +lowestPadOffset.toFixed(3),
  })
  wingAction?.stop()
  if (lowestPadOffset < -.005) console.log('  deck closest', padDebug)
  if (obstructions.size) console.log('  pad fixture mesh contacts:', [...obstructions].slice(0,10).join(', '))
  if (buildingHits.size) console.log('  first overlap per city box (t, ship, min, max):', [...buildingHits.values()])
  if (cityClearance <= 0 || trafficClearance < 14 || billboardClearance < 14 || trafficHullGap <= 0 ||
      supportClearance <= 0 || lowestPadOffset < -.005)
    failed = true
}
console.log(`${buildingBoxes.length} tower, antenna and trim boxes inspected at 120 Hz on each flight`)
if (failed) process.exitCode = 1
