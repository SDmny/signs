# Señas · Ecosistema de capacitación en LSM

Plataforma para capacitar a personal de salud, emergencias y DIF en **Lengua de Señas Mexicana (LSM) nivel intermedio**, evaluando frases completas y rasgos no manuales (expresión facial y postura) con visión por computadora que corre en el dispositivo.

> **Estado:** beta en desarrollo. El producto está completo en funciones; los datos de señas son de prueba (región `MX-BETA`) y aún no están validados por intérpretes ni por la comunidad sorda.

## Módulos

| Ruta      | Módulo                    | Qué hace                                                                                                                |
| --------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/studio` | **LSM Data Studio**       | Captura web de landmarks (MediaPipe Holistic), etiquetado, doble revisión y versionado Borrador → Validado → Publicado. |
| `/sim`    | **Simulador de diálogos** | Situaciones de atención (urgencias, primer contacto) con retroalimentación sobre manos, rostro y postura.               |
| `/vocab`  | **Vocabulario**           | Tarjetas con repetición espaciada para reforzar señas.                                                                  |

Paquete inicial: _Urgencias y Primer Contacto_ (frases críticas).

## Stack

- **Web:** Next.js + TypeScript + Tailwind (PWA)
- **Visión:** MediaPipe tasks-vision (Holistic)
- **Inferencia:** ONNX Runtime Web, en el navegador; los videos no salen del dispositivo
- **Backend:** Supabase (Postgres, Auth con roles, RLS, Storage); FastAPI para entrenamiento más adelante
- **ML:** PyTorch → exportación a ONNX

## Privacidad

Solo se guardan coordenadas de landmarks (`.lsm.json.gz`), nunca video. Cada toma requiere consentimiento registrado.

## Empezar

La app de la beta vive en [`apps/web`](apps/web/README.md). Hoy funciona con datos de ejemplo, sin Supabase ni modelo:

```bash
git clone https://github.com/SDmny/signs.git
cd signs/apps/web
npm install
npm run dev        # abre http://localhost:3000
```

## Metodología

Se desarrolla con **[BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD)**: Analyst → PM (PRD) → Architect → PO → historias → Dev.
Documentos de planeación y tickets en [`docs/`](docs/README.md).

## Roadmap

- [x] Fase 1: Análisis
- [x] Fase 2: PRD
- [x] Fase 3: Arquitectura
- [x] Revisión del PO e historias
- [x] Pruebas de concepto PC-01 a PC-06 (PC-02 descartada)
- [ ] Épica 1: Data Studio
- [ ] Épica 2: Simulador
- [ ] Épica 3: Vocabulario
- [ ] Piloto con DIF e intérpretes

## Licencia

Por definir.
