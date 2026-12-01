import { describe, expect, it, vi } from 'vitest';
import { createEventBus } from '../src/engine/events';

describe('game event bus', () => {
  it('delivers typed payloads to subscribers', () => {
    const bus = createEventBus();
    const seen: string[] = [];
    bus.on('milestone:unlocked', ({ id, total }) => seen.push(`${id}:${total}`));
    bus.emit('milestone:unlocked', { id: 'coat-check', total: 1 });
    expect(seen).toEqual(['coat-check:1']);
  });

  it('does nothing when no one is listening', () => {
    const bus = createEventBus();
    expect(() => bus.emit('night:last-call', { nightMinutes: 240 })).not.toThrow();
  });

  it('unsubscribes via the returned function and via off()', () => {
    const bus = createEventBus();
    const a = vi.fn();
    const b = vi.fn();
    const offA = bus.on('dance:started', a);
    bus.on('dance:started', b);
    expect(bus.listenerCount('dance:started')).toBe(2);
    offA();
    bus.off('dance:started', b);
    bus.emit('dance:started', { partner: null });
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
    expect(bus.listenerCount('dance:started')).toBe(0);
  });

  it('isolates a throwing listener so others still run', () => {
    const onError = vi.fn();
    const bus = createEventBus(onError);
    const after = vi.fn();
    bus.on('zone:entered', () => {
      throw new Error('boom');
    });
    bus.on('zone:entered', after);
    bus.emit('zone:entered', { zone: 'ruby', firstVisitTonight: true });
    expect(after).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith('zone:entered', expect.any(Error));
  });

  it('lets a listener unsubscribe itself mid-emit without skipping others', () => {
    const bus = createEventBus();
    const calls: string[] = [];
    const off = bus.on('bonus-track:unlocked', () => {
      calls.push('first');
      off();
    });
    bus.on('bonus-track:unlocked', () => calls.push('second'));
    bus.emit('bonus-track:unlocked', {});
    bus.emit('bonus-track:unlocked', {});
    expect(calls).toEqual(['first', 'second', 'second']);
  });
});
