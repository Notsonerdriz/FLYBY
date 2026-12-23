import * as THREE from 'three';
import { AIRFIELD_DEFINITIONS } from './AirfieldManager';
import type { AirfieldDefinition } from './AirfieldDefinition';

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createAsphaltTexture(seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create asphalt canvas context');

  const rand = createSeededRandom(seed);
  ctx.fillStyle = '#31363c';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain
  for (let i = 0; i < 6500; i += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const shade = 36 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Longitudinal tire wear streaks near centerline
  for (let i = 0; i < 42; i += 1) {
    const x = 190 + (rand() - 0.5) * 180;
    const w = 3 + rand() * 9;
    ctx.fillStyle = `rgba(18, 20, 24, ${0.06 + rand() * 0.1})`;
    ctx.fillRect(x, 0, w, 512);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 8);
  return texture;
}

function createTerrainTexture(seed: number, remote: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create terrain canvas context');

  const rand = createSeededRandom(seed);
  ctx.fillStyle = remote ? '#536143' : '#435840';
  ctx.fillRect(0, 0, 512, 512);

  // Natural grass/soil mottling
  for (let i = 0; i < 420; i += 1) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 8 + rand() * 36;
    const tone = rand();
    if (tone < 0.35) {
      ctx.fillStyle = remote ? 'rgba(98, 92, 66, 0.18)' : 'rgba(72, 92, 60, 0.22)';
    } else if (tone < 0.7) {
      ctx.fillStyle = remote ? 'rgba(66, 78, 52, 0.2)' : 'rgba(52, 74, 48, 0.22)';
    } else {
      ctx.fillStyle = remote ? 'rgba(116, 110, 82, 0.14)' : 'rgba(94, 108, 76, 0.14)';
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 6);
  return texture;
}

function createRunwayNumberTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create runway number canvas context');

  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = '#f2f5f0';
  ctx.font = 'bold 180px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 134);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addWindsock(parent: THREE.Group, x: number, y: number, z: number): void {
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 9, 6),
    new THREE.MeshStandardMaterial({ color: 0xcbd4d8, roughness: 0.6 }),
  );
  pole.position.set(x, y + 4.5, z);
  parent.add(pole);

  const orangeMat = new THREE.MeshBasicMaterial({ color: 0xff6b2b });
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf4f7f8 });
  for (let i = 0; i < 4; i += 1) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75 - i * 0.12, 0.87 - i * 0.12, 1.35, 8),
      i % 2 === 0 ? orangeMat : whiteMat,
    );
    seg.rotation.z = Math.PI / 2;
    seg.position.set(x + 1.1 + i * 1.28, y + 8.6, z);
    parent.add(seg);
  }
}

