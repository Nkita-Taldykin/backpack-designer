# Backpack Designer — project specification

Это полное задание проекта. Интерфейс программы на английском, документы для фабрики позже будут на русском, размеры в сантиметрах и литрах.

## GOAL

A free Windows desktop app where a user designs a backpack, bag or toiletry kit in 3D and exports a complete document package for a sewing factory (documents in Russian, app UI in English, metric units). No server, no accounts, no analytics, no network calls: everything works offline. The user saves and loads a project file manually.

## STACK

Electron + React + TypeScript + Vite + Three.js (React Three Fiber). Windows installer via electron-builder (NSIS .exe). Libraries: pdf-lib or jsPDF, exceljs, dxf-writer. Light, dark and system themes. Minimal UI, mouse and keyboard.

## CORE MODEL

A product is a set of flat panels (front, back, sides, bottom, top, flap, straps, handles). Each panel has a contour in cm, material, thickness and seam allowance. 3D is built from the panels. The whole project is one versioned JSON file with a migration path. Three categories: backpack, bag, toiletry kit (a kit can be nested inside a backpack).

The future body-fit preview must stay a separate model. Do not store body measurements inside the product. Do not add them to the project file until the user explicitly chooses to include them.

## THREE WAYS TO START

1. Template or from scratch with draggable handles for width, height, depth, top radius, taper, expansion.
2. Import of GLB/glTF/OBJ/STL shown as a translucent silhouette to trace (not editable).
3. Photo import shown as a 2D underlay; no AI 3D reconstruction in v1.

## EDITOR

Orbit/zoom; click a surface to add elements (pockets: patch, internal, zippered, hidden; zippers, handles, straps, loops, carabiners, organizers, shoe bag on carabiners, laptop sleeve, cable elastics, key tab) and choose an attachment method (stitched, zipper, velcro, snap, carabiner). Snap to surfaces, no overlaps, move/resize, cutaway view, undo/redo, colors and simple textures.

## FIT CHECK

