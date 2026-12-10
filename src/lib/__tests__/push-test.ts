import { deviceTimeZone, routeFromPush, stateFromPermissions } from '../push';

jest.mock('../supabase', () => ({ supabase: null }));

describe('stateFromPermissions', () => {
  it('is on when the phone allows notifications', () => {
    expect(stateFromPermissions({ granted: true, canAskAgain: true })).toBe('on');
  });

  it('counts quiet (provisional) delivery on iPhone as on', () => {
    expect(stateFromPermissions({ granted: false, canAskAgain: true, ios: { status: 3 } })).toBe('on');
  });

  it('is ask while the person has not decided', () => {
    expect(stateFromPermissions({ granted: false, canAskAgain: true })).toBe('ask');
    expect(stateFromPermissions({ granted: false, canAskAgain: true, ios: { status: 0 } })).toBe('ask');
  });

  it('is blocked once the phone will not ask again', () => {
    expect(stateFromPermissions({ granted: false, canAskAgain: false })).toBe('blocked');
    expect(stateFromPermissions({ granted: false, canAskAgain: false, ios: { status: 1 } })).toBe('blocked');
  });
});

describe('routeFromPush', () => {
  const group = '/group/9d455cbc-1f6f-4f35-9436-8f2488aff2dd';

  it('opens the group a push points at', () => {
    expect(routeFromPush({ url: group })).toBe(group);
  });

  it('opens the comments of the idea a comment push is about', () => {
    const idea = '0b9f6a1e-52a4-4f0e-9c0b-6c7f0f1f2a33';
    expect(routeFromPush({ url: group, idea })).toBe(`${group}/comments?idea=${idea}`);
  });

  it('opens the calendar for marking free days when a push is about finding a day', () => {
    const idea = '0b9f6a1e-52a4-4f0e-9c0b-6c7f0f1f2a33';
    expect(routeFromPush({ url: group, idea, page: 'when' })).toBe(`${group}/when?idea=${idea}`);
  });

  it('opens the daily board for a push about one, with today\'s entry ready when it is about today', () => {
    const idea = '0b9f6a1e-52a4-4f0e-9c0b-6c7f0f1f2a33';
    expect(routeFromPush({ url: group, idea, page: 'board' })).toBe(`${group}/board?idea=${idea}`);
    expect(routeFromPush({ url: group, idea, page: 'today' })).toBe(`${group}/board?idea=${idea}&add=1`);
    expect(routeFromPush({ url: group, page: 'today' })).toBe(group);
  });

  it('opens the comments of the idea for any other page a push names, and the group when it names no idea', () => {
    const idea = '0b9f6a1e-52a4-4f0e-9c0b-6c7f0f1f2a33';
    for (const page of ['settings', '../../account', 'when?next=https://example.com', 42, null]) expect(routeFromPush({ url: group, idea, page })).toBe(`${group}/comments?idea=${idea}`);
    expect(routeFromPush({ url: group, page: 'when' })).toBe(group);
  });

  it('opens the poll a push is about', () => {
    const poll = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
    expect(routeFromPush({ url: group, page: `poll:${poll}` })).toBe(`${group}/poll?poll=${poll}`);
    // Whatever follows "poll:" has to be an id and nothing more, or the push opens the group.
    for (const page of ['poll:', 'poll:42', `poll:${poll}&menu=1`, `poll:${poll}/../../account`, `polls:${poll}`]) expect(routeFromPush({ url: group, page })).toBe(group);
    expect(routeFromPush({ url: '/account', page: `poll:${poll}` })).toBeNull();
  });

  it('falls back to the group when the idea is missing or not an id', () => {
    expect(routeFromPush({ url: group, idea: null })).toBe(group);
    expect(routeFromPush({ url: group, idea: 42 })).toBe(group);
    expect(routeFromPush({ url: group, idea: 'x&next=https://example.com' })).toBe(group);
    expect(routeFromPush({ url: group, idea: '../../account' })).toBe(group);
  });

  it('opens nothing for an idea without a group', () => {
    expect(routeFromPush({ idea: '0b9f6a1e-52a4-4f0e-9c0b-6c7f0f1f2a33' })).toBeNull();
  });

  it('ignores a push with no link or a malformed one', () => {
    expect(routeFromPush(undefined)).toBeNull();
    expect(routeFromPush(null)).toBeNull();
    expect(routeFromPush({})).toBeNull();
    expect(routeFromPush({ url: 42 })).toBeNull();
    expect(routeFromPush({ url: '/group/not-an-id' })).toBeNull();
  });

  it('opens the admin page for the push about a new report, and nothing near it', () => {
    expect(routeFromPush({ url: '/admin' })).toBe('/admin');
    expect(routeFromPush({ url: '/admin', idea: '0b9f6a1e-52a4-4f0e-9c0b-6c7f0f1f2a33' })).toBe('/admin');
    for (const near of ['/admin/', '/admin?person=x', '/Admin', 'admin', '/admin/../account']) expect(routeFromPush({ url: near })).toBeNull();
  });

  it('refuses to open anything other than a group, such as an outside website', () => {
    expect(routeFromPush({ url: 'https://example.com/phish' })).toBeNull();
    expect(routeFromPush({ url: '/account' })).toBeNull();
    expect(routeFromPush({ url: `${group}/../../account` })).toBeNull();
    expect(routeFromPush({ url: `https://evil.example${group}` })).toBeNull();
  });
});

describe('deviceTimeZone', () => {
  it('gives a time zone name the database can use', () => {
    expect(deviceTimeZone()).toMatch(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/);
  });
});
