import * as THREE from 'three';
import type { AABB, DoorController, Interactable, TextureLibrary } from '../types';

export interface DoorsBuildResult {
  colliders: AABB[];
  doors: DoorController[];
  interactables: Interactable[];
  getDoorOpenness: (id: DoorController['id']) => number;
  update: (dt: number) => void;
}

interface InternalDoor {
  controller: DoorController;
  collider: AABB;
  manualOpen: boolean;
  npcHoldTimer: number;
  leftPivot?: THREE.Object3D;
  rightPivot?: THREE.Object3D;
  maxAngle: number;
  leftSign: number;
  rightSign: number;
  statusLedMat: THREE.MeshStandardMaterial;
}

function tileTexture(
  base: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const tex = base.clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export function buildDoors(
  scene: THREE.Scene,
  textures: TextureLibrary
): DoorsBuildResult {
  const group = new THREE.Group();
  group.name = 'club-doors';
  scene.add(group);

  const internalDoors: InternalDoor[] = [];
  const colliders: AABB[] = [];
  const interactables: Interactable[] = [];
  const doorById = new Map<DoorController['id'], InternalDoor>();

  // Shared Materials
  const frameMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.metal, 2, 2),
    color: 0x151720,
    roughness: 0.34,
    metalness: 0.85,
  });
  const heavyDoorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.wood, 1, 2),
    color: 0x1a1721,
    roughness: 0.42,
    metalness: 0.32,
  });
  const velvetDoorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.velvet, 1.5, 2.5),
    color: 0x5c0920,
    roughness: 0.82,
    metalness: 0.06,
  });
  const steelDoorMat = new THREE.MeshStandardMaterial({
    map: tileTexture(textures.metal, 1.5, 2),
    color: 0x2d313d,
    roughness: 0.4,
    metalness: 0.84,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9b055,
    roughness: 0.24,
    metalness: 0.9,
  });
  const smokedGlassMat = new THREE.MeshStandardMaterial({
    color: 0x101828,
    roughness: 0.08,
    metalness: 0.3,
    transparent: true,
    opacity: 0.48,
  });

  function createLedMat(hex: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: hex,
      emissive: new THREE.Color(hex),
      emissiveIntensity: 1.15,
      roughness: 0.2,
    });
  }

  function registerDoor(params: {
    id: DoorController['id'];
    position: THREE.Vector3;
    initialLocked: boolean;
    collider: AABB;
    leftPivot?: THREE.Object3D;
    rightPivot?: THREE.Object3D;
    maxAngle: number;
    leftSign?: number;
    rightSign?: number;
    statusLedMat: THREE.MeshStandardMaterial;
  }): InternalDoor {
    const internal: InternalDoor = {
      controller: null as unknown as DoorController,
      collider: params.collider,
      manualOpen: false,
      npcHoldTimer: 0,
      leftPivot: params.leftPivot,
      rightPivot: params.rightPivot,
      maxAngle: params.maxAngle,
      leftSign: params.leftSign ?? 1,
      rightSign: params.rightSign ?? -1,
      statusLedMat: params.statusLedMat,
    };

    const controller: DoorController = {
      id: params.id,
      position: params.position.clone(),
      isOpen: false,
      openness: 0,
      locked: params.initialLocked,
      setOpen(open: boolean) {
        if (open) {
          controller.locked = false;
          internal.manualOpen = true;
          controller.isOpen = true;
        } else {
          internal.manualOpen = false;
          internal.npcHoldTimer = 0;
          controller.isOpen = false;
        }
      },
      toggle() {
        if (controller.locked) return;
        controller.setOpen(!controller.isOpen);
      },
      pulseOpenForNPC(duration = 2.8) {
        if (controller.locked) return;
        internal.npcHoldTimer = Math.max(internal.npcHoldTimer, duration);
        controller.isOpen = true;
      },
    };

    internal.controller = controller;
    if (params.collider.minY === undefined) params.collider.minY = 0;
    if (params.collider.maxY === undefined) params.collider.maxY = 2.8;
    internalDoors.push(internal);
    colliders.push(params.collider);
    doorById.set(params.id, internal);
    return internal;
  }

  // =========================================================================
  // 1. EXTERIOR DOUBLE ACOUSTIC CLUB DOORS at (0, 0, 10) — width 2.4m, height 2.6m
  // =========================================================================
  {
    const doorRoot = new THREE.Group();
    doorRoot.position.set(0, 0, 10);
    group.add(doorRoot);

    // Door frame jambs & lintel
    for (const sx of [-1.22, 1.22]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.64, 0.42), frameMat);
      jamb.position.set(sx, 1.32, 0);
      doorRoot.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.12, 0.44), frameMat);
    lintel.position.set(0, 2.64, 0);
    doorRoot.add(lintel);

    const extLedMat = createLedMat(0x00f0ff);
    const extLed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.04), extLedMat);
    extLed.position.set(0, 2.64, 0.24);
    doorRoot.add(extLed);

    // Left leaf hinged at x = -1.17 (extends +X, swings inward -Z with +rotation.y)
    const leftPivot = new THREE.Group();
    leftPivot.position.set(-1.17, 0, 0);
    doorRoot.add(leftPivot);

    // Right leaf hinged at x = +1.17 (extends -X, swings inward -Z with -rotation.y)
    const rightPivot = new THREE.Group();
    rightPivot.position.set(1.17, 0, 0);
    doorRoot.add(rightPivot);

    const buildExteriorLeaf = (pivot: THREE.Group, dirX: 1 | -1): void => {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.56, 0.09), heavyDoorMat);
      leaf.position.set(dirX * 0.575, 1.28, 0);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      pivot.add(leaf);

      // Brushed brass kickplate at bottom
      const kick = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.28, 0.1), brassMat);
      kick.position.set(dirX * 0.575, 0.15, 0);
      pivot.add(kick);

      // Smoked porthole window with brass bezel
      const bezel = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.025, 10, 20),
        brassMat
      );
      bezel.position.set(dirX * 0.58, 1.72, 0.05);
      pivot.add(bezel);
      const bezelBack = bezel.clone();
      bezelBack.position.z = -0.05;
      pivot.add(bezelBack);

      const glassDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.19, 0.1, 18).rotateX(Math.PI / 2),
        smokedGlassMat
      );
      glassDisc.position.set(dirX * 0.58, 1.72, 0);
      pivot.add(glassDisc);

      // Vertical brass pull handles on both sides
      for (const zSide of [-0.095, 0.095]) {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 10), brassMat);
        handle.position.set(dirX * 0.96, 1.18, zSide);
        pivot.add(handle);
        for (const hy of [0.88, 1.48]) {
          const stand = new THREE.Mesh(
            new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8).rotateX(Math.PI / 2),
            brassMat
          );
          stand.position.set(dirX * 0.96, hy, zSide * 0.65);
          pivot.add(stand);
        }
      }
    };

    buildExteriorLeaf(leftPivot, 1);
    buildExteriorLeaf(rightPivot, -1);

    const extDoor = registerDoor({
      id: 'exterior',
      position: new THREE.Vector3(0, 0, 10),
      initialLocked: false,
      collider: {
        id: 'door-exterior',
        minX: -1.2,
        maxX: 1.2,
        minZ: 9.8,
        maxZ: 10.2,
        active: true,
      },
      leftPivot,
      rightPivot,
      maxAngle: 1.48,
      leftSign: 1,
      rightSign: -1,
      statusLedMat: extLedMat,
    });

    interactables.push({
      id: 'door-exterior',
      label: 'Open Club Entrance',
      position: new THREE.Vector3(0, 1.3, 10),
      radius: 2.6,
      getLabel: () => (extDoor.controller.isOpen ? 'Close Club Entrance' : 'Open Club Entrance'),
      onInteract: () => {
        extDoor.controller.toggle();
      },
    });
  }

  // =========================================================================
  // 2. VESTIBULE DOUBLE VELVET-PADDED SOUNDLOCK DOORS at (0, 0, 6) — 2.4m × 2.6m
  // =========================================================================
  {
    const doorRoot = new THREE.Group();
    doorRoot.position.set(0, 0, 6);
    group.add(doorRoot);

    for (const sx of [-1.22, 1.22]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.64, 0.42), frameMat);
      jamb.position.set(sx, 1.32, 0);
      doorRoot.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.12, 0.44), frameMat);
    lintel.position.set(0, 2.64, 0);
    doorRoot.add(lintel);

    const vestLedMat = createLedMat(0xff2bd6);
    const vestLed = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.04), vestLedMat);
    vestLed.position.set(0, 2.64, 0.24);
    doorRoot.add(vestLed);
    const vestLedInner = vestLed.clone();
    vestLedInner.position.z = -0.24;
    doorRoot.add(vestLedInner);

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-1.17, 0, 0);
    doorRoot.add(leftPivot);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(1.17, 0, 0);
    doorRoot.add(rightPivot);

    const buildVestibuleLeaf = (pivot: THREE.Group, dirX: 1 | -1): void => {
      // Heavy acoustic core
      const core = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.56, 0.1), heavyDoorMat);
      core.position.set(dirX * 0.575, 1.28, 0);
      pivot.add(core);

      // Plush crimson velvet acoustic padding on both faces
      for (const zSide of [-0.056, 0.056]) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.18, 0.025), velvetDoorMat);
        pad.position.set(dirX * 0.575, 1.34, zSide);
        pivot.add(pad);

        // Horizontal brushed brass panic push-bar
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.02, 0.84, 10).rotateZ(Math.PI / 2),
          brassMat
        );
        bar.position.set(dirX * 0.575, 1.04, zSide + Math.sign(zSide) * 0.06);
        pivot.add(bar);
      }

      // Vertical brass trim strip along meeting stile
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.54, 0.115), brassMat);
      stile.position.set(dirX * 1.13, 1.28, 0);
      pivot.add(stile);
    };

    buildVestibuleLeaf(leftPivot, 1);
    buildVestibuleLeaf(rightPivot, -1);

    const vestDoor = registerDoor({
      id: 'vestibule',
      position: new THREE.Vector3(0, 0, 6),
      initialLocked: false,
      collider: {
        id: 'door-vestibule',
        minX: -1.2,
        maxX: 1.2,
        minZ: 5.8,
        maxZ: 6.2,
        active: true,
      },
      leftPivot,
      rightPivot,
      maxAngle: 1.5,
      leftSign: 1,
      rightSign: -1,
      statusLedMat: vestLedMat,
    });

    interactables.push({
      id: 'door-vestibule',
      label: 'Enter Main Club Floor',
      position: new THREE.Vector3(0, 1.3, 6),
      radius: 2.6,
      getLabel: () => (vestDoor.controller.isOpen ? 'Close Soundlock Doors' : 'Open Soundlock Doors'),
      onInteract: () => {
        vestDoor.controller.toggle();
      },
    });
  }

  // =========================================================================
  // 3. VIP SWING GATE at (7.5, 0, 0.5) — width 1.8m (z: -0.4..+1.4), starts locked
  // =========================================================================
  {
    const gateRoot = new THREE.Group();
    gateRoot.position.set(7.5, 0, 0.5);
    group.add(gateRoot);

    // Tall brushed brass portal pillars framing VIP entry arch
    for (const sz of [-0.94, 0.94]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.65, 0.14), brassMat);
      pillar.position.set(0, 1.48, sz);
      gateRoot.add(pillar);
    }
    const archHeader = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.02), brassMat);
    archHeader.position.set(0, 2.82, 0);
    gateRoot.add(archHeader);

    const vipLedMat = createLedMat(0xff2448); // red while locked, turns emerald when unlocked
    const vipLed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.5), vipLedMat);
    vipLed.position.set(-0.08, 2.78, 0);
    gateRoot.add(vipLed);

    // Double swing gate leaves resting cleanly above platform y = 0.35 (bottom at y = 0.38)
    // North leaf hinged at z = -0.88 (extends +Z, swings +X into VIP lounge with +rotation.y!)
    // Verify: rotateY(+θ) maps (0,0,+1) -> (+sin θ, 0, +cos θ) -> swings +X into VIP!
    const northPivot = new THREE.Group();
    northPivot.position.set(0, 0.38, -0.88);
    gateRoot.add(northPivot);

    // South leaf hinged at z = +0.88 (extends -Z, swings +X into VIP lounge with -rotation.y!)
    // Verify: rotateY(-θ) maps (0,0,-1) -> (+sin θ, 0, -cos θ) -> swings +X into VIP!
    const southPivot = new THREE.Group();
    southPivot.position.set(0, 0.38, 0.88);
    gateRoot.add(southPivot);

    const buildVipGateLeaf = (pivot: THREE.Group, dirZ: 1 | -1): void => {
      // Brass outer frame bars
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.86), brassMat);
      topBar.position.set(0, 0.92, dirZ * 0.43);
      pivot.add(topBar);

      const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.86), brassMat);
      botBar.position.set(0, 0.08, dirZ * 0.43);
      pivot.add(botBar);

      const endStile = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.9, 0.055), brassMat);
      endStile.position.set(0, 0.5, dirZ * 0.84);
      pivot.add(endStile);

      // Smoked glass + velvet accent insert
      const glassInsert = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.78, 0.76), smokedGlassMat);
      glassInsert.position.set(0, 0.5, dirZ * 0.43);
      pivot.add(glassInsert);

      const velvetRibbon = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.76), velvetDoorMat);
      velvetRibbon.position.set(0, 0.5, dirZ * 0.43);
      pivot.add(velvetRibbon);
    };

    buildVipGateLeaf(northPivot, 1);
    buildVipGateLeaf(southPivot, -1);

    const vipDoor = registerDoor({
      id: 'vip',
      position: new THREE.Vector3(7.5, 0, 0.5),
      initialLocked: true,
      collider: {
        id: 'door-vip',
        minX: 7.35,
        maxX: 7.68,
        minZ: -0.45,
        maxZ: 1.45,
        active: true,
      },
      leftPivot: northPivot,
      rightPivot: southPivot,
      maxAngle: 1.42,
      leftSign: 1,
      rightSign: -1,
      statusLedMat: vipLedMat,
    });

    interactables.push({
      id: 'door-vip',
      label: 'VIP Lounge Gate',
      position: new THREE.Vector3(7.5, 1.2, 0.5),
      radius: 2.5,
      getLabel: () => {
        if (vipDoor.controller.locked) return 'VIP Lounge Gate (Locked)';
        return vipDoor.controller.isOpen ? 'Close VIP Gate' : 'Open VIP Gate';
      },
      onInteract: (ctx) => {
        if (vipDoor.controller.locked) {
          if (ctx.hasVipAccess()) {
            vipDoor.controller.locked = false;
            vipDoor.controller.setOpen(true);
            ctx.showToast('VIP Gate unlocked — enjoy the lounge!', 2800);
          } else {
            ctx.showToast('VIP Access Required — Speak to the VIP Bouncer', 3200);
          }
          return;
        }
        vipDoor.controller.toggle();
      },
    });
  }

  // =========================================================================
  // 4. BACKSTAGE GREEN ROOM DOUBLE DOORS at (14.0, 0, -10.5) — unlocked & openable!
  //    Opening z = -11.4..-9.6 (width 1.8m), height 2.6m, swings +X into Green Room
  // =========================================================================
  {
    const backRoot = new THREE.Group();
    backRoot.position.set(14.0, 0, -10.5);
    group.add(backRoot);

    for (const sz of [-0.92, 0.92]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.64, 0.1), frameMat);
      jamb.position.set(0, 1.32, sz);
      backRoot.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 1.94), frameMat);
    lintel.position.set(0, 2.64, 0);
    backRoot.add(lintel);

    const backLedMat = createLedMat(0xff3ce0);
    const backLedOuter = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.55), backLedMat);
    backLedOuter.position.set(-0.24, 2.64, 0);
    backRoot.add(backLedOuter);
    const backLedInner = backLedOuter.clone();
    backLedInner.position.x = 0.24;
    backRoot.add(backLedInner);

    // North leaf hinged at z = -0.87 (extends +Z, swings +X with +rotation.y)
    const northPivot = new THREE.Group();
    northPivot.position.set(0, 0, -0.87);
    backRoot.add(northPivot);

    // South leaf hinged at z = +0.87 (extends -Z, swings +X with -rotation.y)
    const southPivot = new THREE.Group();
    southPivot.position.set(0, 0, 0.87);
    backRoot.add(southPivot);

    const buildBackstageLeaf = (pivot: THREE.Group, dirZ: 1 | -1): void => {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.56, 0.85), steelDoorMat);
      leaf.position.set(0, 1.28, dirZ * 0.425);
      pivot.add(leaf);

      // Smoked porthole vision slit & brass push-bar on both faces
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.16), smokedGlassMat);
      slit.position.set(0, 1.65, dirZ * 0.52);
      pivot.add(slit);

      for (const xSide of [-0.085, 0.085]) {
        const pushBar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.018, 0.018, 0.62, 10).rotateX(Math.PI / 2),
          brassMat
        );
        pushBar.position.set(xSide, 1.04, dirZ * 0.425);
        pivot.add(pushBar);
      }

      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.8), brassMat);
      kick.position.set(0, 0.14, dirZ * 0.425);
      pivot.add(kick);
    };

    buildBackstageLeaf(northPivot, 1);
    buildBackstageLeaf(southPivot, -1);

    const backDoor = registerDoor({
      id: 'backstage',
      position: new THREE.Vector3(14.0, 0, -10.5),
      initialLocked: false,
      collider: {
        id: 'door-backstage',
        minX: 13.84,
        maxX: 14.22,
        minZ: -11.4,
        maxZ: -9.6,
        active: true,
      },
      leftPivot: northPivot,
      rightPivot: southPivot,
      maxAngle: 1.48,
      leftSign: 1,
      rightSign: -1,
      statusLedMat: backLedMat,
    });

    interactables.push({
      id: 'door-backstage',
      label: 'Open Backstage Door',
      position: new THREE.Vector3(14.0, 1.3, -10.5),
      radius: 2.6,
      getLabel: () => (backDoor.controller.isOpen ? 'Close Backstage Door' : 'Open Backstage Door'),
      onInteract: () => {
        backDoor.controller.toggle();
      },
    });
  }

  // =========================================================================
  // 5. NEON CLUB RESTROOMS DOUBLE DOORS at (-14.0, 0, -10.5) — unlocked & openable!
  //    Opening z = -11.4..-9.6 (width 1.8m), height 2.6m, swings -X into Restrooms
  // =========================================================================
  {
    const rrRoot = new THREE.Group();
    rrRoot.position.set(-14.0, 0, -10.5);
    group.add(rrRoot);

    for (const sz of [-0.92, 0.92]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.64, 0.1), frameMat);
      jamb.position.set(0, 1.32, sz);
      rrRoot.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 1.94), frameMat);
    lintel.position.set(0, 2.64, 0);
    rrRoot.add(lintel);

    const rrLedMat = createLedMat(0x00f0ff);
    const rrLedOuter = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.55), rrLedMat);
    rrLedOuter.position.set(0.24, 2.64, 0);
    rrRoot.add(rrLedOuter);
    const rrLedInner = rrLedOuter.clone();
    rrLedInner.position.x = -0.24;
    rrRoot.add(rrLedInner);

    // North leaf hinged at z = -0.87 (extends +Z, swings -X into Restrooms with -rotation.y)
    const northPivot = new THREE.Group();
    northPivot.position.set(0, 0, -0.87);
    rrRoot.add(northPivot);

    // South leaf hinged at z = +0.87 (extends -Z, swings -X into Restrooms with +rotation.y)
    const southPivot = new THREE.Group();
    southPivot.position.set(0, 0, 0.87);
    rrRoot.add(southPivot);

    const chromeHandleMat = new THREE.MeshStandardMaterial({
      color: 0xdce4f0,
      roughness: 0.16,
      metalness: 0.94,
    });

    const buildRestroomLeaf = (pivot: THREE.Group, dirZ: 1 | -1): void => {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.56, 0.85), heavyDoorMat);
      leaf.position.set(0, 1.28, dirZ * 0.425);
      pivot.add(leaf);

      // Vertical frosted glass inlay strip
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.75, 0.12), smokedGlassMat);
      inlay.position.set(0, 1.4, dirZ * 0.56);
      pivot.add(inlay);

      for (const xSide of [-0.085, 0.085]) {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.58, 10), chromeHandleMat);
        handle.position.set(xSide, 1.15, dirZ * 0.72);
        pivot.add(handle);
      }
    };

    buildRestroomLeaf(northPivot, 1);
    buildRestroomLeaf(southPivot, -1);

    const rrDoor = registerDoor({
      id: 'restrooms',
      position: new THREE.Vector3(-14.0, 0, -10.5),
      initialLocked: false,
      collider: {
        id: 'door-restrooms',
        minX: -14.22,
        maxX: -13.84,
        minZ: -11.4,
        maxZ: -9.6,
        active: true,
      },
      leftPivot: northPivot,
      rightPivot: southPivot,
      maxAngle: 1.48,
      leftSign: -1,
      rightSign: 1,
      statusLedMat: rrLedMat,
    });

    interactables.push({
      id: 'door-restrooms',
      label: 'Open Restrooms Door',
      position: new THREE.Vector3(-14.0, 1.3, -10.5),
      radius: 2.6,
      getLabel: () => (rrDoor.controller.isOpen ? 'Close Restrooms Door' : 'Open Restrooms Door'),
      onInteract: () => {
        rrDoor.controller.toggle();
      },
    });
  }

  // =========================================================================
  // 6. NEON ARCADE & CHILL LOUNGE DOUBLE DOORS at (-14.0, 0, 4.6)
  //    Opening z = +3.85..+5.35 (width 1.5m), height 2.6m, swings -X into Arcade Lounge
  // =========================================================================
  {
    const arcRoot = new THREE.Group();
    arcRoot.position.set(-14.0, 0, 4.6);
    group.add(arcRoot);

    for (const sz of [-0.77, 0.77]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.64, 0.09), frameMat);
      jamb.position.set(0, 1.32, sz);
      arcRoot.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 1.62), frameMat);
    lintel.position.set(0, 2.62, 0);
    arcRoot.add(lintel);

    const arcLedMat = createLedMat(0x00eeff);
    const arcLedOuter = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.48), arcLedMat);
    arcLedOuter.position.set(0.24, 2.62, 0);
    arcRoot.add(arcLedOuter);
    const arcLedInner = arcLedOuter.clone();
    arcLedInner.position.x = -0.24;
    arcRoot.add(arcLedInner);

    const northPivot = new THREE.Group();
    northPivot.position.set(0, 0, -0.72);
    arcRoot.add(northPivot);

    const southPivot = new THREE.Group();
    southPivot.position.set(0, 0, 0.72);
    arcRoot.add(southPivot);

    const buildArcadeLeaf = (pivot: THREE.Group, dirZ: 1 | -1): void => {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.085, 2.54, 0.71), heavyDoorMat);
      leaf.position.set(0, 1.27, dirZ * 0.355);
      pivot.add(leaf);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.095, 1.48, 0.24), smokedGlassMat);
      pane.position.set(0, 1.48, dirZ * 0.38);
      pivot.add(pane);
      for (const xSide of [-0.08, 0.08]) {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.54, 10), brassMat);
        handle.position.set(xSide, 1.15, dirZ * 0.58);
        pivot.add(handle);
      }
    };

    buildArcadeLeaf(northPivot, 1);
    buildArcadeLeaf(southPivot, -1);

    const arcDoor = registerDoor({
      id: 'arcade',
      position: new THREE.Vector3(-14.0, 0, 4.6),
      initialLocked: false,
      collider: {
        id: 'door-arcade',
        minX: -14.22,
        maxX: -13.84,
        minZ: 3.85,
        maxZ: 5.35,
        minY: 0,
        maxY: 2.7,
        active: true,
      },
      leftPivot: northPivot,
      rightPivot: southPivot,
      maxAngle: 1.48,
      leftSign: -1,
      rightSign: 1,
      statusLedMat: arcLedMat,
    });

    interactables.push({
      id: 'door-arcade',
      label: 'Open Arcade Lounge Door',
      position: new THREE.Vector3(-14.0, 1.3, 4.6),
      radius: 2.6,
      getLabel: () => (arcDoor.controller.isOpen ? 'Close Arcade Lounge Door' : 'Open Arcade Lounge Door'),
      onInteract: () => {
        arcDoor.controller.toggle();
      },
    });
  }

  // =========================================================================
  // 7. THE RUBY ROOM DOUBLE DOORS at (+14.0, 0, 4.6)
  //    Opening z = +3.85..+5.35 (width 1.5m), height 2.6m, swings +X into Ruby Room
  // =========================================================================
  {
    const rubyRoot = new THREE.Group();
    rubyRoot.position.set(14.0, 0, 4.6);
    group.add(rubyRoot);

    for (const sz of [-0.77, 0.77]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.64, 0.09), frameMat);
      jamb.position.set(0, 1.32, sz);
      rubyRoot.add(jamb);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 1.62), frameMat);
    lintel.position.set(0, 2.62, 0);
    rubyRoot.add(lintel);

    const rubyLedMat = createLedMat(0xff2c4d);
    const rubyLedOuter = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.48), rubyLedMat);
    rubyLedOuter.position.set(-0.24, 2.62, 0);
    rubyRoot.add(rubyLedOuter);
    const rubyLedInner = rubyLedOuter.clone();
    rubyLedInner.position.x = 0.24;
    rubyRoot.add(rubyLedInner);

    const northPivot = new THREE.Group();
    northPivot.position.set(0, 0, -0.72);
    rubyRoot.add(northPivot);

    const southPivot = new THREE.Group();
    southPivot.position.set(0, 0, 0.72);
    rubyRoot.add(southPivot);

    const buildRubyLeaf = (pivot: THREE.Group, dirZ: 1 | -1): void => {
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.085, 2.54, 0.71), velvetDoorMat);
      leaf.position.set(0, 1.27, dirZ * 0.355);
      pivot.add(leaf);
      const kick = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.24, 0.66), brassMat);
      kick.position.set(0, 0.14, dirZ * 0.355);
      pivot.add(kick);
      for (const xSide of [-0.08, 0.08]) {
        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, 0.52, 10).rotateX(Math.PI / 2),
          brassMat
        );
        bar.position.set(xSide, 1.05, dirZ * 0.355);
        pivot.add(bar);
      }
    };

    buildRubyLeaf(northPivot, 1);
    buildRubyLeaf(southPivot, -1);

    const rubyDoor = registerDoor({
      id: 'ruby',
      position: new THREE.Vector3(14.0, 0, 4.6),
      initialLocked: false,
      collider: {
        id: 'door-ruby',
        minX: 13.84,
        maxX: 14.22,
        minZ: 3.85,
        maxZ: 5.35,
        minY: 0,
        maxY: 2.7,
        active: true,
      },
      leftPivot: northPivot,
      rightPivot: southPivot,
      maxAngle: 1.48,
      leftSign: 1,
      rightSign: -1,
      statusLedMat: rubyLedMat,
    });

    interactables.push({
      id: 'door-ruby',
      label: 'Open Ruby Room Door',
      position: new THREE.Vector3(14.0, 1.3, 4.6),
      radius: 2.6,
      getLabel: () => (rubyDoor.controller.isOpen ? 'Close Ruby Room Door' : 'Open Ruby Room Door'),
      onInteract: () => {
        rubyDoor.controller.toggle();
      },
    });
  }

  const getDoorOpenness = (id: DoorController['id']): number => {
    const entry = doorById.get(id);
    return entry ? entry.controller.openness : 0;
  };

  const update = (dt: number): void => {
    const damp = 1 - Math.exp(-7.2 * Math.min(dt, 0.1));

    for (const d of internalDoors) {
      // Countdown NPC hold timer; auto-close when expired unless manually opened
      if (d.npcHoldTimer > 0) {
        d.npcHoldTimer = Math.max(0, d.npcHoldTimer - dt);
        if (d.npcHoldTimer === 0 && !d.manualOpen) {
          d.controller.isOpen = false;
        }
      }

      const target = d.controller.isOpen && !d.controller.locked ? 1 : 0;
      d.controller.openness += (target - d.controller.openness) * damp;
      if (Math.abs(d.controller.openness - target) < 0.002) {
        d.controller.openness = target;
      }

      const angle = d.controller.openness * d.maxAngle;
      if (d.leftPivot) {
        d.leftPivot.rotation.y = angle * d.leftSign;
      }
      if (d.rightPivot) {
        d.rightPivot.rotation.y = angle * d.rightSign;
      }

      // Live AABB collider toggle
      d.collider.active = d.controller.openness < 0.55;

      // Update status LED color
      if (d.controller.locked) {
        d.statusLedMat.color.setHex(0xff2448);
        d.statusLedMat.emissive.setHex(0xff1e38);
      } else if (d.controller.openness > 0.3) {
        d.statusLedMat.color.setHex(0x18ffb0);
        d.statusLedMat.emissive.setHex(0x10e89c);
      } else if (d.controller.id === 'vestibule') {
        d.statusLedMat.color.setHex(0xff3ce0);
        d.statusLedMat.emissive.setHex(0xff2bd6);
      } else {
        d.statusLedMat.color.setHex(0x3cf4ff);
        d.statusLedMat.emissive.setHex(0x00e5ff);
      }
    }
  };

  return {
    colliders,
    doors: internalDoors.map((d) => d.controller),
    interactables,
    getDoorOpenness,
    update,
  };
}
