import { describe, expect, it } from 'vitest';
import { createThrottle } from './throttle';

function setup() {
  const writes: number[] = [];
  let clock = 0;
  const th = createThrottle(() => writes.push(clock), 2000);
  const at = (t: number) => { clock = t; return t; };
  return { writes, th, at };
}

describe('save throttle', () => {
  it('writes the first request at once', () => {
    const { writes, th, at } = setup();
    th.request(at(1000));
    expect(writes).toEqual([1000]);
  });

  it('writes at most once per gap, and the owed write lands when the gap is over', () => {
    const { writes, th, at } = setup();
    th.request(at(0));
    th.request(at(500));
    th.request(at(1500));
    th.poll(at(1900));
    expect(writes).toEqual([0]);
    th.poll(at(2000));
    expect(writes).toEqual([0, 2000]);
    th.poll(at(5000));             // nothing owed any more
    expect(writes).toEqual([0, 2000]);
  });

  it('flush writes at once, even inside the gap', () => {
    const { writes, th, at } = setup();
    th.request(at(0));
    th.request(at(300));
    th.flush(at(400));
    expect(writes).toEqual([0, 400]);
    th.poll(at(3000));             // the flush paid what was owed
    expect(writes).toEqual([0, 400]);
  });
});
