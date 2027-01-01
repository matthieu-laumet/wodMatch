class Scheduler {
  jobs = new Map();
  running = false;

  add(name, intervalMs, task) {
    if (this.jobs.has(name)) throw new Error(`Job déjà déclaré : ${name}`);
    this.jobs.set(name, { intervalMs, task, timer: null });
    return this;
  }

  start() {
    if (this.running) return;
    this.running = true;
    // Premier passage immédiat : rattrape le retard après un redémarrage
    for (const [name, job] of this.jobs) this.run(name, job);
  }

  stop() {
    this.running = false;
    for (const job of this.jobs.values()) clearTimeout(job.timer);
  }

  // setTimeout en chaîne : un job ne se chevauche jamais avec lui-même
  async run(name, job) {
    const start = Date.now();
    const heure = new Date(start).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
    try {
      await job.task();
      console.log(`[scheduler:${name}] passé en ${Date.now() - start} ms à ${heure}`);
    } catch (error) {
      console.log(`[scheduler:${name}] échec`, error.message);
    }
    if (this.running) job.timer = setTimeout(() => this.run(name, job), job.intervalMs);
  }
}

module.exports = { Scheduler };