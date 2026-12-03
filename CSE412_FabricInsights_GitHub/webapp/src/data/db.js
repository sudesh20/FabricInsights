import { PGlite } from '@electric-sql/pglite';

let databasePromise;

export function getDatabase(onStatus = () => {}) {
  if (!databasePromise) {
    databasePromise = (async () => {
      const response = await fetch('/data/pglite.data');
      if (!response.ok) throw new Error('Could not load PostgreSQL support files.');
      const fsBundle = new Blob([await response.arrayBuffer()]);
      const wasmResponse = await fetch('/data/pglite.wasm');
      if (!wasmResponse.ok) throw new Error('Could not load the PostgreSQL engine.');
      const wasmModule = await WebAssembly.compile(await wasmResponse.arrayBuffer());
      const db = new PGlite('idb://cse412-manufacturing-phase3-v2', { fsBundle, wasmModule });
      await db.waitReady;
      try {
        await db.query('SELECT 1 FROM production_line LIMIT 1');
        onStatus('ready');
      } catch {
        onStatus('seeding');
        const [schema, data] = await Promise.all([
          fetch('/data/01_schema.sql').then((r) => {
            if (!r.ok) throw new Error('Could not load the Phase 2 schema SQL.');
            return r.text();
          }),
          fetch('/data/02_data.sql').then((r) => {
            if (!r.ok) throw new Error('Could not load the Phase 2 sample data SQL.');
            return r.text();
          }),
        ]);
        await db.exec(schema);
        await db.exec(data);
        onStatus('ready');
      }
      return db;
    })().catch((error) => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}
