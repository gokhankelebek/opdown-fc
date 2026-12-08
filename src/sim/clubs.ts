// The clubs you can face. Rovers are the original opposition; the cup adds six more, each with
// its own name, kit, way of playing (one of the four systems) and strength. Their squads are built
// from Rovers' template (the same jobs and styles: a Stopper, a Cover man, a Destroyer, a target
// man...) with their own players: names, looks, and attributes shifted by the club's strength
// (−2 to +2 on every attribute, give or take one per player). Built the same way every time.
import { OPPONENTS, OPPONENTS_BENCH, OPPONENTS_XI, OPP_KEEPER, type Attrs, type GkAttrs, type PlayerProfile } from './profile';
import type { SystemId } from './world';

export interface Kit { shirt: number; shorts: number; socks: number; /** text on the shirt colour */ ink: string }
export interface Club {
  id: string;
  name: string;
  /** for the scoreboard */
  short: string;
  kit: Kit;
  system: SystemId;
  /** −2 (weak) … +2 (strong): added to every attribute */
  rating: number;
  keeper: PlayerProfile;
  /** slots 2–11 */
  xi: Record<number, PlayerProfile>;
  bench: PlayerProfile[];
}

const ROVERS_XI: Record<number, PlayerProfile> = { ...OPPONENTS_XI, 4: OPPONENTS[4], 5: OPPONENTS[5], 6: OPPONENTS[6], 9: OPPONENTS[9] };

export const ROVERS: Club = {
  id: 'rovers', name: 'Rovers', short: 'ROVERS',
  kit: { shirt: 0xf08a24, shorts: 0x1d2229, socks: 0xf08a24, ink: '#1d2229' },
  system: 'positional', rating: 0, keeper: OPP_KEEPER, xi: ROVERS_XI, bench: OPPONENTS_BENCH,
};

interface Spec { id: string; name: string; short: string; kit: Kit; system: SystemId; rating: number; first: string[]; last: string[]; skins: number[] }

const LIGHT = [0xf3d2b4, 0xf0caa6, 0xf4d8be, 0xe8b48a];
const MID = [0xe0ae84, 0xd8a47c, 0xc98f62, 0xb27a52];
const DARK = [0x8a5a3a, 0x6b4428, 0x5e3a24, 0x4a2e1c];
const HAIR = [0x1c1410, 0x2b1a10, 0x0e0e10, 0x5a3a1e, 0xd9a441, 0xe0c070, 0x8a5a2b, 0x3a2a20];

