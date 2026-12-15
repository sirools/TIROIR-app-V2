import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import * as THREE from 'three'

// La porte dorée du dernier monde doit rester atteignable (bug du 15/12/2026 :
// le joueur restait bloqué dans le dernier monde). Ces tests rejouent, sans
// navigateur, ce que fait le jeu : le chemin de fioles, et le rayon du clic.

const WEB = path.join(__dirname, '..')
const read = (rel: string) => readFileSync(path.join(WEB, rel), 'utf8')

// fioles.js dessine l'aura sur un canvas, porteSortie.js change le curseur :
// un document minimal suffit (les tests tournent sous Node).
beforeAll(() => {
  const g = globalThis as unknown as { document?: unknown }
  if (g.document) return
  const contexte = {
    createRadialGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => {},
    fillStyle: '',
  }
  g.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => contexte }),
    body: { style: {} },
  }
})

interface Asset { object: THREE.Object3D; onHover: (v: boolean) => void; onClick: () => void }

/** Une caméra comme celle du jeu (main.js), à 480 du centre, qui regarde `cible` à travers le monde. */
function cameraFace(cible: THREE.Vector3) {
  const camera = new THREE.PerspectiveCamera(75, 390 / 844, 0.1, 1000)
  const dir = cible.clone().setY(0).normalize()
  camera.position.copy(dir.multiplyScalar(-480))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

/** Ce que vise un clic sur le point `vise`, comme handleMouseClick (main.js). */
async function clicSur(vise: THREE.Vector3, camera: THREE.Camera, scene: THREE.Scene, assets: Asset[]) {
  const { cibleDuClic } = await import('../labyrinthe/jeu/clic.js')
  scene.updateMatrixWorld(true)
  const ndc = vise.clone().project(camera)
  const rayon = new THREE.Raycaster()
  rayon.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera)
  const touches = rayon.intersectObjects(assets.map(a => a.object), true)
  return cibleDuClic(touches, assets) as Asset | null
}

/** Une fiole posée comme le jeu les pose (PortalFunctions.js), à `position`. */
async function poserFiole(index: number, position: THREE.Vector3, scene: THREE.Scene, assets: Asset[]) {
  const { creerFiole } = await import('../labyrinthe/jeu/fioles.js')
  const fiole = creerFiole(index, null)
  fiole.position.copy(position)
  fiole.name = `portal_${index}`
  scene.add(fiole)
  assets.push({ object: fiole, onHover: () => {}, onClick: () => {} })
  return fiole
}

describe('labyrinthe : la porte dorée reste atteignable', () => {
  test('depuis n’importe quel monde, le bon chemin de fioles mène au canon et ouvre la porte', async () => {
    const { COMBINAISON, cheminTrouve } = await import('../labyrinthe/jeu/chemin.js')
    const { portalMatrix } = await import('../labyrinthe/jeu/portalManager.js')
    const { CANON_WORLD_INDEX } = await import('../labyrinthe/jeu/canonConfettis.js')
    expect(COMBINAISON.at(-1)).toBe(CANON_WORLD_INDEX)
    // Plus court chemin (en fioles) d'un monde à un autre, par la matrice des portails.
    const chemin = (de: number, vers: number): number[] | null => {
      const avant = new Map<number, number>([[de, -1]])
      const file = [de]
      while (file.length) {
        const m = file.shift()!
        if (m === vers) {
          const suite: number[] = []
          for (let x = vers; x !== de; x = avant.get(x)!) suite.unshift(x)
          return suite
        }
        for (const n of portalMatrix[m as keyof typeof portalMatrix]) if (!avant.has(n)) { avant.set(n, m); file.push(n) }
      }
      return null
    }
    for (let depart = 0; depart < 6; depart++) {
      // Le joueur coincé dans un monde (le dernier compris) va jusqu'au début du chemin…
      const versDebut = depart === COMBINAISON[0] ? [] : chemin(depart, COMBINAISON[0])
      expect(versDebut, `monde ${depart}`).not.toBeNull()
      // … puis traverse les fioles de la combinaison, une à une, chacune présente dans le monde où il est.
      let ici = versDebut!.at(-1) ?? depart
      for (const fiole of COMBINAISON.slice(1)) {
        expect(portalMatrix[ici as keyof typeof portalMatrix], `fiole ${fiole} depuis le monde ${ici}`).toContain(fiole)
        ici = fiole
      }
      expect(cheminTrouve([depart, ...versDebut!, ...COMBINAISON.slice(1)])).toBe(true)
    }
  })

  test('une fiole devant la porte ne prend pas le clic : la porte s’ouvre', async () => {
    const { addPorteSortie } = await import('../labyrinthe/jeu/porteSortie.js')
    for (let essai = 0; essai < 20; essai++) {
      const scene = new THREE.Scene()
      const assets: Asset[] = []
      let sorti = false
      addPorteSortie(scene, assets, () => { sorti = true })
      const porte = assets.find(a => a.object.name === 'portal_sortie')!.object
      // Une fiole juste devant la porte, un peu de côté : son aura couvre le
      // milieu de la porte, et elle est plus près du joueur.
      const devant = porte.position.clone().multiplyScalar(440 / 455)
      const cote = new THREE.Vector3(0, 1, 0).cross(porte.position).normalize().multiplyScalar(45)
      await poserFiole(4, devant.add(cote), scene, assets)
      const camera = cameraFace(porte.position)
      const cible = await clicSur(porte.position, camera, scene, assets)
      expect(cible?.object.name).toMatch(/^portal_sortie/)
      cible!.onClick()
      expect(sorti).toBe(true)
    }
  })

  test('l’aura d’une fiole ne se clique pas, la fiole elle-même si', async () => {
    const scene = new THREE.Scene()
    const assets: Asset[] = []
    const position = new THREE.Vector3(-300, 20, -320).setLength(440)
    const fiole = await poserFiole(5, position, scene, assets)
    const camera = cameraFace(position)
    // Le cœur de la fiole : c'est elle.
    expect((await clicSur(position, camera, scene, assets))?.object).toBe(fiole)
    // À 50 unités du centre : dans l'aura (72 de rayon), hors du verre (24).
    const aCote = position.clone().add(new THREE.Vector3(0, 1, 0).cross(position).normalize().multiplyScalar(50))
    expect(await clicSur(aCote, camera, scene, assets)).toBeNull()
  })

  test('le jeu passe bien par clic.js', () => {
    const main = read('labyrinthe/jeu/main.js')
    expect(main).toContain("import { cibleDuClic } from './clic.js'")
    expect(main).toContain('cibleDuClic(intersects, interactiveAssets)')
  })
})
