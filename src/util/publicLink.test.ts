import { expect, it } from 'vitest';
import { publicLink } from './publicLink.ts';

it('preserves public CI links including a selected job', () => {
  expect(publicLink('https://ci.example/jobs/4#test')).toBe('https://ci.example/jobs/4#test');
});
it.each([null, '', 'not a URL', '/relative', 'file:///status', 'https://name@ci.example/'])(
  'omits non-public CI links (%s)',
  (value) => {
    expect(publicLink(value)).toBeNull();
  },
);
