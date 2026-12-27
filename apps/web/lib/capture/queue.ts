/**
 * Cola de extracción: una toma de 5 s tarda ~30 s en la laptop de la demo, así que se puede
 * grabar la siguiente mientras tanto. Solo conoce el orden y el avance; el trabajo lo hace `run`.
 */
export type JobStatus = "espera" | "extrayendo" | "lista" | "error";

export interface Job<Input> {
  id: string;
  /** Se suelta al terminar: lleva el video, que no debe quedarse en memoria (INV-2). */
  input: Input | null;
  label: string;
  status: JobStatus;
  /** De 0 a 1. */
  progress: number;
  error?: string;
}

export interface QueueRunner<Input> {
  (input: Input, gate: () => Promise<void>, onProgress: (fraction: number) => void): Promise<void>;
}

export class ExtractionQueue<Input> {
  private jobs: readonly Job<Input>[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly run: QueueRunner<Input>;
  private held = false;
  private waiting: (() => void)[] = [];
  private running = false;

  constructor(run: QueueRunner<Input>) {
    this.run = run;
  }

  getJobs = (): readonly Job<Input>[] => this.jobs;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get busy(): boolean {
    return this.running;
  }

  /** Pausa la extracción entre dos cuadros: mientras se graba, el equipo es para la cámara. */
  hold(held: boolean): void {
    this.held = held;
    if (held) return;
    for (const go of this.waiting) go();
    this.waiting = [];
  }

  add(id: string, label: string, input: Input): void {
    this.set([...this.jobs, { id, label, input, status: "espera", progress: 0 }]);
    void this.drain();
  }

  remove(id: string): void {
    this.set(this.jobs.filter((j) => j.id !== id || j.status === "extrayendo"));
  }

  private readonly gate = async (): Promise<void> => {
    while (this.held) await new Promise<void>((resolve) => this.waiting.push(resolve));
  };

  private set(jobs: readonly Job<Input>[]): void {
    this.jobs = jobs;
    for (const l of this.listeners) l();
  }

  private patch(id: string, change: Partial<Job<Input>>): void {
    this.set(this.jobs.map((j) => (j.id === id ? { ...j, ...change } : j)));
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    for (let job = this.next(); job; job = this.next()) {
      const { id, input } = job;
      this.patch(id, { status: "extrayendo" });
      try {
        await this.gate();
        await this.run(input as Input, this.gate, (progress) => this.patch(id, { progress }));
        this.patch(id, { status: "lista", progress: 1, input: null });
      } catch (err) {
        this.patch(id, { status: "error", input: null, error: err instanceof Error ? err.message : String(err) });
      }
    }
    this.running = false;
  }

  private next(): Job<Input> | undefined {
    return this.jobs.find((j) => j.status === "espera");
  }
}