function createAirfieldGroup(
  af: AirfieldDefinition,
  asphaltTex: THREE.CanvasTexture,
  terrainTex: THREE.CanvasTexture,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `airfield-${af.id}`;
  const rw = af.runway;
  group.position.set(rw.centerX, 0, rw.centerZ);

  const shorelineMat = new THREE.MeshStandardMaterial({
    color: 0x6f685a,
    roughness: 0.96,
    metalness: 0.02,
  });
  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.96,
    metalness: 0.02,
  });
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.9,
    metalness: 0.06,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x454b52,
    roughness: 0.92,
    metalness: 0.04,
  });
  const markingMat = new THREE.MeshBasicMaterial({ color: 0xf0f2ec });
  const yellowMarkingMat = new THREE.MeshBasicMaterial({ color: 0xe6c15a });
  const buildingMat = new THREE.MeshStandardMaterial({
    color: af.category === 'REMOTE_AIRSTRIP' ? 0x6d7569 : 0x7c8890,
    roughness: 0.72,
    metalness: 0.25,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x263138,
    roughness: 0.85,
    metalness: 0.35,
  });
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8dc,
    roughness: 0.45,
    metalness: 0.4,
  });

  // Slightly wider shoreline base so the island sits convincingly in the ocean.
  const baseH = rw.elevationY + 6.5;
  const shoreline = new THREE.Mesh(
    new THREE.BoxGeometry(af.islandWidthM + 36, baseH - 0.8, af.islandLengthM + 36),
    shorelineMat,
  );
  shoreline.position.y = rw.elevationY - 0.8 - (baseH - 0.8) * 0.5;
  group.add(shoreline);

  // Textured grass/coastal ground slab
  const slabHeight = rw.elevationY + 6;
  const island = new THREE.Mesh(
    new THREE.BoxGeometry(af.islandWidthM, slabHeight, af.islandLengthM),
    terrainMat,
  );
  island.position.y = rw.elevationY - slabHeight * 0.5;
  group.add(island);

  // Runway tarmac
  const runway = new THREE.Mesh(
    new THREE.BoxGeometry(rw.widthM, 0.08, rw.lengthM),
    asphaltMat,
  );
  runway.position.y = rw.elevationY + 0.01;
  group.add(runway);

  // Centerline dashes
  const dashLength = 34;
  const dashGap = 24;
  const period = dashLength + dashGap;
  const dashCount = Math.floor((rw.lengthM - 220) / period);
  const startZ = -((dashCount - 1) * period) * 0.5;
  const dashGeo = new THREE.BoxGeometry(0.95, 0.04, dashLength);
  for (let i = 0; i < dashCount; i += 1) {
    const dash = new THREE.Mesh(dashGeo, markingMat);
    dash.position.set(0, rw.elevationY + 0.055, startZ + i * period);
    group.add(dash);
  }

  // Runway edge lines & aiming point blocks
  const edgeGeo = new THREE.BoxGeometry(0.55, 0.04, rw.lengthM - 20);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(edgeGeo, markingMat);
    edge.position.set(side * (rw.widthM * 0.5 - 1.5), rw.elevationY + 0.055, 0);
    group.add(edge);
  }

  // Piano-key threshold bars + aiming points + painted numbers (36 / 18)
  const barCount = Math.max(4, Math.floor((rw.widthM - 8) / 4.2));
  const barSpacing = (rw.widthM - 10) / (barCount - 1);
  const keyGeo = new THREE.BoxGeometry(2.1, 0.04, 24);
  const aimGeo = new THREE.BoxGeometry(5.5, 0.04, 26);

  for (const end of [-1, 1]) {
    const barZ = end * (rw.lengthM * 0.5 - 26);
    for (let i = 0; i < barCount; i += 1) {
      const bar = new THREE.Mesh(keyGeo, markingMat);
      bar.position.set(
        -(rw.widthM - 10) * 0.5 + i * barSpacing,
        rw.elevationY + 0.055,
        barZ,
      );
      group.add(bar);
    }

    const aimZ = end * (rw.lengthM * 0.5 - 165);
    for (const side of [-1, 1]) {
      const aim = new THREE.Mesh(aimGeo, markingMat);
      aim.position.set(side * (rw.widthM * 0.24), rw.elevationY + 0.055, aimZ);
      group.add(aim);
    }

    const numLabel = end === 1 ? rw.designationSouth : rw.designationNorth;
    const numMat = new THREE.MeshBasicMaterial({
      map: createRunwayNumberTexture(numLabel),
      transparent: true,
      depthWrite: false,
    });
    const numPlane = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), numMat);
    numPlane.rotation.set(-Math.PI / 2, 0, end === -1 ? Math.PI : 0);
    numPlane.position.set(0, rw.elevationY + 0.065, end * (rw.lengthM * 0.5 - 72));
    group.add(numPlane);
  }

  // Runway edge lights & green/red threshold lamps for visual approach lineup
  const edgeLightGeo = new THREE.BoxGeometry(1.1, 0.9, 1.1);
  const whiteLightMat = new THREE.MeshBasicMaterial({ color: 0xf6f8dc, fog: false });
  const greenLightMat = new THREE.MeshBasicMaterial({ color: 0x5effa2, fog: false });
  const amberLightMat = new THREE.MeshBasicMaterial({ color: 0xffb84a, fog: false });

  for (const side of [-1, 1]) {
    for (let z = -rw.lengthM * 0.48; z <= rw.lengthM * 0.48; z += 95) {
      const isCautionZone = Math.abs(z) > rw.lengthM * 0.34;
      const light = new THREE.Mesh(
        edgeLightGeo,
        isCautionZone ? amberLightMat : whiteLightMat,
      );
      light.position.set(side * (rw.widthM * 0.5 + 1.8), rw.elevationY + 0.45, z);
      group.add(light);
    }
  }
  for (const end of [-1, 1]) {
    for (let x = -rw.widthM * 0.45; x <= rw.widthM * 0.45; x += 6) {
      const lamp = new THREE.Mesh(edgeLightGeo, greenLightMat);
      lamp.position.set(x, rw.elevationY + 0.45, end * (rw.lengthM * 0.5 + 1.2));
      group.add(lamp);
    }
  }

  // Windsock beside runway approach end
  addWindsock(group, -(rw.widthM * 0.5 + 22), rw.elevationY, rw.lengthM * 0.32);

  // Taxiway, Apron & Yellow Parking Bay Lines
  if (af.hasApron) {
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(120, 0.07, 480),
      apronMat,
    );
    apron.position.set(rw.widthM * 0.5 + 92, rw.elevationY + 0.008, 110);
    group.add(apron);

    const taxiConnector = new THREE.Mesh(
      new THREE.BoxGeometry(42, 0.07, 26),
      apronMat,
    );
    taxiConnector.position.set(rw.widthM * 0.5 + 21, rw.elevationY + 0.008, 110);
    group.add(taxiConnector);

    const taxiLine = new THREE.Mesh(
      new THREE.BoxGeometry(42, 0.04, 0.5),
      yellowMarkingMat,
    );
    taxiLine.position.set(rw.widthM * 0.5 + 21, rw.elevationY + 0.055, 110);
    group.add(taxiLine);

    for (let b = -140; b <= 280; b += 84) {
      const bay = new THREE.Mesh(
        new THREE.BoxGeometry(36, 0.04, 0.55),
        yellowMarkingMat,
      );
      bay.position.set(rw.widthM * 0.5 + 92, rw.elevationY + 0.055, b);
      group.add(bay);
    }
  }

  // Detailed hangars with bay doors & fuel storage tanks
  const hangarGeo = new THREE.BoxGeometry(44, 16, 38);
  const roofGeo = new THREE.BoxGeometry(47, 2.4, 41);
  const doorGeo = new THREE.BoxGeometry(0.6, 11.5, 26);

  for (let i = 0; i < af.hangarCount; i += 1) {
    const hz = -60 + i * 74;
    const hx = rw.widthM * 0.5 + (af.hasApron ? 176 : 62);
    const hangar = new THREE.Mesh(hangarGeo, buildingMat);
    hangar.position.set(hx, rw.elevationY + 8, hz);
    group.add(hangar);

    const roof = new THREE.Mesh(roofGeo, doorMat);
    roof.position.set(hx, rw.elevationY + 17.1, hz);
    group.add(roof);

    const bayDoor = new THREE.Mesh(doorGeo, doorMat);
    bayDoor.position.set(hx - 22.1, rw.elevationY + 5.75, hz);
    group.add(bayDoor);
  }

  // Fuel tanks for operational realism
  const tankCount = af.category === 'MAIN_AIRBASE' ? 3 : af.category === 'COASTAL_AIRFIELD' ? 2 : 1;
  const tankX = -(rw.widthM * 0.5 + (af.category === 'REMOTE_AIRSTRIP' ? 46 : 72));
  for (let t = 0; t < tankCount; t += 1) {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(7.5, 7.5, 11, 14),
      tankMat,
    );
    tank.position.set(tankX, rw.elevationY + 5.5, -140 + t * 24);
    group.add(tank);
  }

  // Control tower with glass cab & rotating-style radar bar
  if (af.hasTower) {
    const towerX = rw.widthM * 0.5 + 150;
    const towerZ = -190;
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(12, 34, 12),
      buildingMat,
    );
    shaft.position.set(towerX, rw.elevationY + 17, towerZ);
    group.add(shaft);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(20, 7, 20),
      new THREE.MeshStandardMaterial({
        color: 0x16465e,
        roughness: 0.2,
        metalness: 0.6,
        emissive: 0x092434,
        emissiveIntensity: 0.4,
      }),
    );
    cab.position.set(towerX, rw.elevationY + 37, towerZ);
    group.add(cab);

    const towerRoof = new THREE.Mesh(
      new THREE.BoxGeometry(22, 1.4, 22),
      doorMat,
    );
    towerRoof.position.set(towerX, rw.elevationY + 41.2, towerZ);
    group.add(towerRoof);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.7, 9, 8),
      doorMat,
    );
    mast.position.set(towerX, rw.elevationY + 46, towerZ);
    group.add(mast);

    const radarDish = new THREE.Mesh(
      new THREE.BoxGeometry(7.5, 1.4, 1.2),
      tankMat,
    );
    radarDish.position.set(towerX, rw.elevationY + 50.8, towerZ);
    group.add(radarDish);
  }

  return group;
}

/**
 * Adds all 3 textured, detailed land-based airfields to the existing scene.
 */
export function addAirfieldsToScene(scene: THREE.Scene): THREE.Group {
  const container = new THREE.Group();
  container.name = 'flyby-airfields';

  const asphaltTex = createAsphaltTexture(2027);
  const mainTerrainTex = createTerrainTexture(4099, false);
  const remoteTerrainTex = createTerrainTexture(8191, true);

  for (const af of AIRFIELD_DEFINITIONS) {
    const terrainTex = af.category === 'REMOTE_AIRSTRIP' ? remoteTerrainTex : mainTerrainTex;
    container.add(createAirfieldGroup(af, asphaltTex, terrainTex));
  }
  scene.add(container);
  return container;
}
