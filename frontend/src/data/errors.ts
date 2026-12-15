// SPDX-License-Identifier: MIT
export class StudioError extends Error {
  constructor(public code: 'AUTH_REQUIRED' | 'NOT_FOUND' | 'REVISION_CONFLICT' | 'INVALID_INPUT' | 'UNAVAILABLE', message: string) { super(message); this.name = 'StudioError'; }
}
