// SPDX-License-Identifier: MIT
import { studioDrafts } from '../data/client';
import { createStudyStore } from './store';

/** The app's study store, kept with the signed-in account's private drafts. */
export const studyStore = createStudyStore(studioDrafts);
