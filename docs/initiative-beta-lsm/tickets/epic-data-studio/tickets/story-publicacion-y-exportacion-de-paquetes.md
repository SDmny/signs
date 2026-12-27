---
id: 6
type: story
title: "Publicación y exportación de paquetes"
parent: epic-data-studio
covers: [E01-REQ-13, E01-REQ-14]
invariants: [INV-3, INV-4, INV-6, INV-9]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [5]
refined: false
hitl: false
risk: medium
---

# Publicación y exportación de paquetes

## Description

El Curador publica un paquete versionado e inmutable, y `ml/` lo exporta para entrenar con un conjunto fijo y rastreable.

## Requirements

- **E01-REQ-13 — Publicación:** WHEN el Curador publica un paquete, `publish_package_version` shall escribir el manifiesto con sha256 por toma y notas de cambio, y congelar la versión.
- **E01-REQ-14 — Exportación:** WHEN se corre el comando de exportación de `ml/` con una versión publicada, el comando shall verificar cada sha256 y escribir JSON por toma y arreglos NumPy con particiones por señante.
- **Elegibles beta:** WHEN se publica una versión `-beta`, la función shall incluir solo tomas `validado_autor` con `provenance` `beta` (INV-3, INV-4).
- **Inmutable:** IF alguien intenta editar una versión publicada, THEN la base shall rechazar el cambio (INV-6).
- **Hash distinto:** IF un sha256 no coincide al exportar, THEN el comando shall detenerse y nombrar la toma.
- **Catálogo:** WHEN se publica una versión, el sistema shall actualizar `catalog.json` en Storage.

## Invariants & Boundaries

- Binding invariants: `INV-3`, `INV-4`, `INV-6`, `INV-9` (la exportación usa la normalización v1 compartida).
- Fuera de alcance: retiro por revocación (Historia 1.9).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-13 | Publicar `0.0.1-beta` con 2 tomas | Manifiesto con 2 hashes | pgTAP + Vitest |
| INV-3 | Toma `demo` validada | No entra al manifiesto | pgTAP |
| INV-6 | Editar la versión publicada | Error | pgTAP |
| E01-REQ-14 | Exportar `0.0.1-beta` | Archivos `.npy` y partición por señante | pytest |
| Hash distinto | Archivo alterado | El comando se detiene y nombra la toma | pytest |

Verify: Se publica `0.0.1-beta` con 2 tomas; editarlo falla; el comando de exportación de `ml/` produce los `.npy` y verifica cada sha256.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-10, "Versionado de paquetes y modelos", "Pipeline de entrenamiento", paso 1
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-06

## Notes

- Source conflict: El PRD (Historia 1.6, FR12) dice "descargar el paquete como NumPy" desde el Studio; aquí se propone que lo haga `ml/` (H-06). Si SD prefiere el botón en el Studio, se agrega una descarga del ZIP de JSON.
- Decisión (2026-12-27): si un recorte está validado, entra el recorte y no la toma de la que salió, para no contar dos veces la misma seña. Si el recorte sigue en borrador o se descartó, entra la original.
- Decisión (2026-12-27): la exportación la hace `ml/` (H-06) y las particiones van por señante y por sesión, porque la beta tiene un solo señante y se evalúa por sesión.
- `catalog.json` todavía no lista el modelo vigente: lo agrega la Historia 2.1. Letras y números se exportan a partir de la 1.12.
