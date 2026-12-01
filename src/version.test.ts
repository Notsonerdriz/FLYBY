import { describe, expect, it } from 'vitest';
import { PROJECT_NAME, PROJECT_TAGLINE, PROJECT_VERSION } from './version';

describe('project identity', () => {
  it('has the correct name', () => {
    expect(PROJECT_NAME).toBe('FLYBY');
  });

  it('has the correct tagline', () => {
    expect(PROJECT_TAGLINE).toBe('Take Flight. Explore Beyond.');
  });

  it('has a semantic version string', () => {
    expect(PROJECT_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});