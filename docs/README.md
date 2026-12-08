# Documentación de Señas

Planeación del proyecto con [BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD). La configuración de BMAD en `_bmad/custom/` apunta aquí (`output_folder = docs`) y la iniciativa activa es `initiative-beta-lsm`.

## Iniciativa activa: beta completa del ecosistema LSM

- [Iniciativa](initiative-beta-lsm/initiative-beta-lsm.md): resultado, OKR, capacidades e invariantes de la beta.
- [Fase 1 Analyst](initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md): requisitos RF-01 a RF-24, riesgos, esquema JSON y flujo de validación.
- [Fase 2 PRD v0.2](initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md): FR1 a FR27, NFR1 a NFR8, épicas e historias.
- [Fase 3 Arquitectura](initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md): AD-01 a AD-10, monorepo, datos y permisos, formatos y pruebas de concepto.
- [Revisión del PO](initiative-beta-lsm/po-review-beta-lsm.md): hallazgos H-01 a H-20 y lo que falta decidir.
- [Frases de la beta](initiative-beta-lsm/frases-beta.md): las 10 preguntas, su vocabulario, alfabeto y números (propuesta).

## Tickets

Los tickets viven junto a los documentos, en `initiative-beta-lsm/tickets/`, en el orden de construcción de `tickets.toml`:

1. [Pruebas de concepto](initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md): PC-01 a PC-06, antes de la Historia 1.1.
2. [Épica 1: LSM Data Studio](initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md): Historias 1.1 a 1.11.
3. [Épica 2: Simulador](initiative-beta-lsm/tickets/epic-simulador/epic-simulador.md): Historias 2.1 a 2.6.
4. [Épica 3: Vocabulario](initiative-beta-lsm/tickets/epic-vocabulario/epic-vocabulario.md): Historias 3.1 a 3.3.

Para ver qué sigue:

```bash
uv run .claude/skills/bmod-method/scripts/tickets.py --project-root . next docs/initiative-beta-lsm
```

O pídeselo a Sofia (`bmad-agent-po`) en Claude Code.