const SPECS: Spec[] = [
  {
    id: 'castellan', name: 'Castellan FC', short: 'CASTELLAN', system: 'positional', rating: 2,
    kit: { shirt: 0x1f8a4c, shorts: 0xf4f4f4, socks: 0x1f8a4c, ink: '#ffffff' },
    first: ['Mateo', 'Alessandro', 'Diego', 'Lorenzo', 'Iker', 'Marco', 'Sergio', 'Pablo', 'Davide', 'Hugo', 'Raúl', 'Tommaso', 'Álvaro', 'Gianluca', 'Rubén', 'Nico', 'Fabio', 'Joaquín', 'Emilio', 'Bruno'],
    last: ['Ferraro', 'Ortega', 'Bellini', 'Navarro', 'Conti', 'Moreno', 'Rinaldi', 'Serrano', 'Gallo', 'Iglesias', 'Marchetti', 'Vidal', 'Romano', 'Castillo', 'Greco', 'Herrera', 'Lombardi', 'Molina', 'Barone', 'Cabrera'],
    skins: [...LIGHT, ...MID],
  },
  {
    id: 'northvale', name: 'Northvale Athletic', short: 'NORTHVALE', system: 'press', rating: 1,
    kit: { shirt: 0xd8333a, shorts: 0xf4f4f4, socks: 0xd8333a, ink: '#ffffff' },
    first: ['Jack', 'Harry', 'Callum', 'Ryan', 'Liam', 'Ben', 'Connor', 'Jamie', 'Kieran', 'Tom', 'Josh', 'Danny', 'Lewis', 'Owen', 'Marcus', 'Reece', 'Sam', 'Aaron', 'Nathan', 'Kyle'],
    last: ['Walker', 'Bennett', 'Hughes', 'Fletcher', 'Clarke', 'Barnes', 'Lowe', 'Marsh', 'Sutton', 'Harper', 'Dawson', 'Price', 'Reid', 'Holt', 'Webb', 'Pearce', 'Doyle', 'Rowe', 'Ward', 'Cole'],
    skins: [...LIGHT, ...LIGHT, ...MID, ...DARK],
  },
  {
    id: 'valemont', name: 'Valemont', short: 'VALEMONT', system: 'positional', rating: 0,
    kit: { shirt: 0x13a3a3, shorts: 0x14171c, socks: 0x13a3a3, ink: '#14171c' },
    first: ['Daan', 'Lukas', 'Jonas', 'Sem', 'Felix', 'Niklas', 'Bram', 'Timo', 'Jens', 'Ruben', 'Maximilian', 'Thijs', 'Leon', 'Joris', 'Moritz', 'Stijn', 'Florian', 'Wout', 'Tobias', 'Kees'],
    last: ['de Vries', 'Bauer', 'Jansen', 'Keller', 'Visser', 'Brandt', 'Smit', 'Vogel', 'Bakker', 'Hartmann', 'Mulder', 'Krüger', 'de Jong', 'Lang', 'Peeters', 'Wolf', 'Dekker', 'Schulz', 'Bos', 'Roth'],
    skins: [...LIGHT, ...LIGHT, ...MID, ...DARK],
  },
  {
    id: 'ashford', name: 'Ashford United', short: 'ASHFORD', system: 'midblock', rating: -1,
    kit: { shirt: 0x7a1f3d, shorts: 0xf4f4f4, socks: 0x7a1f3d, ink: '#ffffff' },
    first: ['Sean', 'Conor', 'Patrick', 'Declan', 'Eoin', 'Rory', 'Cian', 'Michael', 'Darragh', 'Niall', 'Brendan', 'Ronan', 'Shane', 'Aidan', 'Kevin', 'Fionn', 'Gavin', 'Colm', 'Liam', 'Ciarán'],
    last: ['Murphy', 'Kelly', 'O\'Brien', 'Byrne', 'Ryan', 'Walsh', 'O\'Connor', 'McCarthy', 'Doherty', 'Kennedy', 'Lynch', 'Quinn', 'Gallagher', 'Brennan', 'Nolan', 'Duffy', 'Farrell', 'Keane', 'Moran', 'Hayes'],
    skins: [...LIGHT, ...LIGHT, ...MID],
  },
  {
    id: 'portsable', name: 'Port Sable', short: 'PORT SABLE', system: 'direct', rating: -1,
    kit: { shirt: 0xf2f2f2, shorts: 0x14171c, socks: 0x14171c, ink: '#14171c' },
    first: ['Moussa', 'Kylian', 'Amadou', 'Théo', 'Ibrahima', 'Lucas', 'Cheikh', 'Antoine', 'Youssouf', 'Mathis', 'Ousmane', 'Clément', 'Sékou', 'Bastien', 'Mamadou', 'Enzo', 'Lamine', 'Quentin', 'Abdou', 'Jules'],
    last: ['Diallo', 'Lefèvre', 'Traoré', 'Moreau', 'Koné', 'Girard', 'Camara', 'Fournier', 'Sissoko', 'Lambert', 'Ndiaye', 'Rousseau', 'Coulibaly', 'Mercier', 'Sy', 'Garnier', 'Diop', 'Faure', 'Cissé', 'Bonnet'],
    skins: [...LIGHT, ...MID, ...DARK, ...DARK],
  },
  {
    id: 'dunmore', name: 'Dunmore', short: 'DUNMORE', system: 'midblock', rating: -2,
    kit: { shirt: 0x26292f, shorts: 0x26292f, socks: 0xf5d33a, ink: '#f5d33a' },
    first: ['Ewan', 'Fraser', 'Angus', 'Hamish', 'Magnus', 'Erik', 'Calum', 'Sven', 'Murray', 'Olav', 'Duncan', 'Rasmus', 'Euan', 'Anders', 'Lachlan', 'Kristian', 'Gregor', 'Henrik', 'Struan', 'Mikkel'],
    last: ['MacLeod', 'Larsen', 'Fraser', 'Nilsson', 'Campbell', 'Halvorsen', 'Stewart', 'Berg', 'Ross', 'Lindgren', 'Morrison', 'Dahl', 'Grant', 'Holm', 'Robertson', 'Strand', 'Paterson', 'Lund', 'Munro', 'Engstrom'],
    skins: [...LIGHT, ...LIGHT, ...MID],
  },
];

/** a small seeded random (the same club comes out the same every time) */
function seeded(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function build(sp: Spec): Club {
  const r = seeded(sp.id);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const used = new Set<string>();
  const name = () => {
    for (let i = 0; i < 50; i++) { const n = `${pick(sp.first)} ${pick(sp.last)}`; if (!used.has(n)) { used.add(n); return n; } }
    return `${pick(sp.first)} ${pick(sp.last)} ${used.size}`;
  };
  const shift = (v: number) => Math.max(1, Math.min(20, Math.round(v + sp.rating + (Math.floor(r() * 3) - 1))));
  const make = (t: PlayerProfile): PlayerProfile => {
    const attrs = {} as Attrs;
    for (const k of Object.keys(t.attrs) as (keyof Attrs)[]) attrs[k] = shift(t.attrs[k]);
    const gk = t.gk ? (Object.fromEntries(Object.entries(t.gk).map(([k, v]) => [k, shift(v)])) as unknown as GkAttrs) : undefined;
    return {
      ...t, name: name(), attrs, ...(gk ? { gk } : {}),
      look: { skin: pick(sp.skins), hair: pick(HAIR) },
      body: { ...t.body, height: Math.round((t.body.height + (r() - 0.5) * 0.06) * 100) / 100 },
      traits: t.traits.map((x) => ({ ...x })),
    };
  };
  const xi: Record<number, PlayerProfile> = {};
  for (const [n, t] of Object.entries(ROVERS_XI)) xi[Number(n)] = make(t);
  return { id: sp.id, name: sp.name, short: sp.short, kit: sp.kit, system: sp.system, rating: sp.rating, keeper: make(OPP_KEEPER), xi, bench: OPPONENTS_BENCH.map(make) };
}

export const CLUBS: Club[] = [ROVERS, ...SPECS.map(build)];
export const clubById = (id: string) => CLUBS.find((c) => c.id === id) ?? ROVERS;
