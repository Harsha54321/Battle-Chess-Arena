# Arena models (optional drop-in slots)

The 3D arena ships with built-in armour-warrior pieces and a Hogwarts-style hall, so it works with
no files here. When you have higher-quality models (for example from Tripo), drop them in this folder
and list them in `manifest.json`. Nothing else needs to change; a missing file falls back to the
built-in piece.

```json
{
  "pieces": {
    "pawn": "pawn.glb",
    "rook": "rook.glb",
    "knight": "knight.glb",
    "bishop": "bishop.glb",
    "queen": "queen.glb",
    "king": "king.glb"
  },
  "tint": { "white": "#efe6d2", "black": "#2a2420" },
  "scale": { "king": 1.05 },
  "yaw": { "knight": 1.5708 }
}
```

## Piece model checklist

* One `.glb` per piece type (6 files). The same model is used for both sides and tinted white or black.
  Set `"tint": { "mode": "keep" }` to keep the model's own textures instead.
* Standing on its own base, centred, facing +Z (front towards the camera at the file's origin). Use
  `yaw` (radians) in the manifest if a model faces another way.
* The model is scaled automatically to the piece height used by the game (pawn smallest, king tallest),
  so the units of the file do not matter. Use `scale` to make one piece a bit larger or smaller.
* Budget: 10k-25k triangles per piece, textures 2K or smaller, a few MB per file. There are 32 pieces
  on the board, so lighter is smoother on phones.

## Rooms

`rooms` is reserved for the next step (themed rooms: hall, dungeon, battlefield). The current hall is
generated in code (`src/three/arena/room.js`).
