import * as THREE from 'three';

/**
 * Generates a subtle procedural FDM 3D-printed layer-line bump texture
 * so enclosures look physically crafted rather than flat untextured plastic.
 */
export function createLayerLineBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y++) {
      // Subtle sinusoidal horizontal layer ridges + tiny filament grain
      const wave = Math.sin((y / 3.2) * Math.PI * 2) * 18;
      const micro = ((Math.sin(y * 12.9898) * 43758.5453) % 1) * 6;
      const val = Math.max(0, Math.min(255, Math.round(128 + wave + micro)));
      ctx.fillStyle = `rgb(${val},${val},${val})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Generates a clean engineering build-plate grid texture (subtle major/minor mm lines)
 * resembling a modern slicer bed / studio workbench surface.
 */
export function createBuildPlateTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#E6E9EE';
    ctx.fillRect(0, 0, size, size);

    // Subtle radial highlight in center
    const grad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size * 0.62);
    grad.addColorStop(0, '#ECEFF3');
    grad.addColorStop(1, '#DFE4EC');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 25x25 major squares -> 250x250mm virtual plate (10mm major, 5mm minor)
    const cells = 24;
    const step = size / cells;

    // Minor grid (5mm)
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= cells * 2; i++) {
      const p = (i * step) / 2;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    // Major grid (10mm)
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= cells; i++) {
      const p = i * step;
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
    }
    ctx.stroke();

    // Center crosshair axes
    ctx.strokeStyle = 'rgba(217, 91, 22, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(46, 84, 138, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    // Crisp outer plate border
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);

    // Corner markings
    ctx.fillStyle = 'rgba(71, 85, 105, 0.52)';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText('240 × 240 mm PLATE', 22, size - 20);
    ctx.textAlign = 'right';
    ctx.fillText('ORIGIN (0, 0)', size - 22, size - 20);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Generates a soft radial contact shadow alpha map directly under the enclosure.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.48);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.12)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates crisp silkscreen PCB surface texture with subtle traces and board label.
 */
export function createPcbLabelTexture(title: string, baseHex: string): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, width, height);

    // Subtle copper trace lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const y = 26 + i * 22;
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(140 + (i % 3) * 40, y);
      ctx.lineTo(175 + (i % 3) * 40, y + (i % 2 === 0 ? 12 : -12));
      ctx.lineTo(width - 20, y + (i % 2 === 0 ? 12 : -12));
      ctx.stroke();
    }

    // Silkscreen border frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    // Silkscreen label
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.toUpperCase().slice(0, 18), width / 2, height - 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
