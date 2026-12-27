export type Delegate = "GPU" | "CPU";

/** Construye con GPU; si falla, cae a CPU. */
export async function withGpu<T>(build: (delegate: Delegate) => Promise<T>): Promise<T> {
  try {
    return await build("GPU");
  } catch (err) {
    console.warn("MediaPipe no pudo usar la GPU; se usa la CPU", err);
    return build("CPU");
  }
}
