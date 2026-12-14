// SPDX-License-Identifier: MIT
/** The Pocket CAD journey icons for Assess, Compare and Explore. */
import assess from '../../../design/pocket-cad/journey-icons/svg/study-assess.svg';
import compare from '../../../design/pocket-cad/journey-icons/svg/study-compare.svg';
import explore from '../../../design/pocket-cad/journey-icons/svg/study-explore.svg';
import type { StudyIntent } from './recipes';

export const intentIcons: Record<StudyIntent, string> = { assess, compare, explore };