User adds items (16" laptop, bottle, clothes, shoes) with L×W×H and weight. Show: Fits freely / Tight fit / Fits but hard to zip / Does not fit / Overloaded. Thresholds are configurable.

## BODY FIT PREVIEW (OPTIONAL, NOT IN V1)

Do NOT implement this now. It is an optional feature to be added later at any stage, and the architecture must allow it without a rewrite (keep the body model separate from the product model). A simple toggle "Show on body" displays a simplified mannequin (capsules and boxes, no realistic human model) with the product on its back. The user enters height, weight, back/torso length, shoulder width, and optionally chest and waist. The mannequin is built parametrically from these values. The app shows the backpack on the back with straps, and gives simple hints: "sits too low", "sits too high", "wider than shoulders", "straps too short/long". Body measurements are never sent anywhere, are not saved unless the user chooses to include them in the project file, and the feature has no AI and no photos of the user.

## MATERIALS

Small JSON catalog (waterproof nylon, polyester, Cordura, leather, zippers, buckles) with short properties that change the look and print short benefits in exports. Show a simple difficulty/cost hint ("cheap and easy to sew" vs "expensive, complex, rare contractor"), no exact prices.

## EXPORT (Russian text)

Tech pack PDF (views, dimensions with tolerances, BOM, hardware, threads, seams, reinforcements, colors); Excel/CSV BOM; SVG/PDF drawings; DXF patterns (one block per piece, layers for outline, seam line, allowance, notches, grain line, holes; follow DXF-AAMA/ASTM practice without overengineering) plus a 1:1 tiled A4 PDF; GLB and PNG; project JSON.

## LEGAL

An About screen: "Use only images and models you have the right to use", a disclaimer about pattern accuracy, and the app license. No third-party logos or trademarks.

## REPO AND GITHUB

This folder starts without Git. Default branch is `main`. `.gitignore` covers `node_modules`, `dist`, and `release`. README is in Russian. GitHub remote `origin` is `https://github.com/Nkita-Taldykin/backpack-designer.git`. Before the first commit, ask for a name and set `git user.name` for this folder only. For `git user.email`, use a placeholder in the form `name@users.noreply.github.com`, not a real personal email. Do not change global Git settings. After each stage, suggest a commit message and say which button to press. GitHub Actions: pushing a tag like `v0.1.0` builds the Windows installer and attaches it to a GitHub Release. Tags with a suffix like `-test` are pre-releases.

## STAGES

1. Electron + React skeleton, 3D scene with a box-backpack with handles, save/load JSON, themes.
2. Panel model and three category templates.
3. Elements, attachment methods, undo/redo.
4. Pockets, interior, and visual quality.
5. Photo underlay and mesh import silhouette.
6. Fit check, materials, difficulty hint.
7. PDF, Excel, SVG, PNG, GLB export.
8. DXF patterns and 1:1 PDF.
9. Installer build and automated GitHub Releases.
10. (optional, later, not in v1) Body fit preview.

Do one stage at a time. Do not start the next stage until the previous one is confirmed.

## WORKING RULES

- Keep this file as the full specification. `.cursor/rules/project.mdc` stays short and points here.
- Pin dependency versions in `package.json` (no "latest"). Use TypeScript strict mode, ESLint, and scripts: `dev`, `build`, `typecheck`, `lint`, `test`, `dist`.
- Keep unit tests for JSON save/load and migration.
- Do not add features that are not in the current stage.
- UI stays minimal. Code and code comments are in English.

## STAGE 1 DEFINITION OF DONE

1. `npm install` then `npm run dev` opens an Electron window.
2. A 3D box-shaped backpack has draggable handles for width, height and depth, and a live volume readout in liters.
3. File > Save writes a `.json` file. File > Open loads it back with identical dimensions.
4. A theme switch (light / dark / system) works.
5. The first commit is pushed to the GitHub repository after the app is confirmed and a commit author name is provided.

## STAGE 1 PROJECT FILE

Schema version 1. Body measurements are not part of this file.

```json
{
  "schemaVersion": 1,
  "product": {
    "category": "backpack",
    "widthCm": 30,
    "heightCm": 45,
    "depthCm": 18
  }
}
```

Volume in liters is width × height × depth in centimeters, divided by 1000. Handle dragging is limited to about 5–80 cm. Files outside that range still load if the numbers are positive, so Save and Open stay exact.

## STAGE 2 PROJECT FILE

Schema version 2. A version 1 file still opens. Its width, height and depth stay exactly as stored, the category stays backpack, and flat panels are added from the backpack template. Body measurements are still not part of this file.

A product has a category (`backpack`, `bag`, or `toiletry-kit`), the outer box in centimeters, and panels. Each panel has an id, a kind (`front`, `back`, `side`, `bottom`, `top`, `flap`, `strap`, `handle`), a name, a contour in centimeters (at least three points), a material name, thickness in centimeters, and seam allowance in centimeters.

```json
{
  "schemaVersion": 2,
  "product": {
    "category": "backpack",
    "widthCm": 30,
    "heightCm": 45,
    "depthCm": 18,
    "panels": [
      {
        "id": "front",
        "kind": "front",
        "name": "Front",
        "contourCm": [
          { "xCm": 0, "yCm": 0 },
          { "xCm": 30, "yCm": 0 },
          { "xCm": 30, "yCm": 45 },
          { "xCm": 0, "yCm": 45 }
        ],
        "material": "nylon",
        "thicknessCm": 0.1,
        "seamAllowanceCm": 1
      }
    ]
  }
}
```

Templates set the usual outer size and rebuild rectangular panels:

- Backpack: 30 × 45 × 18 cm. Front, back, two sides, bottom, top, flap, two straps, one handle. Material nylon.
- Bag: 36 × 30 × 14 cm. Front, back, two sides, bottom, two handles. No top, flap, or straps. Material polyester.
- Toiletry kit: 22 × 12 × 8 cm. Front, back, two sides, bottom, top, flap, one handle. No straps. Material nylon.

Thickness is 0.1 cm and seam allowance is 1 cm. The flap height is the depth plus a quarter of the height. A strap is 5 cm wide and 1.5 times the height. Dragging the box handles rebuilds these panels. Opening a version 2 file does not rebuild them, so an edited contour stays as saved.

Volume in liters is still width × height × depth in centimeters, divided by 1000.

## STRAP AND HANDLE SHAPES

Schema version 3. A version 1 file still opens as a backpack and receives the current backpack panels, including shaped straps. A version 2 file still opens with the same box and the same saved contour. Strap and handle panels gain a shape that matches that contour: length and both widths from the contour box, curve 0, padding 0.4 cm for a strap and 0.2 cm for a handle. The saved outline is not replaced. Other panels do not gain a shape. Body measurements are still not part of this file.

A strap or handle panel keeps every version 2 field and adds `shape`:

- `lengthCm` — length of the piece, greater than 0
- `widthTopCm` — width at the upper end, greater than 0
- `widthBottomCm` — width at the lower end, greater than 0
- `curvature` — 0 is straight, 1 is the full curve
- `paddingCm` — padding thickness, 0 or greater

The contour is the flat outline in centimeters. A strap contour is a ribbon, wider at one end when the widths differ, and bent into an S when curvature is above 0. A handle contour is a short loop, open along the bottom edge. Seam allowance stays on the panel.

Dragging the box handles or choosing a template rebuilds panels from these rules. An optional sternum strap is not part of the rebuild; the user adds or removes it.

- Backpack: 30 × 45 × 18 cm. Front, back, two sides, bottom, top, flap, two S-shaped shoulder straps (6 cm at the top, 3.5 cm at the bottom, length 1.5 times the height, padding 0.8 cm), one top handle loop. Material nylon. Sternum strap is off until the user adds it.
- Bag: 36 × 30 × 14 cm. Front, back, two sides, bottom, one straight shoulder strap (equal widths, curve 0, length 2.2 times the height), two handle loops. No top, flap, or padded S straps. Material polyester.
- Toiletry kit: 22 × 12 × 8 cm. Front, back, two sides, bottom, top, flap, one small hanging loop. No shoulder strap. Material nylon.

The contour in the example is shortened. A saved file stores the full outline.

## STAGE 3 — ELEMENTS

Schema version 4. Older files still open. Their box, panels, and strap shapes stay as they were, and the element list starts empty. Body measurements are still not part of this file.

An element is fastened to one panel. It is not a pattern panel. Each element has an id, a kind, a name, the panel id, an attachment, and a rectangle on that panel in centimeters (`xCm`, `yCm` is the lower-left corner, then `widthCm` and `heightCm`).

Kinds: `patch-pocket`, `internal-pocket`, `zippered-pocket`, `hidden-pocket`, `zipper`, `organizer`, `carabiner-loop`, `shoe-bag`, `laptop-sleeve`, `cable-elastics`, `key-tab`.

Attachment: `stitched`, `zipper`, `velcro`, `snap`, `carabiner`.

Two elements on the same panel may touch but must not overlap. A file that overlaps, or that points at a missing panel, does not open. Positions snap to 0.5 cm. Choosing a template starts from an empty element list. Dragging the box keeps an element when its panel still exists and the rectangle still fits; otherwise that element is dropped.

Undo and redo apply to edits in the window. The history is not stored in the file.

```json
{
  "schemaVersion": 4,
  "product": {
    "category": "backpack",
    "widthCm": 30,
    "heightCm": 45,
    "depthCm": 18,
    "panels": [],
    "elements": [
      {
        "id": "element-1",
        "kind": "patch-pocket",
        "name": "Patch pocket",
        "panelId": "front",
        "attachment": "stitched",
        "xCm": 4,
        "yCm": 8,
        "widthCm": 12,
        "heightCm": 14
      }
    ]
  }
}
```

The panels array in a real file is never empty. It is empty here only to keep the example short.

## STAGE 4 — POCKETS, INTERIOR, AND LOOK

Schema version 5. Older files still open. Their box, panels, and strap shapes stay as they were. Each existing element gains depth, rotation, a lock, a placement, and a closure. Body measurements are still not part of this file.

An element keeps every version 4 field and adds:

- `depthCm` — how far the item stands out from the panel, greater than 0
- `rotationDeg` — turn on the panel, from -180 to 180. The ring and the number field snap to 5 degrees. A loaded value stays exact.
- `locked` — when true, the item can be selected but not moved, resized, rotated, or deleted until it is unlocked
- `placement` — `outside` or `inside`
- `closure` — `open`, `zipper`, `hidden-zipper`, `flap-buckle`, `flap-magnet`, `velcro`, `snap`, `elastic`, or `drawstring`

Opening an older element fills the new fields:

- A zippered pocket or a zipper element gets closure `zipper`. A hidden pocket gets `hidden-zipper`. Cable elastics get `elastic`. An attachment of velcro or snap becomes that closure. Anything else gets `open`.
- An internal pocket, hidden pocket, organizer, laptop sleeve, cable elastics, or key tab is `inside`. Anything else is `outside`.
- Rotation is 0 and the item is unlocked.
- Depth is 2.5 cm, except 0.4 cm for a zipper and 0.8 cm for a carabiner loop or a key tab.

Kinds also include `compartment` and `divider`. Both are inside. A compartment is a box in the cavity. A divider is a wall standing off its panel: its rectangle is the footprint, and `depthCm` is how far the wall rises.

A 16-inch laptop sleeve is 36 × 25 × 2.5 cm and is placed on the back panel. If the back is smaller than 36 × 25 cm, adding it fails and the sleeve is not clipped to fit.

Edited position, width, and height snap to 0.5 cm. Edited depth snaps to 0.1 cm and is kept between 0.2 and 20 cm. An inside item is also limited by the cavity behind that panel. Two items on the same panel may touch but must not overlap, including when they are rotated. Inside and outside of the same panel share that rule. Duplicate places an unlocked copy on a free spot of the same panel, or fails when the panel is full. Choosing a template still starts from an empty element list. Dragging the box keeps an element when its panel still exists and the rotated rectangle still fits.

Inside view hides the front, the top, and the right side so the cavity can be edited. The other walls stay visible and faint. Preview swings shoulder straps, handles, and a hanging shoe bag on a short spring chain. Edit keeps those pieces on their exact shape. The chain is part of the app. No physics library and no downloaded model or texture.

```json
{
  "schemaVersion": 5,
  "product": {
    "category": "backpack",
    "widthCm": 30,
    "heightCm": 45,
    "depthCm": 18,
    "panels": [],
    "elements": [
      {
        "id": "element-1",
        "kind": "patch-pocket",
        "name": "Patch pocket",
        "panelId": "front",
        "attachment": "stitched",
        "closure": "zipper",
        "placement": "outside",
        "xCm": 4,
        "yCm": 8,
        "widthCm": 12,
        "heightCm": 14,
        "depthCm": 2.5,
        "rotationDeg": 0,
        "locked": false
      }
    ]
  }
}
```

The panels array in a real file is never empty. It is empty here only to keep the example short.

## STAGE 5 — PHOTO AND SILHOUETTE

Schema version 6. Older files still open. Their box, panels, strap shapes, and elements stay as they were. The reference list starts empty. Body measurements are still not part of this file.

A project keeps the version 5 product and adds `references`:

- `photo` — `null`, or a picture behind the product. Fields: `path`, `name` (the file name only), `widthCm` from 5 to 200, `opacity` from 0.05 to 1. The picture stays a flat image. Its height follows the file. It is not turned into a 3D shape.
- `silhouette` — `null`, or a mesh to trace. Fields: `path`, `name`, `format` (`glb`, `gltf`, `obj`, or `stl`), `scale` from 0.2 to 5, `opacity` from 0.05 to 1. Scale 1 fits the mesh inside the current box. The mesh is translucent and cannot be edited. Clicks pass through it.

The JSON stores the path, not the file bytes. If the file is missing, the project still opens and the window says so. A glTF may read other files only from its own folder, such as a `.bin`. It does not use the network. One file is at most 32 MB. A bad path, name, format, or number does not open.

File → New clears both references. Choosing a template or dragging the box does not.

```json
{
  "schemaVersion": 6,
  "product": {
    "category": "backpack",
    "widthCm": 30,
    "heightCm": 45,
    "depthCm": 18,
    "panels": [],
    "elements": []
  },
  "references": {
    "photo": {
      "path": "C:\\Users\\me\\side.jpg",
      "name": "side.jpg",
      "widthCm": 45,
      "opacity": 0.45
    },
    "silhouette": {
      "path": "C:\\Users\\me\\pack.glb",
      "name": "pack.glb",
      "format": "glb",
      "scale": 1,
      "opacity": 0.35
    }
  }
}
```

```json
{
  "schemaVersion": 3,
  "product": {
    "category": "backpack",
    "widthCm": 30,
    "heightCm": 45,
    "depthCm": 18,
    "panels": [
      {
        "id": "strap-left",
        "kind": "strap",
        "name": "Left strap",
        "contourCm": [{ "xCm": 0, "yCm": 0 }],
        "material": "nylon",
        "thicknessCm": 0.1,
        "seamAllowanceCm": 1,
        "shape": {
          "lengthCm": 67.5,
          "widthTopCm": 6,
          "widthBottomCm": 3.5,
          "curvature": 0.65,
          "paddingCm": 0.8
        }
      }
    ]
  }
}
```

## SCHEMA 7 — LABELS, STERNUM STRAP, PHOTO POSE

Older files still open. A photo gains `xCm`, `yCm`, `zCm`, and `rotationDeg`. A missing pose is placed just to the left of the box so the picture is visible, facing the camera. The sternum strap gains `mountHeightCm`, how far it sits down the shoulder straps. It stays backpack-only.

## SCHEMA 8 — MODEL AS THE PRODUCT

Older files still open. A silhouette gains `role` (`trace` or `product`) and `parts`. `trace` stays the see-through ghost. `product` hides the box and stretches the mesh to the current width, height, and depth in centimeters. The JSON still stores the path, not the bytes. Each part edit stores id, hidden, deleted, move, and scale. An element may store `surface` (a point on the model) and still keeps its panel. Flat patterns still come from the template panels.

Volume for a product-role model uses the closed surface when that volume is plausible. Otherwise it uses a coarse grid, then the outer box. The window says which method it used.

## SCHEMA 10 — BACK SIDE AND BOX RESTORE

Older files still open. A model gains `backSide` (`front`, `back`, `left`, or `right`) and `boxBefore`. A missing side is `back`. `boxBefore` is null until Use as product. Back to box restores that size and shows the template again. The photo file is still only a path. A new photo starts behind the product.

## SCHEMA 11 — CRAFT ITEMS

Older fit items still open. Each item gains a shape (`box`, `rounded-box`, or `cylinder`), a color, a placed flag, a lock, and a pose in centimeters and degrees. Missing fields become a box at the center, not placed. The material catalog is unchanged.

## SCHEMA 9 — FIT AND MATERIALS

Older files still open with an empty fit list. `fit` stores thresholds, a weight limit, and items with length, width, height, weight, and a space (`product` or a compartment id). The material catalog stays in the app. A panel's `material` name selects a catalog row. The estimate uses template panel areas, including seam allowance, plus a small hardware weight. It does not measure an imported mesh.

