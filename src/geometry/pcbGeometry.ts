import * as THREE from 'three';
import { ElectronicComponentDef, PlacedComponent } from '../types';
import { createPcbLabelTexture } from './textures';

/**
 * Shared reusable PBR materials for electronic sub-parts so draw state stays lean.
 */
function createSubMaterials() {
  return {
    rfShield: new THREE.MeshStandardMaterial({
      color: '#C7CDD6',
      roughness: 0.26,
      metalness: 0.9,
    }),
    usbMetal: new THREE.MeshStandardMaterial({
      color: '#AEB6C2',
      roughness: 0.28,
      metalness: 0.88,
    }),
    goldPad: new THREE.MeshStandardMaterial({
      color: '#D4A843',
      roughness: 0.32,
      metalness: 0.85,
    }),
    blackIc: new THREE.MeshStandardMaterial({
      color: '#1E2228',
      roughness: 0.55,
      metalness: 0.08,
    }),
    darkPlastic: new THREE.MeshStandardMaterial({
      color: '#232830',
      roughness: 0.72,
      metalness: 0.04,
    }),
    oledGlass: new THREE.MeshPhysicalMaterial({
      color: '#0D1117',
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    }),
    oledActive: new THREE.MeshStandardMaterial({
      color: '#0E1F33',
      emissive: '#38BDF8',
      emissiveIntensity: 0.45,
      roughness: 0.2,
    }),
    relayBlue: new THREE.MeshStandardMaterial({
      color: '#1F6ED4',
      roughness: 0.44,
      metalness: 0.05,
    }),
    terminalGreen: new THREE.MeshStandardMaterial({
      color: '#1B8A5A',
      roughness: 0.62,
      metalness: 0.03,
    }),
    batteryWrap: new THREE.MeshStandardMaterial({
      color: '#D95B16',
      roughness: 0.42,
      metalness: 0.12,
    }),
    coinCell: new THREE.MeshStandardMaterial({
      color: '#D1D5DB',
      roughness: 0.18,
      metalness: 0.95,
    }),
    whiteSensor: new THREE.MeshStandardMaterial({
      color: '#ECEEF2',
      roughness: 0.58,
      metalness: 0.02,
    }),
    cameraBarrel: new THREE.MeshStandardMaterial({
      color: '#181B20',
      roughness: 0.38,
      metalness: 0.25,
    }),
    lensGlass: new THREE.MeshPhysicalMaterial({
      color: '#12263A',
      roughness: 0.06,
      metalness: 0.35,
      clearcoat: 1.0,
    }),
    buttonCap: new THREE.MeshStandardMaterial({
      color: '#E5E7EB',
      roughness: 0.5,
      metalness: 0.1,
    }),
    ledRed: new THREE.MeshStandardMaterial({
      color: '#EF4444',
      emissive: '#EF4444',
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
    selectionRing: new THREE.LineBasicMaterial({
      color: '#D95B16',
    }),
  };
}

let cachedMats: ReturnType<typeof createSubMaterials> | null = null;
function getSubMaterials() {
  if (!cachedMats) cachedMats = createSubMaterials();
  return cachedMats;
}

/**
 * Helper to create a box sitting on top of baseY (so nothing floats or clips).
 */
function boxOn(
  w: number,
  h: number,
  d: number,
  x: number,
  baseY: number,
  z: number,
  mat: THREE.Material
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, baseY + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * Builds a rich multi-part procedural 3D electronic board group whose origin
 * sits at bottom-center of the PCB (y = 0).
 */
export function buildPcbGroup(
  placement: PlacedComponent,
  def: ElectronicComponentDef,
  isSelected: boolean,
  floorThickness: number
): THREE.Group {
  const mats = getSubMaterials();
  const group = new THREE.Group();
  group.userData.instanceId = placement.instanceId;
  group.userData.isComponent = true;

  const { width: w, depth: d, pcbThickness: t } = def;

  // PCB base slab with procedural silkscreen on top face
  const pcbTex = createPcbLabelTexture(def.shortName, def.pcbColor);
  const sideMat = new THREE.MeshStandardMaterial({
    color: def.pcbColor,
    roughness: 0.62,
    metalness: 0.08,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: pcbTex,
    roughness: 0.55,
    metalness: 0.08,
  });

  const pcbMesh = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    sideMat,
    sideMat,
  ]);
  pcbMesh.position.y = t / 2;
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  pcbMesh.userData.instanceId = placement.instanceId;
  group.add(pcbMesh);

  // Brass mounting hole rings
  for (const hole of def.mountingHoles) {
    const ringGeo = new THREE.CylinderGeometry(
      hole.diameter * 0.5 + 0.85,
      hole.diameter * 0.5 + 0.85,
      t + 0.08,
      16
    );
    const ring = new THREE.Mesh(ringGeo, mats.goldPad);
    ring.position.set(hole.x, t / 2, hole.z);
    group.add(ring);

    const inner = new THREE.Mesh(
      new THREE.CylinderGeometry(hole.diameter * 0.45, hole.diameter * 0.45, t + 0.14, 14),
      mats.darkPlastic
    );
    inner.position.set(hole.x, t / 2, hole.z);
    group.add(inner);
  }

  // Board-specific realistic multi-part hardware details
  switch (def.visualStyle) {
    case 'wemos-d1': {
      // ESP-12F RF Shield
      group.add(boxOn(15.2, 2.8, 15.8, 3.2, t, 0, mats.rfShield));
      // PCB Antenna trace block
      group.add(boxOn(6.2, 0.35, 14.5, 13.5, t, 0, mats.goldPad));
      // Micro-USB port at left edge
      group.add(boxOn(5.6, 2.8, 7.6, -w / 2 + 1.8, t, 0, mats.usbMetal));
      // Pin headers along edges
      group.add(boxOn(20.0, 2.2, 2.2, -1, t, -d / 2 + 1.8, mats.darkPlastic));
      group.add(boxOn(20.0, 2.2, 2.2, -1, t, d / 2 - 1.8, mats.darkPlastic));
      // Reset button
      group.add(boxOn(3.2, 1.5, 2.2, -w / 2 + 5.2, t, -d / 2 + 4.4, mats.buttonCap));
      break;
    }

    case 'nodemcu': {
      group.add(boxOn(18.0, 3.0, 16.0, 6.0, t, 0, mats.rfShield));
      group.add(boxOn(7.5, 0.3, 15.0, 21.0, t, 0, mats.goldPad));
      group.add(boxOn(5.8, 2.9, 7.8, -w / 2 + 2.0, t, 0, mats.usbMetal));
      group.add(boxOn(4.5, 1.0, 4.5, -13.0, t, 0, mats.blackIc));
      // Dual pin headers
      group.add(boxOn(38.0, 2.4, 2.4, 0, t, -d / 2 + 3.0, mats.darkPlastic));
      group.add(boxOn(38.0, 2.4, 2.4, 0, t, d / 2 - 3.0, mats.darkPlastic));
      // RST / FLASH buttons
      group.add(boxOn(3.4, 1.6, 2.4, -w / 2 + 6.5, t, -5.8, mats.buttonCap));
      group.add(boxOn(3.4, 1.6, 2.4, -w / 2 + 6.5, t, 5.8, mats.buttonCap));
      break;
    }

    case 'esp32-devkit': {
      group.add(boxOn(18.0, 3.2, 16.2, 6.5, t, 0, mats.rfShield));
      group.add(boxOn(6.5, 0.3, 15.5, 19.5, t, 0, mats.goldPad));
      group.add(boxOn(5.8, 2.9, 7.8, -w / 2 + 2.0, t, 0, mats.usbMetal));
      group.add(boxOn(4.8, 1.1, 4.8, -10.5, t, 0, mats.blackIc));
      group.add(boxOn(38.0, 2.5, 2.4, -1.0, t, -d / 2 + 2.2, mats.darkPlastic));
      group.add(boxOn(38.0, 2.5, 2.4, -1.0, t, d / 2 - 2.2, mats.darkPlastic));
      group.add(boxOn(3.0, 1.6, 2.2, -w / 2 + 6.5, t, -6.5, mats.buttonCap));
      group.add(boxOn(3.0, 1.6, 2.2, -w / 2 + 6.5, t, 6.5, mats.buttonCap));
      group.add(boxOn(1.5, 0.8, 1.0, -8, t, -7, mats.ledRed));
      break;
    }

    case 'esp32-s3': {
      group.add(boxOn(19.0, 3.2, 17.6, 11.0, t, 0, mats.rfShield));
      group.add(boxOn(7.0, 0.3, 16.5, 25.0, t, 0, mats.goldPad));
      // Dual USB-C ports
      group.add(boxOn(7.0, 3.2, 8.8, -w / 2 + 2.5, t, -5.5, mats.usbMetal));
      group.add(boxOn(7.0, 3.2, 8.8, -w / 2 + 2.5, t, 5.5, mats.usbMetal));
      group.add(boxOn(46.0, 2.4, 2.2, 0, t, -d / 2 + 2.0, mats.darkPlastic));
      group.add(boxOn(46.0, 2.4, 2.2, 0, t, d / 2 - 2.0, mats.darkPlastic));
      group.add(boxOn(3.2, 1.6, 2.4, -10.5, t, 0, mats.buttonCap));
      break;
    }

    case 'esp32-c3': {
      group.add(boxOn(6.8, 3.0, 8.6, -w / 2 + 2.4, t, 0, mats.usbMetal));
      group.add(boxOn(5.2, 1.0, 5.2, 1.0, t, 0, mats.blackIc));
      group.add(boxOn(3.0, 1.5, 1.8, 8.2, t, 0, mats.whiteSensor));
      group.add(boxOn(1.8, 1.1, 1.4, -1.5, t, -5.5, mats.buttonCap));
      group.add(boxOn(1.8, 1.1, 1.4, -1.5, t, 5.5, mats.buttonCap));
      break;
    }

    case 'esp32-cam': {
      // Camera base + lens barrel
      group.add(boxOn(8.6, 3.5, 8.6, -2.0, t, 0, mats.cameraBarrel));
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(4.3, 4.5, 6.2, 24),
        mats.cameraBarrel
      );
      barrel.position.set(-2.0, t + 3.5 + 3.1, 0);
      barrel.castShadow = true;
      group.add(barrel);

      const glass = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.4, 20), mats.lensGlass);
      glass.position.set(-2.0, t + 9.75, 0);
      group.add(glass);

      // microSD slot on right side
      group.add(boxOn(12.2, 2.0, 13.5, w / 2 - 6.2, t, 0, mats.rfShield));
      // Flash LED
      group.add(boxOn(3.4, 1.2, 3.4, -11.5, t, -6.5, mats.whiteSensor));
      break;
    }

    case 'ds3231': {
      // CR2032 coin cell holder + battery
      group.add(boxOn(23.0, 5.0, 20.5, 1.5, t, 0, mats.darkPlastic));
      const battery = new THREE.Mesh(
        new THREE.CylinderGeometry(9.6, 9.6, 3.2, 24),
        mats.coinCell
      );
      battery.position.set(1.5, t + 5.2, 0);
      battery.castShadow = true;
      group.add(battery);
      // DS3231 chip
      group.add(boxOn(8.2, 1.8, 6.0, -13.0, t, 0, mats.blackIc));
      // Right-angle pin header
      group.add(boxOn(2.4, 5.5, 14.0, -w / 2 + 2.0, t, 0, mats.goldPad));
      break;
    }

    case 'ds1307': {
      group.add(boxOn(20.5, 4.6, 20.5, 0, t, 1.2, mats.darkPlastic));
      const battery = new THREE.Mesh(
        new THREE.CylinderGeometry(9.2, 9.2, 2.8, 24),
        mats.coinCell
      );
      battery.position.set(0, t + 4.8, 1.2);
      group.add(battery);
      group.add(boxOn(5.0, 1.5, 4.2, 0, t, -10.0, mats.blackIc));
      break;
    }

    case 'oled-096': {
      group.add(boxOn(25.8, 1.5, 17.5, 0, t, 1.2, mats.oledGlass));
      group.add(boxOn(22.2, 0.25, 11.4, 0, t + 1.5, 1.0, mats.oledActive));
      group.add(boxOn(10.0, 2.2, 2.2, 0, t, -d / 2 + 2.2, mats.darkPlastic));
      break;
    }

    case 'oled-130': {
      group.add(boxOn(33.2, 1.6, 21.0, 0, t, 1.4, mats.oledGlass));
      group.add(boxOn(29.4, 0.25, 15.0, 0, t + 1.6, 1.2, mats.oledActive));
      group.add(boxOn(10.0, 2.2, 2.2, 0, t, -d / 2 + 2.2, mats.darkPlastic));
      break;
    }

    case 'dht22': {
      group.add(boxOn(19.5, 6.8, 14.5, 2.2, t, 0, mats.whiteSensor));
      break;
    }

    case 'bme280': {
      group.add(boxOn(2.6, 1.2, 2.6, -2.0, t, 0, mats.rfShield));
      group.add(boxOn(10.0, 2.0, 2.0, 0, t, -d / 2 + 1.8, mats.goldPad));
      break;
    }

    case 'battery-18650': {
      // Cradle end walls
      group.add(boxOn(3.2, 14.0, d - 1, -w / 2 + 1.6, t, 0, mats.darkPlastic));
      group.add(boxOn(3.2, 14.0, d - 1, w / 2 - 1.6, t, 0, mats.darkPlastic));
      // 18650 cylindrical Li-ion cell
      const cell = new THREE.Mesh(
        new THREE.CylinderGeometry(9.0, 9.0, 65.0, 24),
        mats.batteryWrap
      );
      cell.rotation.z = Math.PI / 2;
      cell.position.set(0, t + 9.4, 0);
      cell.castShadow = true;
      group.add(cell);
      const posCap = new THREE.Mesh(
        new THREE.CylinderGeometry(3.8, 3.8, 1.8, 16),
        mats.rfShield
      );
      posCap.rotation.z = Math.PI / 2;
      posCap.position.set(33.2, t + 9.4, 0);
      group.add(posCap);
      break;
    }

    case 'tp4056': {
      group.add(boxOn(6.8, 3.0, 8.8, -w / 2 + 2.4, t, 0, mats.usbMetal));
      group.add(boxOn(4.8, 1.2, 4.8, 2.0, t, 0, mats.blackIc));
      group.add(boxOn(1.5, 0.8, 1.0, -5.0, t, -4.5, mats.ledRed));
      break;
    }

    case 'relay-1ch': {
      // Blue Songle relay cube
      group.add(boxOn(19.0, 15.2, 15.4, -2.5, t, 0, mats.relayBlue));
      // Green screw terminal block on right side
      group.add(boxOn(8.2, 9.5, 15.8, w / 2 - 5.2, t, 0, mats.terminalGreen));
      // Screw heads on terminal
      for (const tz of [-5, 0, 5]) {
        const sc = new THREE.Mesh(
          new THREE.CylinderGeometry(1.5, 1.5, 0.8, 12),
          mats.rfShield
        );
        sc.position.set(w / 2 - 5.2, t + 9.6, tz);
        group.add(sc);
      }
      // Optocoupler + pin headers
      group.add(boxOn(4.8, 2.4, 4.8, -16.5, t, 3.2, mats.blackIc));
      group.add(boxOn(2.4, 5.2, 7.8, -w / 2 + 2.2, t, 0, mats.darkPlastic));
      break;
    }

    case 'wemos-d1-clone': {
      // ESP-12F RF Shield + PCB Antenna + USB-C shell (no corner mounting holes)
      group.add(boxOn(15.2, 2.6, 15.8, 3.2, t, 0, mats.rfShield));
      group.add(boxOn(6.2, 0.35, 14.5, 13.5, t, 0, mats.goldPad));
      group.add(boxOn(6.8, 3.0, 8.8, -w / 2 + 2.2, t, 0, mats.usbMetal));
      group.add(boxOn(20.0, 2.1, 2.2, -1, t, -d / 2 + 1.8, mats.darkPlastic));
      group.add(boxOn(20.0, 2.1, 2.2, -1, t, d / 2 - 1.8, mats.darkPlastic));
      group.add(boxOn(3.0, 1.3, 2.0, -w / 2 + 6.0, t, -d / 2 + 4.4, mats.buttonCap));
      break;
    }

    case 'buzzer-12mm': {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(5.9, 5.9, 8.2, 24),
        mats.darkPlastic
      );
      body.position.set(0, t + 4.1, 0);
      body.castShadow = true;
      group.add(body);
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 1.5, 0.5, 16),
        mats.rfShield
      );
      hole.position.set(0, t + 8.3, 0);
      group.add(hole);
      break;
    }

    case 'speaker-28mm': {
      const frame = new THREE.Mesh(
        new THREE.CylinderGeometry(13.8, 13.8, 2.6, 28),
        mats.darkPlastic
      );
      frame.position.set(0, t + 1.3, 0);
      frame.castShadow = true;
      group.add(frame);
      const magnet = new THREE.Mesh(
        new THREE.CylinderGeometry(7.2, 7.2, 1.6, 24),
        mats.rfShield
      );
      magnet.position.set(0, t + 3.4, 0);
      group.add(magnet);
      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(10.5, 7.5, 0.5, 24),
        mats.blackIc
      );
      cone.position.set(0, t + 2.8, 0);
      group.add(cone);
      break;
    }

    case 'speaker-oval': {
      group.add(boxOn(28.0, 3.0, 18.0, 0, t, 0, mats.darkPlastic));
      group.add(boxOn(18.0, 2.0, 11.0, 0, t + 3.0, 0, mats.rfShield));
      break;
    }

    case 'button-tactile': {
      group.add(boxOn(11.6, 2.6, 11.6, 0, t, 0, mats.darkPlastic));
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(3.4, 3.4, 3.2, 20),
        mats.batteryWrap
      );
      cap.position.set(0, t + 4.2, 0);
      cap.castShadow = true;
      group.add(cap);
      break;
    }

    case 'button-panel': {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(7.6, 7.6, 7.0, 24),
        mats.rfShield
      );
      barrel.position.set(0, t + 3.5, 0);
      barrel.castShadow = true;
      group.add(barrel);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(6.6, 6.8, 3.2, 24),
        mats.ledRed
      );
      cap.position.set(0, t + 8.6, 0);
      group.add(cap);
      break;
    }

    case 'rotary-ec11': {
      group.add(boxOn(12.2, 5.2, 11.8, 0, t, 0, mats.rfShield));
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(3.5, 3.5, 4.5, 18),
        mats.rfShield
      );
      collar.position.set(0, t + 7.4, 0);
      group.add(collar);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(3.0, 3.0, 8.6, 18),
        mats.usbMetal
      );
      shaft.position.set(0, t + 13.9, 0);
      shaft.castShadow = true;
      group.add(shaft);
      break;
    }

    case 'slide-switch': {
      group.add(boxOn(8.6, 3.6, 4.2, 0, t, 0, mats.rfShield));
      group.add(boxOn(2.6, 3.8, 2.6, -1.2, t + 3.6, 0, mats.blackIc));
      break;
    }

    case 'rocker-switch': {
      group.add(boxOn(19.6, 9.0, 13.6, 0, t, 0, mats.darkPlastic));
      const rocker = boxOn(16.0, 3.4, 10.6, 0, t + 9.0, 0, mats.ledRed);
      rocker.rotation.z = 0.08;
      group.add(rocker);
      break;
    }

    case 'hcsr04': {
      // Twin metallic ultrasonic transducer cylinders
      for (const tx of [-13.0, 13.0]) {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(7.9, 7.9, 12.2, 24),
          mats.rfShield
        );
        cyl.position.set(tx, t + 6.1, 0);
        cyl.castShadow = true;
        group.add(cyl);
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(6.8, 6.8, 0.4, 24),
          mats.darkPlastic
        );
        mesh.position.set(tx, t + 12.3, 0);
        group.add(mesh);
      }
      group.add(boxOn(6.2, 3.6, 3.0, 0, t, 0, mats.rfShield));
      break;
    }

    case 'pir-hcsr501': {
      // White Fresnel hemispherical motion dome
      group.add(boxOn(22.8, 3.0, 22.8, 0, t, 0, mats.whiteSensor));
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(11.1, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        mats.whiteSensor
      );
      dome.position.set(0, t + 3.0, 0);
      dome.castShadow = true;
      group.add(dome);
      break;
    }

    case 'barrel-jack': {
      group.add(boxOn(14.2, 8.8, 8.6, 0, t, 0, mats.darkPlastic));
      const port = new THREE.Mesh(
        new THREE.CylinderGeometry(3.2, 3.2, 2.0, 18),
        mats.rfShield
      );
      port.rotation.z = Math.PI / 2;
      port.position.set(-w / 2 + 0.6, t + 4.4, 0);
      group.add(port);
      break;
    }

    case 'microsd-mod': {
      group.add(boxOn(15.2, 2.2, 14.2, w / 2 - 7.8, t, 0, mats.rfShield));
      group.add(boxOn(4.5, 1.2, 4.5, -5.0, t, 0, mats.blackIc));
      group.add(boxOn(2.6, 2.2, 13.0, -w / 2 + 2.4, t, 0, mats.goldPad));
      break;
    }

    case 'ws2812-stick': {
      for (let i = 0; i < 8; i++) {
        const x = -21.0 + i * 6.0;
        group.add(boxOn(4.6, 1.6, 4.6, x, t, 0, mats.whiteSensor));
      }
      break;
    }

    default: {
      // Custom generic component block
      const bodyH = Math.max(0.8, def.height - t);
      group.add(boxOn(w * 0.72, bodyH * 0.65, d * 0.68, 0, t, 0, mats.blackIc));
      // Render port stubs for visual verification
      for (const port of def.ports) {
        if (port.side === 'top') continue;
        const isUSB = port.shape === 'usb-c' || port.shape === 'micro-usb';
        const pMat = isUSB ? mats.usbMetal : mats.darkPlastic;
        let px = 0;
        let pz = 0;
        let pw = 5.5;
        let pd = 5.5;
        if (port.side === 'left') {
          px = -w / 2 + 2.2;
          pz = -port.offsetX;
          pd = Math.min(d - 2, port.width * 0.82);
        } else if (port.side === 'right') {
          px = w / 2 - 2.2;
          pz = port.offsetX;
          pd = Math.min(d - 2, port.width * 0.82);
        } else if (port.side === 'front') {
          px = port.offsetX;
          pz = d / 2 - 2.2;
          pw = Math.min(w - 2, port.width * 0.82);
        } else if (port.side === 'back') {
          px = -port.offsetX;
          pz = -d / 2 + 2.2;
          pw = Math.min(w - 2, port.width * 0.82);
        }
        group.add(boxOn(pw, Math.min(bodyH, port.height * 0.75), pd, px, t, pz, pMat));
      }
      break;
    }
  }

  // Crisp selection wireframe frame when active
  if (isSelected) {
    const pad = 1.6;
    const pts = [
      new THREE.Vector3(-w / 2 - pad, 0.3, -d / 2 - pad),
      new THREE.Vector3(w / 2 + pad, 0.3, -d / 2 - pad),
      new THREE.Vector3(w / 2 + pad, 0.3, d / 2 + pad),
      new THREE.Vector3(-w / 2 - pad, 0.3, d / 2 + pad),
      new THREE.Vector3(-w / 2 - pad, 0.3, -d / 2 - pad),
    ];
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const frame = new THREE.Line(lineGeo, mats.selectionRing);
    group.add(frame);
  }

  group.position.set(placement.x, floorThickness + placement.elevation, placement.z);
  group.rotation.y = THREE.MathUtils.degToRad(placement.rotation);

  // Tag all child meshes for easy raycasting
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.userData.instanceId = placement.instanceId;
      child.userData.isComponent = true;
    }
  });

  return group;
}
