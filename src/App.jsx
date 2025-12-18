
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js'

export default function App() {
  const mountRef = useRef(null)
  const [mode, setMode] = useState('basic') // 'basic' or 'ar'

  // Wire toolbar buttons once
  useEffect(() => {
    const btnBasic = document.getElementById('btnBasic')
    const btnAR = document.getElementById('btnAR')
    const setActive = (m) => {
      setMode(m)
      btnBasic.classList.toggle('active', m === 'basic')
      btnAR.classList.toggle('active', m === 'ar')
    }
    btnBasic.onclick = () => setActive('basic')
    btnAR.onclick = () => setActive('ar')
  }, [])

  useEffect(() => {
    if (!mountRef.current) return

    // --- Scene / Camera / Renderer ---
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x202025) // dark bg so it's visible

    const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 100)
    camera.position.set(0, 0, 1.5) // good for basic mode

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }) // opaque canvas
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(window.innerWidth, window.innerHeight)
    mountRef.current.appendChild(renderer.domElement)

    // --- UI elements ---
    const infoPanel = document.getElementById('infoPanel')
    const touchOverlay = document.getElementById('touchOverlay')

    // --- Lights ---
    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.0)
    hemi.position.set(0, 1, 0)
    scene.add(hemi)
    const dir = new THREE.DirectionalLight(0xffffff, 0.9)
    dir.position.set(0.5, 1, 0.5)
    scene.add(dir)

    // --- Raycaster shared ---
    const raycaster = new THREE.Raycaster()
    const mouse = new THREE.Vector2()

    const showProps = (obj) => {
      const props = obj?.userData?.properties
      const header = obj?.name || 'Selected object'
      if (!props) {
        infoPanel.textContent = `${header}\nNo properties available.`
        return
      }
      infoPanel.textContent =
        `${header}\n` + Object.entries(props).map(([k, v]) => `${k}: ${v}`).join('\n')
    }

    // --- BASIC MODE: spinning cube (always added) ---
    const testCube = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xff8844 })
    )
    testCube.name = 'Test Cube'
    testCube.userData.pickable = true
    testCube.userData.properties = {
      name: 'Cube (POC)',
      brand: 'Space Intex',
      material: 'Demo',
      weight_kg: 1.0,
      SKU: 'POC-001'
    }
    testCube.position.set(0, 0, 0)
    scene.add(testCube)

    const onTouchStartBasic = (event) => {
      const touch = event.touches?.[0]
      const clientX = touch ? touch.clientX : event.clientX
      const clientY = touch ? touch.clientY : event.clientY
      const rect = renderer.domElement.getBoundingClientRect()
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(mouse, camera)
      const hits = raycaster.intersectObjects(scene.children, true)
      const hit = hits.find(h => h.object.userData?.pickable)
      if (hit) showProps(hit.object)
    }

    renderer.domElement.addEventListener('click', onTouchStartBasic)
    touchOverlay.addEventListener('touchstart', onTouchStartBasic, { passive: true })

    // --- AR MODE bits (created upfront, enabled when mode === 'ar') ---
    let arBtn = null
    let xrRefSpace = null
    let hitTestSource = null
    let cleanupXR = () => {}

    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.09, 0.1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x00ff99 })
    )
    reticle.matrixAutoUpdate = false
    reticle.visible = false
    scene.add(reticle)

    const arBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.25, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x4287f5 })
    )
    arBox.name = 'AR Box'
    arBox.visible = false
    arBox.userData.pickable = true
    arBox.userData.properties = {
      name: 'Chair',
      brand: 'Space Intex',
      material: 'Teak wood',
      weight_kg: 7.2,
      SKU: 'CH-4521'
    }
    scene.add(arBox)

    const enableAR = () => {
      console.log('[XR] Enabling AR mode')
      renderer.xr.enabled = true
      // Show AR button (only in secure contexts with supported devices)
      arBtn = ARButton.createButton(renderer, { requiredFeatures: ['hit-test'] })
      document.body.appendChild(arBtn)

      const onSessionStart = async () => {
        const session = renderer.xr.getSession()
        console.log('[XR] sessionstart', session)
        try {
          xrRefSpace = await session.requestReferenceSpace('local')
          const viewerSpace = await session.requestReferenceSpace('viewer')
          hitTestSource = await session.requestHitTestSource({ space: viewerSpace })
          console.log('[XR] hit-test source ready')
        } catch (e) {
          console.error('[XR] hit-test init failed', e)
        }
        session.addEventListener('end', () => {
          console.log('[XR] session ended')
          hitTestSource = null
          xrRefSpace = null
          reticle.visible = false
        })
      }
      renderer.xr.addEventListener('sessionstart', onSessionStart)

      const onTouchStartAR = (event) => {
        const touch = event.touches[0]
        const rect = renderer.domElement.getBoundingClientRect()
        mouse.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1
        mouse.y = -((touch.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(mouse, camera)
        const hits = raycaster.intersectObjects(scene.children, true)
        const hit = hits.find(h => h.object.userData?.pickable)
        if (hit) showProps(hit.object)
      }
      touchOverlay.addEventListener('touchstart', onTouchStartAR, { passive: true })

      cleanupXR = () => {
        touchOverlay.removeEventListener('touchstart', onTouchStartAR)
        try { arBtn?.remove() } catch {}
        renderer.xr.enabled = false
      }
    }

    // Enable AR when requested
    if (mode === 'ar') {
      enableAR()
    } else {
      console.log('[XR] Basic 3D mode')
    }

    // --- Animation loop ---
    const clock = new THREE.Clock()
    const animate = () => {
      const dt = clock.getDelta()
      // Spin cube (visible in basic mode; still rendered even before AR session)
      testCube.rotation.y += dt * 0.8
      testCube.rotation.x += dt * 0.4

      // AR hit-test placement when session is running
      const frame = renderer.xr.getFrame?.()
      if (frame && hitTestSource && xrRefSpace) {
        const hitTestResults = frame.getHitTestResults(hitTestSource)
        if (hitTestResults.length > 0) {
          const hit = hitTestResults[0]
          const pose = hit.getPose(xrRefSpace)
          if (pose) {
            reticle.visible = true
            reticle.matrix.fromArray(pose.transform.matrix)
            if (!arBox.visible) {
              arBox.visible = true
              arBox.position.setFromMatrixPosition(reticle.matrix)
              arBox.quaternion.setFromRotationMatrix(reticle.matrix)
            }
          }
        } else {
          reticle.visible = false
        }
      }

      renderer.render(scene, camera)
      requestAnimationFrame(animate)
    }
    requestAnimationFrame(animate)

    // --- Resize ---
    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight
      camera.updateProjectionMatrix()
      renderer.setSize(window.innerWidth, window.innerHeight)
    }
    window.addEventListener('resize', onResize)

    // --- Cleanup on unmount / mode change ---
    return () => {
      window.removeEventListener('resize', onResize)
      renderer.domElement.removeEventListener('click', onTouchStartBasic)
      touchOverlay.removeEventListener('touchstart', onTouchStartBasic)
      cleanupXR()
      renderer.dispose()
      mountRef.current?.removeChild(renderer.domElement)
    }
  }, [mode])

   // Full viewport container so canvas is visible
  return <div ref={mountRef} style={{ height: '100vh', width: '100vw', display: 'block' }} />
