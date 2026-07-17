// Config de pm2 para correr el server web y el worker de la cola de turnos como dos
// procesos separados y supervisados. No había ningún gestor de procesos en el repo
// (ni pm2, ni systemd, ni Docker) — este es el default sugerido. Si en producción ya
// se supervisa `next start` con otra cosa, replicar el mismo mecanismo para
// `worker.ts` en vez de usar este archivo.
//
// Uso: pm2 start ecosystem.config.cjs

module.exports = {
  apps: [
    {
      name: "brota-web",
      script: "npm",
      args: "run start",
      autorestart: true,
    },
    {
      name: "brota-worker",
      script: "npm",
      args: "run worker",
      autorestart: true,
    },
  ],
};
