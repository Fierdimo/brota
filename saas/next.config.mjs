/** @type {import('next').NextConfig} */
const nextConfig = {
  // Paquetes server-only pesados que NO se deben bundlear en el build de Next: el motor de
  // render (HyperFrames) arrastra puppeteer y esbuild, y bundlearlos rompe el build
  // (webpack intenta parsear los .d.ts de esbuild). Solo corren en el worker / en runtime de
  // servidor, así que se los require desde node_modules en vez de meterlos al bundle.
  serverExternalPackages: [
    "@hyperframes/producer",
    "@hyperframes/engine",
    "@hyperframes/core",
    "puppeteer",
    "puppeteer-core",
    "playwright",
    "esbuild",
  ],
};

export default nextConfig;
