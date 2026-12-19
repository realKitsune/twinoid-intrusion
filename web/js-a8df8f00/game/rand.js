// mt.Rand — xorshift32 seedé (même implémentation que le portage Snake).
// Module sans dépendance : partagé entre le client et intrusion-server.
export class Rand {
  constructor(seed = 0) { this.initSeed(seed); }
  initSeed(s) { this.s = (s >>> 0) || 1; }
  _next() {
    let x = this.s;
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    this.s = x;
    return x;
  }
  rand() { return this._next() / 4294967296; }
  random(n) { return n <= 0 ? 0 : this._next() % n; }
}
