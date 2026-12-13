interface Claim {
  near: boolean;
  evict?: () => void;
}

export interface Budget {
  claim: (spot: string, evict?: () => void, retry?: () => void) => boolean;
  setNear: (spot: string, near: boolean) => void;
  release: (spot: string) => void;
  readonly size: number;
}

// A network that allows only a few units a page gives them to the spots the reader is at or about to reach. When every unit is taken, one is taken back from a spot that's
// now far off the screen, which falls back to its next source until it comes near again. A spot that found none free is asked to try again when one frees up or moves away.
export function createBudget(max: number): Budget {
  const claims = new Map<string, Claim>();
  const waiting = new Map<string, () => void>();

  const wake = () => {
    const retries = [...waiting.values()];

    waiting.clear();
    retries.forEach((retry) => retry());
  };

  return {
    claim(spot, evict, retry) {
      if (claims.has(spot)) {
        return true;
      }

      if (claims.size >= max) {
        const far = [...claims.entries()].find(([, claim]) => !claim.near && claim.evict);

        if (!far) {
          if (retry) {
            waiting.set(spot, retry);
          }

          return false;
        }

        claims.delete(far[0]);
        far[1].evict?.();
      }

      waiting.delete(spot);
      claims.set(spot, { near: true, evict });

      return true;
    },
    setNear(spot, near) {
      const held = claims.get(spot);

      if (!held || held.near === near) {
        return;
      }

      held.near = near;

      if (!near) {
        wake();
      }
    },
    release(spot) {
      waiting.delete(spot);

      if (claims.delete(spot)) {
        wake();
      }
    },
    get size() {
      return claims.size;
    }
  };
}
