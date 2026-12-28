import React, { useEffect, useRef } from 'react';
import { MapPin, X } from 'lucide-react';
import { HudSnapshot, MapMarker } from '../game/types';
import { POIS } from '../game/world/Terrain';

interface FullMapModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSetMarker: (m: MapMarker | null) => void;
}

export const FullMapModal: React.FC<FullMapModalProps> = ({
  hud,
  onClose,
  onSetMarker,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const size = 540;
  const worldRadius = 350;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const half = size / 2;
    const scale = half / worldRadius;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, size, size);

    // Island contour
    ctx.fillStyle = '#4d9e45';
    ctx.beginPath();
    ctx.arc(half, half, 305 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Sandy beach ring
    ctx.strokeStyle = '#e7cf9b';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Frost north
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.beginPath();
    ctx.arc(half - 25 * scale, half - 180 * scale, 95 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Vila Natal (Christmas Village south)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
    ctx.beginPath();
    ctx.arc(half, half + 195 * scale, 64 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const p = (i / 8) * size;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Named POIs
    ctx.textAlign = 'center';
    for (const poi of POIS) {
      const px = half + poi.x * scale;
      const pz = half + poi.z * scale;
      const isXmas = poi.biome === 'christmas';
      ctx.fillStyle = isXmas ? 'rgba(153, 27, 27, 0.92)' : 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(px - 46, pz - 10, 92, 18);
      if (isXmas) {
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px - 46, pz - 10, 92, 18);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px Chakra Petch, sans-serif';
      ctx.fillText(poi.name, px, pz + 3);
    }

    // Current storm
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(
      half + hud.stormCurrentCenter.x * scale,
      half + hud.stormCurrentCenter.z * scale,
      hud.stormCurrentRadius * scale,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Next safe zone
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      half + hud.stormNextCenter.x * scale,
      half + hud.stormNextCenter.z * scale,
      hud.stormNextRadius * scale,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();

    // Custom Marker
    if (hud.mapMarker) {
      const mx = half + hud.mapMarker.x * scale;
      const mz = half + hud.mapMarker.z * scale;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(mx, mz, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Teammates
    for (const mate of hud.teammates) {
      if (!mate.alive) continue;
      const tx = half + mate.x * scale;
      const tz = half + mate.z * scale;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(tx, tz, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.font = 'bold 10px Plus Jakarta Sans, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(mate.name, tx, tz - 10);
    }

    // Player Position
    const px = half + hud.playerPos.x * scale;
    const pz = half + hud.playerPos.z * scale;
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-hud.playerPos.yaw);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud]);

  const handleMapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const nz = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    onSetMarker({ x: nx * worldRadius, z: nz * worldRadius });
  };

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/80 flex items-center justify-center p-6">
      <div className="bg-slate-900 border border-white/15 rounded-xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <MapPin className="w-5 h-5 text-sky-400" />
              FRONTIER ISLAND TACTICAL MAP
            </h2>
            <p className="text-xs text-slate-400">
              Left-click anywhere to place a marker · Press M to close
            </p>
          </div>
          <div className="flex items-center gap-2">
            {hud.mapMarker && (
              <button
                type="button"
                onClick={() => onSetMarker(null)}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                Clear Marker
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          onClick={handleMapClick}
          className="rounded-lg border border-white/10 cursor-crosshair max-w-[82vw] max-h-[74vh]"
        />
      </div>
    </div>
  );
};
