import { describe, expect, it } from 'vitest';
import { QUEUE_SLOTS, SpotRegistry } from '../src/npcs/spots';
import { isOnDanceFloor, isOnMezzanineDeck } from '../src/config/layout';

describe('SpotRegistry — atomic slot ownership & zero double-occupancy invariants', () => {
  it('claims free spots atomically and prevents two NPCs from ever occupying the same slot', () => {
    const reg = new SpotRegistry();
    const s0 = reg.claimSpot('queue', 'npc-a', 4);
    expect(s0).toBe(4);
    expect(reg.getOwner('queue', 4)).toBe('npc-a');

    // Second NPC attempting to claim occupied tail queue slot (brawl overflow regression!) must be rejected
    const blocked = reg.claimSpot('queue', 'npc-b', 4);
    expect(blocked).toBe(-1);
    expect(reg.getOwner('queue', 4)).toBe('npc-a');
    expect(reg.getNpcSpot('npc-b')).toBeNull();
    expect(reg.auditInvariants().ok).toBe(true);
  });

  it('releases prior spot atomically when an NPC moves across pools, but preserves it if new claim fails', () => {
    const reg = new SpotRegistry();
    const danceIdx = reg.claimSpot('dance', 'dancer-1', 0);
    expect(danceIdx).toBe(0);

    // Fill all bar spots
    for (let i = 0; i < reg.barStandSpots.length; i++) {
      expect(reg.claimSpot('bar', `bar-guest-${i}`, i)).toBe(i);
    }

    // Failed bar claim must NOT release dancer-1's dance spot
    expect(reg.claimSpot('bar', 'dancer-1')).toBe(-1);
    expect(reg.getOwner('dance', 0)).toBe('dancer-1');
    expect(reg.getNpcSpot('dancer-1')).toEqual({ kind: 'dance', index: 0 });

    // Moving to a free mezzanine spot atomically frees dance[0]
    const mezzIdx = reg.claimSpot('mezzanine', 'dancer-1');
    expect(mezzIdx).toBeGreaterThanOrEqual(0);
    expect(reg.getOwner('dance', 0)).toBeNull();
    expect(reg.getNpcSpot('dancer-1')).toEqual({ kind: 'mezzanine', index: mezzIdx });
    expect(reg.auditInvariants().ok).toBe(true);
  });

  it('advances queue cleanly without collisions or duplicate ownership', () => {
    const reg = new SpotRegistry();
    for (let i = 0; i < QUEUE_SLOTS.length; i++) {
      expect(reg.claimSpot('queue', `q-${i}`, i)).toBe(i);
    }
    // Queue is full; an ejected brawler cannot steal slot 4
    expect(reg.findFreeSpotFromBack('queue')).toBe(-1);
    expect(reg.claimSpot('queue', 'brawler-1', QUEUE_SLOTS.length - 1)).toBe(-1);

    // Front guest enters club -> release slot 0 and advance queue
    expect(reg.releaseSpot('queue', 0, 'q-0')).toBe(true);
    const shifted = reg.advanceQueue();
    expect(shifted).toEqual([
      { npcId: 'q-1', newSlot: 0 },
      { npcId: 'q-2', newSlot: 1 },
      { npcId: 'q-3', newSlot: 2 },
      { npcId: 'q-4', newSlot: 3 },
    ]);
    expect(reg.getOwner('queue', 4)).toBeNull();

    // Now the tail slot is legitimately free
    expect(reg.findFreeSpotFromBack('queue')).toBe(4);
    expect(reg.claimSpot('queue', 'brawler-1', 4)).toBe(4);
    expect(reg.auditInvariants().ok).toBe(true);
  });

  it('prevents releasing a spot owned by a different NPC when npcId guard is passed', () => {
    const reg = new SpotRegistry();
    reg.claimSpot('dance', 'alice', 2);
    expect(reg.releaseSpot('dance', 2, 'bob')).toBe(false);
    expect(reg.getOwner('dance', 2)).toBe('alice');

    reg.releaseAllFor('alice');
    expect(reg.getOwner('dance', 2)).toBeNull();
    expect(reg.getNpcSpot('alice')).toBeNull();
    expect(reg.auditInvariants().ok).toBe(true);
  });

  it('places all spatial spot definitions on valid geometry with adequate separation', () => {
    const reg = new SpotRegistry();

    for (const spot of reg.mezzanineSpots) {
      expect(isOnMezzanineDeck(spot.x, spot.z)).toBe(true);
    }

    for (const spot of reg.danceSpots) {
      expect(isOnDanceFloor(spot.x, spot.z)).toBe(true);
    }

    // Queue slots must have >= 0.75m separation so waiting NPCs never overlap
    for (let i = 0; i < reg.queueSlots.length; i++) {
      for (let j = i + 1; j < reg.queueSlots.length; j++) {
        const d = Math.hypot(
          reg.queueSlots[i].x - reg.queueSlots[j].x,
          reg.queueSlots[i].z - reg.queueSlots[j].z
        );
        expect(d).toBeGreaterThanOrEqual(0.75);
      }
    }
  });
});
