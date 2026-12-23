'use strict';
// Share build: no first-run roadmap library is seeded. A new install starts with
// only the app's own welcome content. The seed() signature is kept so the startup
// code that calls it stays identical to the personal build.
module.exports = {
  seed() { return { created: false, skipped: true }; },
};
