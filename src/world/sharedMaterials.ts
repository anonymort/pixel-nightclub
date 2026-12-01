import * as THREE from 'three';
import type { TextureLibrary } from '../types';

/**
 * Shared PBR material & repeat-keyed texture cache for the entire 3D world.
 * Eliminates ~68 duplicate tileTexture() CanvasTexture GPU uploads (~75+ MB VRAM saved)
 * and shares common static materials across exterior, interior, bar, doors, backrooms,
 * mezzanine, and themed rooms.
 */
export interface SharedWorldResources {
  getTiledTexture: (
    base: THREE.CanvasTexture,
    repeatX: number,
    repeatY: number
  ) => THREE.CanvasTexture;
  materials: {
    darkMetal: THREE.MeshStandardMaterial;
    brass: THREE.MeshStandardMaterial;
    chrome: THREE.MeshStandardMaterial;
    walnut: THREE.MeshStandardMaterial;
    smokedGlass: THREE.MeshStandardMaterial;
    porcelain: THREE.MeshStandardMaterial;
    mirror: THREE.MeshStandardMaterial;
    leather: THREE.MeshStandardMaterial;
  };
  /** Dispose an Object3D subtree safely without touching shared materials or base textures. */
  disposeTree: (root: THREE.Object3D) => void;
  /** Dispose all cached tiled textures and shared materials. */
  dispose: () => void;
}

export function createSharedWorldResources(textures: TextureLibrary): SharedWorldResources {
  const baseIds = new WeakMap<THREE.CanvasTexture, number>();
  let nextBaseId = 1;
  const tiledCache = new Map<string, THREE.CanvasTexture>();
  const protectedTextures = new Set<THREE.Texture>([
    textures.asphalt,
    textures.asphaltRoughness,
    textures.sidewalk,
    textures.brick,
    textures.brickBump,
    textures.concrete,
    textures.wood,
    textures.leather,
    textures.velvet,
    textures.metal,
    textures.acousticPanel,
  ]);

  const getTiledTexture = (
    base: THREE.CanvasTexture,
    repeatX: number,
    repeatY: number
  ): THREE.CanvasTexture => {
    let baseId = baseIds.get(base);
    if (baseId === undefined) {
      baseId = nextBaseId++;
      baseIds.set(base, baseId);
    }
    const rx = Math.round(repeatX * 100) / 100;
    const ry = Math.round(repeatY * 100) / 100;
    const key = `${baseId}:${rx}x${ry}`;
    const cached = tiledCache.get(key);
    if (cached) return cached;

    const tex = base.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.needsUpdate = true;
    tiledCache.set(key, tex);
    protectedTextures.add(tex);
    return tex;
  };

  const metal2x2 = getTiledTexture(textures.metal, 2, 2);
  const wood2x2 = getTiledTexture(textures.wood, 2, 2);
  const leather3x2 = getTiledTexture(textures.leather, 3, 2);

  const materials = {
    darkMetal: new THREE.MeshStandardMaterial({
      map: metal2x2,
      color: 0x171922,
      roughness: 0.35,
      metalness: 0.84,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd9b158,
      roughness: 0.25,
      metalness: 0.89,
    }),
    chrome: new THREE.MeshStandardMaterial({
      map: metal2x2,
      color: 0xdce2ec,
      roughness: 0.15,
      metalness: 0.94,
    }),
    walnut: new THREE.MeshStandardMaterial({
      map: wood2x2,
      color: 0x422b20,
      roughness: 0.44,
      metalness: 0.09,
    }),
    smokedGlass: new THREE.MeshStandardMaterial({
      color: 0x131b2a,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.42,
    }),
    porcelain: new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      roughness: 0.15,
      metalness: 0.08,
    }),
    mirror: new THREE.MeshStandardMaterial({
      color: 0x242c40,
      roughness: 0.05,
      metalness: 0.96,
    }),
    leather: new THREE.MeshStandardMaterial({
      map: leather3x2,
      color: 0x4b2f53,
      roughness: 0.34,
      metalness: 0.15,
    }),
  };

  const sharedMatSet = new Set<THREE.Material>(Object.values(materials));

  const disposeTree = (root: THREE.Object3D): void => {
    disposeObjectTree(root, sharedMatSet, protectedTextures);
  };

  const dispose = (): void => {
    for (const tex of tiledCache.values()) {
      tex.dispose();
    }
    tiledCache.clear();

    for (const mat of Object.values(materials)) {
      mat.dispose();
    }
  };

  return {
    getTiledTexture,
    materials,
    disposeTree,
    dispose,
  };
}

/**
 * Recursively disposes geometries, materials, and non-shared sign/canvas textures
 * inside a Three.js Object3D hierarchy.
 */
export function disposeObjectTree(
  root: THREE.Object3D,
  skipMaterials?: ReadonlySet<THREE.Material>,
  skipTextures?: ReadonlySet<THREE.Texture>
): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTex = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }

    const matProp = mesh.material;
    if (!matProp) return;
    const matList = Array.isArray(matProp) ? matProp : [matProp];
    for (const mat of matList) {
      if (!mat || disposedMats.has(mat) || skipMaterials?.has(mat)) continue;
      disposedMats.add(mat);

      const std = mat as THREE.MeshStandardMaterial;
      const texCandidates: Array<THREE.Texture | null | undefined> = [
        std.map,
        std.emissiveMap,
        std.bumpMap,
        std.roughnessMap,
        std.normalMap,
      ];
      for (const tex of texCandidates) {
        if (tex && !disposedTex.has(tex) && !skipTextures?.has(tex)) {
          disposedTex.add(tex);
          tex.dispose();
        }
      }
      mat.dispose();
    }
  });
}
