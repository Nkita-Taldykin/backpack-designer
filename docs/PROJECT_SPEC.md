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
4. Photo underlay and mesh import silhouette.
5. Fit check, materials, difficulty hint.
6. PDF, Excel, SVG, PNG, GLB export.
7. DXF patterns and 1:1 PDF.
8. Installer build and automated GitHub Releases.
9. (optional, later) Body fit preview.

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
