/** Every number that changes how skating feels. Units: metres, seconds, radians. */
export const tuning = {
  gravity: 9.81,

  // Rolling
  pushKick: 1.75,        // speed gained by a push from standstill
  pushTopSpeed: 6.9,     // where a push stops adding anything
  pushCycle: 1.0,
  pushSweep: 0.62,       // how far the foot stays on the ground
  cruiseHigh: 5.75,      // held push: glide above this ...
  cruiseLow: 5.1,        // ... and push again below this
  brake: 4.6,            // shoe on the ground, or board thrown sideways: 12 mph to nothing in a second ...
  brakeSpeed: 0.32,      // ... and harder the faster he goes: 28 mph in two
  coast: 0.92,           // slowing down when he does nothing at all, fades in from ...
  coastAfter: 0.4,       // ... this long to twice as long, and later after landing
  coastLanding: 1.2,
  airDrag: 0.0045,
  carveDrag: 0.035,
  sideGrip: 14,

  // Boost (hold Shift on the ground)
  boostAccel: 6.5,
  boostTopSpeed: 12.5,   // about 28 mph; hills can still go beyond it
  boostTime: 3,          // seconds from full to empty
  boostRest: 0.7,        // wait after use before it starts to refill
  boostRefill: 5,        // seconds from empty to full; run dry and it must cool down all the way

  // Steering
  leanRate: 16,
  maxYawRate: 2.2,
  cornerGrip: 6.2,       // sideways pull in a full carve, m/s2: about 32 degrees of lean
  tightRadius: 1.35,
  kickTurnAngle: 0.85,
  kickTurnTime: 0.5,
  kickTurnSpeed: 1.1,

  // Pop
  popMin: 2.65,
  popMax: 3.45,
  popChargeTime: 0.4,
  snapTime: 0.07,        // legs extend, tail goes down, then the board leaves the ground

  // Air
  spinRate: 6.2,
  spinAccel: 26,
  landingAssist: 3.2,
  flipTime: 0.44,
  shoveTime: 0.4,

  // Landing (angles in degrees)
  cleanAngle: 28,
  bailAngle: 52,
  bailMinSpeed: 1.4,
  maxImpact: 8.8,
  wallBailSpeed: 3.2,

  // Easy landings: what the game does for you when they are on
  easySquare: 11,        // turns the board straight just before it lands, rad/s
  easyFlip: 4,           // a late flip may run this many times faster to finish in time
  easyCrash: 6.5,        // only a crash into a wall or car faster than this puts him down

  // Grind and manual balance
  grindSnapSide: 0.6,
  grindSnapUp: 0.5,
  grindSnapDown: 0.18,
  grindMinSpeed: 1.2,
  grindFriction: 0.9,
  balanceFall: 3.6,
  balanceDamp: 1.1,
  balanceControl: 7,
  balanceNoise: 1.5,

  // Bail
  bailTime: 2.6,
  riseTime: 1.1,         // the last part of it: getting up
  runOutSpeed: 3.4,      // slower than this he runs it out instead of falling
  runOutTime: 1.25,
};
export type Tuning = typeof tuning;

/** Rolling resistance by surface (fraction of gravity). */
export const surfaceDrag = {
  asphalt: 0.011,
  concrete: 0.008,
  brick: 0.018,
  wood: 0.01,
  grass: 0.2,
  stairs: 0.05,
} as const;
export type Surface = keyof typeof surfaceDrag;
