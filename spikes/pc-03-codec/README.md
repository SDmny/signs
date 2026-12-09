# PC-03 · Codec del archivo de toma

Prueba de concepto **desechable**: comprueba que una toma de 5 s en formato `.lsm.json.gz` (AD-05) pesa menos de 1 MB y pierde menos de 0.0001 por coordenada. El resultado está en [`pc-03-resultado.md`](../../docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-03-resultado.md).

No necesita instalar nada: Node 22.18 o superior ejecuta TypeScript directamente y Python solo usa la biblioteca estándar.

```bash
node spikes/pc-03-codec/measure.mjs            # tamaño, error y tiempos
node spikes/pc-03-codec/measure.mjs --golden   # además reescribe la toma dorada
node spikes/pc-03-codec/compare.mjs            # compara AD-05 con variantes
python -I spikes/pc-03-codec/decode.py         # paridad TypeScript-Python
node --test 'spikes/**/*.test.ts'              # pruebas de TypeScript
python -m pytest spikes                        # pruebas de Python
```

| Archivo | Qué hace |
|---|---|
| `codec.ts` | Codifica y decodifica la toma con las reglas de la arquitectura |
| `synthetic.ts` | Genera una toma sintética reproducible (sin cámara) |
| `metrics.ts` | Mide error, tamaño y tiempos; arma la salida esperada |
| `measure.mjs` | Imprime la tabla de mediciones |
| `compare.mjs` | Compara el formato con delta en el tiempo y sin base64 |
| `decode.py` | Lector en Python que verifica la toma dorada |
| `golden/` | Primera toma dorada y su salida esperada |
