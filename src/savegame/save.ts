// Persistente Spielstände in IndexedDB (Fallback: localStorage, dann Arbeitsspeicher).
import { defaultInputSettings, InputSettings } from '../engine/input/input';
import type { ProfileName } from '../engine/rendering/renderer';

export type Difficulty = 'gemuetlich' | 'abenteuer' | 'meister';
export interface MissionResult { stars: number; score: number; noticed: number; date: string }
export interface Photo { day: string; title: string; img: string }
export interface SaveData {
  version: number;
  started: boolean;
  day: number;               // Index in CAMPAIGN (0 = 28. November)
  difficulty: Difficulty;
  names: { mama: string; papa: string; tochter: string; sohn: string; nisse: string };
  results: Record<string, MissionResult>;
  stars: number;              // Währung für Verbesserungen
  materials: Record<string, number>;
  crafted: Record<string, number>;
  upgrades: string[];
  planeDesign: string;
  decorations: string[];
  achievements: string[];
  memory: Record<string, number>; // Wachsamkeit der Familienmitglieder (Erinnerung an vergangene Nächte)
  wishes: string[];           // gefundene Wunschzettel
  memoriesFound: string[];
  finished: boolean;
  stats: { discovered: number; nights: number; flights: number; crashes: number; wrapped: number; toys: number };
}
export interface Settings {
  profile: ProfileName | 'auto'; dynamicRes: boolean; showFps: boolean; fov: number; subtitles: boolean;
  volumes: { master: number; music: number; sfx: number };
  input: InputSettings; firstPerson: boolean; simpleFlight: boolean | null; uiScale: number; brightness: number;
}

export function newSave(): SaveData {
  return {
    version: 1, started: false, day: 0, difficulty: 'abenteuer',
    names: { mama: 'Mama', papa: 'Papa', tochter: 'Lina', sohn: 'Paul', nisse: 'Nisse' },
    results: {}, stars: 0, materials: { papier: 4, stoff: 2, garn: 2, holz: 2, glitzer: 1 }, crafted: {}, upgrades: [], planeDesign: 'weiss',
    decorations: [], achievements: [], memory: { mama: 0, papa: 0, tochter: 0, sohn: 0 }, wishes: [], memoriesFound: [], finished: false,
    stats: { discovered: 0, nights: 0, flights: 0, crashes: 0, wrapped: 0, toys: 0 },
  };
}
export function defaultSettings(): Settings {
  return { profile: 'auto', dynamicRes: true, showFps: false, fov: 70, subtitles: true, volumes: { master: 0.8, music: 0.55, sfx: 0.9 }, input: defaultInputSettings(), firstPerson: false, simpleFlight: null, uiScale: 1, brightness: 1 };
}

const DB = 'nisse-weihnachtsmission', STORE = 'kv';
const mem = new Map<string, any>();
function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      setTimeout(() => res(null), 1500);
    } catch { res(null); }
  });
}
let dbp: Promise<IDBDatabase | null> | null = null;
async function db() { return (dbp ??= idb()); }

export async function put(key: string, val: any) {
  mem.set(key, val);
  const d = await db();
  if (d) {
    await new Promise<void>((res) => { try { const tx = d.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(JSON.parse(JSON.stringify(val)), key); tx.oncomplete = () => res(); tx.onerror = () => res(); } catch { res(); } });
    return;
  }
  try { localStorage.setItem(DB + ':' + key, JSON.stringify(val)); } catch { /* Speicher voll oder gesperrt */ }
}
export async function get<T>(key: string): Promise<T | undefined> {
  const d = await db();
  if (d) {
    const v = await new Promise<T | undefined>((res) => { try { const tx = d.transaction(STORE, 'readonly'); const r = tx.objectStore(STORE).get(key); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); } catch { res(undefined); } });
    if (v !== undefined) return v;
  }
  try { const s = localStorage.getItem(DB + ':' + key); if (s) return JSON.parse(s); } catch { /* */ }
  return mem.get(key);
}

export async function loadSave(): Promise<SaveData | undefined> {
  const s = await get<SaveData>('slot1');
  if (!s) return undefined;
  return { ...newSave(), ...s, names: { ...newSave().names, ...s.names }, stats: { ...newSave().stats, ...s.stats } };
}
export const writeSave = (s: SaveData) => put('slot1', s);
export async function loadSettings(): Promise<Settings> {
  const s = await get<Settings>('settings');
  const d = defaultSettings();
  if (!s) return d;
  return { ...d, ...s, volumes: { ...d.volumes, ...s.volumes }, input: { ...d.input, ...s.input, padBinds: { ...d.input.padBinds, ...s.input?.padBinds }, keyBinds: { ...d.input.keyBinds, ...s.input?.keyBinds }, mappings: { ...s.input?.mappings } } };
}
export const writeSettings = (s: Settings) => put('settings', s);
export async function loadPhotos(): Promise<Photo[]> { return (await get<Photo[]>('album')) ?? []; }
export async function addPhoto(p: Photo) {
  const all = await loadPhotos();
  const i = all.findIndex((x) => x.day === p.day);
  if (i >= 0) all[i] = p; else all.push(p);
  await put('album', all);
}
