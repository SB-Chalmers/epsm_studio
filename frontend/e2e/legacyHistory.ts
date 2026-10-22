// SPDX-License-Identifier: MIT
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const records = JSON.parse(readFileSync(new URL('../src/test/fixtures/legacy-history.json', import.meta.url), 'utf8'));

/** Explicit historical input for migration/recovery tests, never a fresh-app seed. */
export async function installHistoricalRecords(page: Page, projectId = 'demo-alex-landala'): Promise<void> {
  await page.evaluate(async ({ projectId, records }) => {
    await new Promise<void>((resolve, reject) => {
      const opening = indexedDB.open('epsm-studio-demo-v1', 1);
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result;
        const tx = db.transaction('workspace', 'readwrite');
        tx.onerror = () => { db.close(); reject(tx.error); };
        tx.oncomplete = () => { db.close(); resolve(); };
        const store = tx.objectStore('workspace');
        const reading = store.get('state');
        reading.onsuccess = () => {
          const state = reading.result;
          const project = state.projects.find((item: { id: string }) => item.id === projectId);
          if (!project) { tx.abort(); reject(new Error('Historical fixture needs an existing test project.')); return; }
          Object.assign(project, structuredClone(records));
          store.put(state, 'state');
        };
      };
    });
  }, { projectId, records });
}
