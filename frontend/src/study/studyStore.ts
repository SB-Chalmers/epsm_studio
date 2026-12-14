// SPDX-License-Identifier: MIT
import { serverMode, studioDrafts } from '../data/client';
import { createHttpStudyStore } from '../data/httpClient';
import { createStudyStore } from './store';

/** The app's study store: on the server in server builds, otherwise in this browser. */
export const studyStore = serverMode ? createHttpStudyStore() : createStudyStore(studioDrafts);
