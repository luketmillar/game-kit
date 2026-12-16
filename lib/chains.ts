// Every adjacent pair forms a familiar compound word or phrase.
export const CHAINS = [
  [
    "SUN",
    "FLOWER",
    "POT",
    "LUCK",
    "CHARM",
    "SCHOOL",
    "BUS",
    "STOP",
    "WATCH",
    "DOG",
  ],
  [
    "RAIN",
    "BOW",
    "TIE",
    "BREAK",
    "FAST",
    "FOOD",
    "COURT",
    "HOUSE",
    "BOAT",
    "RACE",
  ],
  [
    "SNOW",
    "BALL",
    "PARK",
    "BENCH",
    "PRESS",
    "BOX",
    "OFFICE",
    "SPACE",
    "SHIP",
    "WRECK",
  ],
  [
    "FIRE",
    "FLY",
    "PAPER",
    "BACK",
    "PACK",
    "HORSE",
    "SHOE",
    "BOX",
    "CAR",
    "POOL",
  ],
  [
    "BOOK",
    "CLUB",
    "HOUSE",
    "BOAT",
    "RACE",
    "CAR",
    "POOL",
    "SIDE",
    "WALK",
    "WAY",
  ],
  [
    "SEA",
    "SHELL",
    "FISH",
    "BOWL",
    "CUT",
    "BACK",
    "YARD",
    "SALE",
    "PRICE",
    "TAG",
  ],
  [
    "MOON",
    "LIGHT",
    "HOUSE",
    "WORK",
    "SHOP",
    "LIFT",
    "OFF",
    "SIDE",
    "KICK",
    "START",
  ],
  [
    "STAR",
    "FISH",
    "TANK",
    "TOP",
    "HAT",
    "TRICK",
    "SHOT",
    "GLASS",
    "HOUSE",
    "PARTY",
  ],
  [
    "BUTTER",
    "FLY",
    "PAPER",
    "BACK",
    "BONE",
    "HEAD",
    "LIGHT",
    "HOUSE",
    "BOAT",
    "RACE",
  ],
  [
    "COFFEE",
    "TABLE",
    "TOP",
    "SOIL",
    "BANK",
    "NOTE",
    "BOOK",
    "CASE",
    "LOAD",
    "BEARING",
  ],
  [
    "WATER",
    "FALL",
    "OUT",
    "SIDE",
    "LINE",
    "DANCE",
    "FLOOR",
    "BOARD",
    "GAME",
    "NIGHT",
  ],
  [
    "TOOTH",
    "BRUSH",
    "FIRE",
    "WORK",
    "DAY",
    "DREAM",
    "LAND",
    "MARK",
    "DOWN",
    "TOWN",
  ],
];

export function generateChain(exclude?: string[]): string[] {
  const choices = CHAINS.filter((chain) => chain.join() !== exclude?.join());
  return [...choices[Math.floor(Math.random() * choices.length)]];
}

export function cleanWord(value: string): string {
  return value.trim().toUpperCase();
}
export function validateChain(input: unknown): string[] {
  if (!Array.isArray(input) || input.length !== 10)
    throw new Error("Your chain needs exactly 10 words.");
  const chain = input.map((word) =>
    typeof word === "string" ? cleanWord(word) : "",
  );
  if (chain.some((word) => !/^[A-Z]{2,14}$/.test(word)))
    throw new Error(
      "Use words with 2–14 letters, without spaces or punctuation.",
    );
  if (new Set(chain).size !== 10)
    throw new Error("Use each word just once in your chain.");
  return chain;
}
