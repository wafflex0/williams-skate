/** Every number that changes how skating feels. Units: metres, seconds, radians. */
export const tuning = {
  gravity: 9.81,

  // Rolling
  pushAccel: 5.2,
  pushTopSpeed: 7.5,
  pushCycle: 0.95,
  brake: 5.5,
  airDrag: 0.007,
  sideGrip: 14,

  // Steering
  leanRate: 6,
  maxYawRate: 2.4,
  cornerGrip: 8.5,
  pivotRate: 1.5,

  // Pop
  popMin: 2.7,
  popMax: 4.1,
  popChargeTime: 0.45,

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
  bailTime: 2.1,
};
export type Tuning = typeof tuning;

/** Rolling resistance by surface (fraction of gravity). */
export const surfaceDrag = {
  asphalt: 0.012,
  concrete: 0.009,
  brick: 0.024,
  wood: 0.01,
  grass: 0.2,
  stairs: 0.05,
} as const;
export type Surface = keyof typeof surfaceDrag;
